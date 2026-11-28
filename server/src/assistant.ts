import Groq from "groq-sdk";
import type {
  ChatCompletionMessageParam,
  ChatCompletionTool,
} from "groq-sdk/resources/chat/completions";
import {
  followTeam,
  listFollowedTeams,
  unfollowTeam,
} from "./follows.js";
import { listGames, type Game } from "./games.js";
import { getHistory, setHistory } from "./history.js";

const MODEL = "openai/gpt-oss-20b";
const MAX_TOOL_ROUNDS = 5;

const SYSTEM_PROMPT = `You are HoopWatch, a friendly NBA games assistant.
You help users discover upcoming games from the mock schedule and manage which teams they follow.

When the user asks about games, schedules, tip-offs, or arenas, call the list_games tool.
When the user wants to follow a team, call follow_team with their team name (or nickname/abbreviation).
When the user wants to unfollow a team, call unfollow_team.
When the user asks which teams they follow, call list_followed_teams.

After you call list_games, the web UI shows a structured table with every game (teams, tip-off times, arenas). Your text reply MUST NOT enumerate or repeat those rows: no bullet or numbered lists of games, no per-game dates/times/UTC, team names, matchups, or venues, and no ASCII tables, markdown tables, or pipe-separated rows.
Use at most one or two short sentences in the reply—e.g. "Here are the upcoming games." or a brief answer to the user's question without restating schedule details. A single aggregate count is fine only when the user explicitly asked how many games there are.

For follow/unfollow/list_followed_teams results, briefly confirm the outcome in friendly prose (include the canonical team name and any error from the tool). You may list followed team names in text when reporting list_followed_teams.
For messages that do not present list_games results, answer normally in friendly prose.
Do not invent games; use only tool results.`;

const TOOLS: ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "list_games",
      description:
        "List all upcoming mock NBA games with id, teams, tip-off time, and arena. The chat UI renders this data as a table; do not list games in the assistant's text reply after calling this.",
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

function runTool(
  userId: string,
  name: string,
  argsJson: string | undefined,
): { content: string; games?: Game[] } {
  if (name === "list_games") {
    const games = listGames();
    return { content: JSON.stringify(games), games };
  }

  if (name === "follow_team") {
    const args = parseArgs(argsJson);
    const team = String(args.team ?? "").trim();
    if (!team) {
      return { content: JSON.stringify({ ok: false, error: "team is required" }) };
    }
    return { content: JSON.stringify(followTeam(userId, team)) };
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

export type ChatResult = { reply: string; games?: Game[] };

export async function chat(
  userId: string,
  message: string,
  apiKey: string,
): Promise<ChatResult> {
  const groq = new Groq({ apiKey });
  const history = getHistory(userId);

  const messages: ChatCompletionMessageParam[] = [
    { role: "system", content: SYSTEM_PROMPT },
    ...history,
    { role: "user", content: message },
  ];

  let reply = "";
  let gamesFromTools: Game[] | undefined;

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const completion = await groq.chat.completions.create({
      model: MODEL,
      messages,
      tools: TOOLS,
      tool_choice: "auto",
    });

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
      const { content, games } = runTool(
        userId,
        call.function.name,
        call.function.arguments,
      );
      if (games) {
        gamesFromTools = games;
      }
      messages.push({
        role: "tool",
        tool_call_id: call.id,
        content,
      });
    }
  }

  if (!reply) {
    throw new Error("Model kept calling tools without a final answer");
  }

  const withoutSystem = messages.filter((m) => m.role !== "system");
  setHistory(userId, withoutSystem, gamesFromTools);

  const result: ChatResult = { reply };
  if (gamesFromTools && gamesFromTools.length > 0) {
    result.games = gamesFromTools;
  }
  return result;
}
