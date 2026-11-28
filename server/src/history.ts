import type { ChatCompletionMessageParam } from "groq-sdk/resources/chat/completions";
import type { Game } from "./games.js";

/** In-memory conversation history keyed by userId */
const store = new Map<string, ChatCompletionMessageParam[]>();

/** Games attached to assistant messages, in public-display order */
const assistantGames = new Map<string, (Game[] | undefined)[]>();

function countAssistantWithContent(messages: ChatCompletionMessageParam[]): number {
  return messages.filter(
    (m) => m.role === "assistant" && typeof m.content === "string" && m.content,
  ).length;
}

export function getHistory(userId: string): ChatCompletionMessageParam[] {
  return store.get(userId) ?? [];
}

export function setHistory(
  userId: string,
  messages: ChatCompletionMessageParam[],
  latestAssistantGames?: Game[],
): void {
  store.set(userId, messages);

  const assistantCount = countAssistantWithContent(messages);
  let lists = assistantGames.get(userId) ?? [];

  if (lists.length > assistantCount) {
    lists = lists.slice(0, assistantCount);
  } else if (lists.length < assistantCount) {
    while (lists.length < assistantCount - 1) {
      lists.push(undefined);
    }
    lists.push(latestAssistantGames);
  }

  assistantGames.set(userId, lists);
}

export type PublicMessage = {
  role: "user" | "assistant";
  content: string;
  games?: Game[];
};

/** Strip tool/system messages for the web client */
export function toPublicHistory(userId: string): PublicMessage[] {
  const messages = getHistory(userId);
  const gamesLists = assistantGames.get(userId) ?? [];
  const out: PublicMessage[] = [];
  let assistantIndex = 0;

  for (const m of messages) {
    if (m.role === "user" && typeof m.content === "string") {
      out.push({ role: "user", content: m.content });
    } else if (m.role === "assistant" && typeof m.content === "string" && m.content) {
      const games = gamesLists[assistantIndex];
      const entry: PublicMessage = { role: "assistant", content: m.content };
      if (games && games.length > 0) {
        entry.games = games;
      }
      out.push(entry);
      assistantIndex++;
    }
  }
  return out;
}