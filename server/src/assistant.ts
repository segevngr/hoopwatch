import Groq from "groq-sdk";
import type {
  ChatCompletionMessageParam,
  ChatCompletionTool,
} from "groq-sdk/resources/chat/completions";
import { listGames, type Game } from "./games.js";
import { getHistory, setHistory } from "./history.js";

const MODEL = "openai/gpt-oss-20b";
const MAX_TOOL_ROUNDS = 5;

const SYSTEM_PROMPT = `You are HoopWatch, a friendly NBA games assistant.
You help users discover upcoming games from the mock schedule.
When the user asks about games, schedules, tip-offs, or arenas, call the list_games tool.
Summarize the schedule briefly in plain prose (counts, highlights, times in local terms when helpful).
Do NOT format ASCII tables, markdown tables, or pipe-separated rows—the web UI renders an HTML games table from tool data.
Do not invent games; use only tool results.`;

const TOOLS: ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "list_games",
      description:
        "List all upcoming mock NBA games with id, teams, tip-off time, and arena.",
      parameters: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
    },
  },
];

function runTool(name: string): { content: string; games?: Game[] } {
  if (name === "list_games") {
    const games = listGames();
    return { content: JSON.stringify(games), games };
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
      const { content, games } = runTool(call.function.name);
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