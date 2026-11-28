import type { ChatCompletionMessageParam } from "groq-sdk/resources/chat/completions";

/** In-memory conversation history keyed by userId */
const store = new Map<string, ChatCompletionMessageParam[]>();

export function getHistory(userId: string): ChatCompletionMessageParam[] {
  return store.get(userId) ?? [];
}

export function setHistory(
  userId: string,
  messages: ChatCompletionMessageParam[],
): void {
  store.set(userId, messages);
}

export type PublicMessage = {
  role: "user" | "assistant";
  content: string;
};

/** Strip tool/system messages for the web client */
export function toPublicHistory(userId: string): PublicMessage[] {
  const messages = getHistory(userId);
  const out: PublicMessage[] = [];
  for (const m of messages) {
    if (m.role === "user" && typeof m.content === "string") {
      out.push({ role: "user", content: m.content });
    } else if (m.role === "assistant" && typeof m.content === "string" && m.content) {
      out.push({ role: "assistant", content: m.content });
    }
  }
  return out;
}
