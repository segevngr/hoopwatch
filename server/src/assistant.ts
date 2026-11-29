import Groq from "groq-sdk";
import type {
  ChatCompletionMessageParam,
  ChatCompletionTool,
} from "groq-sdk/resources/chat/completions";
import {
  listFollowedGames,
  listFollowedH2H,
  parseDigestWindow,
} from "./digest.js";
import {
  followTeam,
  listFollowedTeams,
  unfollowTeam,
} from "./follows.js";
import { LIST_GAMES_LIMIT, listGames, type Game } from "./games.js";
import { getHistory, setHistory } from "./history.js";

const MODEL = "openai/gpt-oss-20b";
const MAX_TOOL_ROUNDS = 5;
export const LLM_TIMEOUT_MS = 20000;
const LLM_TIMEOUT_MESSAGE = `LLM request timed out after ${LLM_TIMEOUT_MS}ms`;

const SYSTEM_PROMPT = `You are HoopWatch, a friendly NBA games assistant.
You help users discover upcoming games from the schedule and manage which teams they follow.

When the user asks about upcoming games, schedules, tip-offs, arenas, or “next games” / “what’s next”, call the list_games tool. It returns at most the next 10 upcoming games by tip-off from now (not the full season).
When the user asks about games for teams they follow — this week, tonight, today, or a personal digest — call list_followed_games with window "week" (next 7 days) or "tonight" (today).
When the user asks about head-to-head, H2H, or games between their followed teams (both sides followed), call list_followed_h2h.
When the user wants to follow a team, call follow_team with their team name (or nickname/abbreviation).
When the user wants to unfollow a team, call unfollow_team.
When the user asks which teams they follow, call list_followed_teams.

After you call list_games, list_followed_games, or list_followed_h2h, the web UI shows a structured table with every game returned (teams, tip-off times, arenas). Your text reply MUST NOT enumerate or repeat those rows: no bullet or numbered lists of games, no per-game dates/times/UTC, team names, matchups, or venues, and no ASCII tables, markdown tables, or pipe-separated rows.
Use at most one or two short sentences in the reply—e.g. "Here are the next 10 upcoming games." or "Here are your followed games this week." — without restating schedule details. A single aggregate count is fine only when the user explicitly asked how many games there are.
If list_followed_games reports emptyFollows, tell the user to follow a team first.
If list_followed_h2h reports needTwoTeams, tell the user they need to follow at least 2 teams for head-to-head. If it returns no games, say there are no upcoming matchups between their followed teams.

For follow/unfollow/list_followed_teams results, briefly confirm the outcome in friendly prose (include the canonical team name and any error from the tool). You may list followed team names in text when reporting list_followed_teams.
For messages that do not present list_games / list_followed_games / list_followed_h2h results, answer normally in friendly prose.
Do not invent games; use only tool results.`;

const TOOLS: ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "list_games",
      description:
        "List the next 10 upcoming NBA games by tip-off from now (id, teams, tip-off, arena). Not the full season. The chat UI renders this data as a table; do not list games in the assistant's text reply after calling this.",
      parameters: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "list_followed_games",
      description:
        "List NBA games for teams this user follows in a time window. Use window \"week\" for the next 7 days, or \"tonight\" (also accepts \"today\") for today's slate. Returns structured games for the web table; empty follows returns a clear follow-first message. Do not enumerate games in the text reply after calling this.",
      parameters: {
        type: "object",
        properties: {
          window: {
            type: "string",
            enum: ["week", "tonight", "today"],
            description:
              'Time window: "week" (next 7 days) or "tonight"/"today" (today\'s games)',
          },
        },
        required: ["window"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "list_followed_h2h",
      description:
        "List upcoming NBA games where BOTH teams are ones this user follows (head-to-head among followed teams). Returns structured games for the web table. If the user follows fewer than 2 teams, returns needTwoTeams with a clear message — still call this tool when they ask for H2H. Do not enumerate games in the text reply after calling this.",
      parameters: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "follow_team",
      description:
        "Follow an NBA team for this user. Accepts full names, nicknames, or abbreviations for any current NBA team (e.g. Lakers, Blazers, POR, GSW, Sixers).",
      parameters: {
        type: "object",
        properties: {
          team: {
            type: "string",
            description: "Team name, nickname, or abbreviation to follow",
          },
        },
        required: ["team"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "unfollow_team",
      description:
        "Stop following an NBA team for this user. Accepts full names, nicknames, or abbreviations.",
      parameters: {
        type: "object",
        properties: {
          team: {
            type: "string",
            description: "Team name, nickname, or abbreviation to unfollow",
          },
        },
        required: ["team"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "list_followed_teams",
      description:
        "List the canonical names of teams this user currently follows.",
      parameters: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
    },
  },
];

function parseArgs(raw: string | undefined): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function safeLogMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  return raw
    .replace(/gsk_[A-Za-z0-9]+/g, "[redacted]")
    .replace(/\d{8,}:[A-Za-z0-9_-]+/g, "[redacted]");
}

export function isLlmTimeoutError(err: unknown): boolean {
  return err instanceof Error && err.message === LLM_TIMEOUT_MESSAGE;
}

async function withLlmTimeout<T>(promise: Promise<T>): Promise<T> {
  return await Promise.race([
    promise,
    new Promise<T>((_, reject) => {
      setTimeout(() => reject(new Error(LLM_TIMEOUT_MESSAGE)), LLM_TIMEOUT_MS);
    }),
  ]);
}

function runTool(
  userId: string,
  name: string,
  argsJson: string | undefined,
): {
  content: string;
  games?: Game[];
  followSucceeded?: boolean;
  /** True when this tool call was list_games (upcoming schedule page). */
  fromListGames?: boolean;
} {
  if (name === "list_games") {
    const games = listGames();
    return { content: JSON.stringify(games), games, fromListGames: true };
  }

  if (name === "list_followed_games") {
    const args = parseArgs(argsJson);
    const window = parseDigestWindow(args.window);
    if (!window) {
      return {
        content: JSON.stringify({
          error: 'window must be "week" or "tonight" (or "today")',
        }),
      };
    }
    const result = listFollowedGames(userId, window);
    return {
      content: JSON.stringify(result),
      games: result.games.length > 0 ? result.games : undefined,
    };
  }

  if (name === "list_followed_h2h") {
    const result = listFollowedH2H(userId);
    return {
      content: JSON.stringify(result),
      games: result.games.length > 0 ? result.games : undefined,
    };
  }

  if (name === "follow_team") {
    const args = parseArgs(argsJson);
    const team = String(args.team ?? "").trim();
    if (!team) {
      return { content: JSON.stringify({ ok: false, error: "team is required" }) };
    }
    const result = followTeam(userId, team);
    return {
      content: JSON.stringify(result),
      followSucceeded: result.ok === true,
    };
  }

  if (name === "unfollow_team") {
    const args = parseArgs(argsJson);
    const team = String(args.team ?? "").trim();
    if (!team) {
      return { content: JSON.stringify({ ok: false, error: "team is required" }) };
    }
    return { content: JSON.stringify(unfollowTeam(userId, team)) };
  }

  if (name === "list_followed_teams") {
    const teams = listFollowedTeams(userId);
    return { content: JSON.stringify({ teams }) };
  }

  return { content: JSON.stringify({ error: `Unknown tool: ${name}` }) };
}

/** Which surface is calling the shared assistant (adapters pass this in). */
export type ChatChannel = "web" | "telegram";

export type ChatResult = {
  reply: string;
  games?: Game[];
  /** True when follow_team succeeded in this turn (Telegram can offer digest buttons). */
  followSucceeded?: boolean;
  /**
   * True when this turn’s games came from list_games and filled the first page
   * (LIST_GAMES_LIMIT). Telegram may attach a Next 10 button in that case only.
   */
  upcomingGamesFullPage?: boolean;
};

export type ChatOptions = {
  /** Calling channel — web gets text digest hints after follow; telegram uses buttons. */
  channel?: ChatChannel;
};

/**
 * Web-only nudges after a successful follow (Telegram uses inline buttons instead).
 * With 1+ follows: this week / tonight; with 2+: also head-to-head.
 */
export function appendWebFollowHints(reply: string, followCount: number): string {
  if (followCount < 1) return reply;
  const hints =
    followCount >= 2
      ? "Try this week digest / tonight digest / head-to-head."
      : "Try this week digest / tonight digest.";
  const base = reply.trimEnd();
  return base ? `${base}\n\n${hints}` : hints;
}

export async function chat(
  userId: string,
  message: string,
  apiKey: string,
  options?: ChatOptions,
): Promise<ChatResult> {
  const channel: ChatChannel = options?.channel ?? "web";
  const groq = new Groq({ apiKey });
  const history = getHistory(userId);

  const messages: ChatCompletionMessageParam[] = [
    { role: "system", content: SYSTEM_PROMPT },
    ...history,
    { role: "user", content: message },
  ];

  let reply = "";
  let gamesFromTools: Game[] | undefined;
  let followSucceeded = false;
  let gamesFromListGames = false;

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const completion = await withLlmTimeout(
      groq.chat.completions.create({
        model: MODEL,
        messages,
        tools: TOOLS,
        tool_choice: "auto",
      }),
    );

    const choice = completion.choices[0]?.message;
    if (!choice) {
      throw new Error("Empty response from Groq");
    }

    messages.push(choice);

    const toolCalls = choice.tool_calls;
    if (!toolCalls || toolCalls.length === 0) {
      reply = choice.content ?? "";
      break;
    }

    for (const call of toolCalls) {
      const toolName = call.function.name;
      const toolStartedAt = Date.now();
      console.log(`[assistant] tool start name=${toolName}`);
      try {
        const {
          content,
          games,
          followSucceeded: followed,
          fromListGames,
        } = runTool(userId, toolName, call.function.arguments);
        const durationMs = Date.now() - toolStartedAt;
        console.log(`[assistant] tool end name=${toolName} durationMs=${durationMs}`);
        if (games) {
          gamesFromTools = games;
          gamesFromListGames = fromListGames === true;
        } else if (fromListGames) {
          gamesFromTools = undefined;
          gamesFromListGames = false;
        }
        if (followed) {
          followSucceeded = true;
        }
        messages.push({
          role: "tool",
          tool_call_id: call.id,
          content,
        });
      } catch (err) {
        console.error(
          `[assistant] tool error name=${toolName} message=${safeLogMessage(err)}`,
        );
        throw err;
      }
    }
  }

  if (!reply) {
    throw new Error("Model kept calling tools without a final answer");
  }

  const withoutSystem = messages.filter((m) => m.role !== "system");
  setHistory(userId, withoutSystem, gamesFromTools);

  // Web-only UX nudge on the returned reply (not stored in LLM history).
  let finalReply = reply;
  if (followSucceeded && channel === "web") {
    finalReply = appendWebFollowHints(reply, listFollowedTeams(userId).length);
  }

  const result: ChatResult = { reply: finalReply };
  if (gamesFromTools && gamesFromTools.length > 0) {
    result.games = gamesFromTools;
  }
  if (followSucceeded) {
    result.followSucceeded = true;
  }
  if (
    gamesFromListGames &&
    gamesFromTools &&
    gamesFromTools.length === LIST_GAMES_LIMIT
  ) {
    result.upcomingGamesFullPage = true;
  }
  return result;
}
