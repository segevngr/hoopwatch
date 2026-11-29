import { isLlmTimeoutError } from "./assistant.js";

export const WEB_TIMEOUT_MESSAGE =
  "The assistant is taking too long to respond. Please try again.";
export const TELEGRAM_TIMEOUT_REPLY =
  "Sorry — the assistant is taking too long to respond right now. Please try again in a moment.";
export const TELEGRAM_GENERIC_REPLY =
  "Sorry — something went wrong answering that. Try again in a moment.";

export function sanitizeChatErrorMessage(raw: string): string {
  return raw.replace(/gsk_[A-Za-z0-9]+/g, "[redacted]");
}

export function mapWebChatError(
  err: unknown,
): { status: number; error: string; safe: string } {
  const raw = err instanceof Error ? err.message : "Unknown error";
  const safe = sanitizeChatErrorMessage(raw);
  if (isLlmTimeoutError(err)) {
    return { status: 504, error: WEB_TIMEOUT_MESSAGE, safe };
  }
  return { status: 502, error: `Groq chat failed: ${safe}`, safe };
}

export function telegramChatFallbackMessage(err: unknown): string {
  return isLlmTimeoutError(err) ? TELEGRAM_TIMEOUT_REPLY : TELEGRAM_GENERIC_REPLY;
}
