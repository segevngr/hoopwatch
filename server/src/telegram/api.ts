const API_BASE = "https://api.telegram.org";

export const POLL_TIMEOUT_SEC = 30;

export type TelegramUser = {
  id: number;
  is_bot: boolean;
  first_name: string;
  username?: string;
};

export type TelegramChat = {
  id: number;
  type: string;
};

export type TelegramMessage = {
  message_id: number;
  from?: TelegramUser;
  chat: TelegramChat;
  text?: string;
  date: number;
};

export type TelegramCallbackQuery = {
  id: string;
  from: TelegramUser;
  message?: TelegramMessage;
  data?: string;
  chat_instance: string;
};

export type TelegramUpdate = {
  update_id: number;
  message?: TelegramMessage;
  callback_query?: TelegramCallbackQuery;
};

export type InlineKeyboardMarkup = {
  inline_keyboard: { text: string; callback_data: string }[][];
};

type ApiOk<T> = { ok: true; result: T };
type ApiErr = { ok: false; description?: string; error_code?: number };

function apiUrl(token: string, method: string): string {
  return `${API_BASE}/bot${token}/${method}`;
}

export function formatFetchError(err: unknown): string {
  if (!(err instanceof Error)) return String(err);
  const cause = (err as Error & { cause?: unknown }).cause;
  const causeMsg =
    cause instanceof Error
      ? `${cause.message}${cause.name ? ` (${cause.name})` : ""}`
      : cause
        ? String(cause)
        : "";
  const raw = causeMsg ? `${err.message}: ${causeMsg}` : err.message;
  return raw.replace(/\d{8,}:[A-Za-z0-9_-]+/g, "[redacted]");
}

export async function telegramCall<T>(
  token: string,
  method: string,
  body?: Record<string, unknown>,
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(apiUrl(token, method), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    console.error(
      `[telegram] api error method=${method} status=network message=${formatFetchError(err)}`,
    );
    throw new Error(`Telegram ${method} fetch failed: ${formatFetchError(err)}`);
  }
  const data = (await res.json()) as ApiOk<T> | ApiErr;
  if (!data.ok) {
    const desc = data.description ?? "unknown Telegram API error";
    console.error(
      `[telegram] api error method=${method} status=${res.status} code=${data.error_code ?? "unknown"} message=${desc}`,
    );
    throw new Error(`Telegram ${method} failed: ${desc}`);
  }
  return data.result;
}

export async function sendMessage(
  token: string,
  chatId: number,
  text: string,
  replyMarkup?: InlineKeyboardMarkup,
): Promise<void> {
  const body: Record<string, unknown> = {
    chat_id: chatId,
    text,
  };
  if (replyMarkup) {
    body.reply_markup = replyMarkup;
  }
  await telegramCall(token, "sendMessage", body);
}

export async function answerCallbackQuery(
  token: string,
  callbackQueryId: string,
  text?: string,
): Promise<void> {
  await telegramCall(token, "answerCallbackQuery", {
    callback_query_id: callbackQueryId,
    text,
  });
}
