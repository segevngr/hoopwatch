import { chat } from "./assistant.js";
import type { Game } from "./games.js";

const API_BASE = "https://api.telegram.org";
const POLL_TIMEOUT_SEC = 30;
const MAX_MESSAGE_LEN = 4096;

type TelegramUser = {
  id: number;
  is_bot: boolean;
  first_name: string;
  username?: string;
};

type TelegramChat = {
  id: number;
  type: string;
};

type TelegramMessage = {
  message_id: number;
  from?: TelegramUser;
  chat: TelegramChat;
  text?: string;
  date: number;
};

type TelegramUpdate = {
  update_id: number;
  message?: TelegramMessage;
};

type ApiOk<T> = { ok: true; result: T };
type ApiErr = { ok: false; description?: string; error_code?: number };

function apiUrl(token: string, method: string): string {
  return `${API_BASE}/bot${token}/${method}`;
}

function formatFetchError(err: unknown): string {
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

async function telegramCall<T>(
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
    throw new Error(`Telegram ${method} fetch failed: ${formatFetchError(err)}`);
  }
  const data = (await res.json()) as ApiOk<T> | ApiErr;
  if (!data.ok) {
    const desc = data.description ?? "unknown Telegram API error";
    throw new Error(`Telegram ${method} failed: ${desc}`);
  }
  return data.result;
}

/** Human-readable tip-off for Telegram (UTC, no arena). */
function formatTipOffPlain(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const formatted = new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date);
  return `${formatted} UTC`;
}

/** Compact plain-text game lines for Telegram (no HTML). */
export function formatGamesPlain(games: Game[]): string {
  return games
    .map((g) => {
      const when = formatTipOffPlain(g.tipOff);
      return `• ${g.awayTeam} @ ${g.homeTeam} — ${when}`;
    })
    .join("\n");
}

/** Caption + optional games list, truncated to Telegram's limit. */
export function formatTelegramReply(reply: string, games?: Game[]): string {
  const caption = reply.trim() || "Here you go.";
  if (!games || games.length === 0) {
    return truncate(caption);
  }
  const list = formatGamesPlain(games);
  const combined = `${caption}\n\n${list}`;
  return truncate(combined);
}

function truncate(text: string): string {
  if (text.length <= MAX_MESSAGE_LEN) return text;
  return `${text.slice(0, MAX_MESSAGE_LEN - 1)}…`;
}

async function sendMessage(
  token: string,
  chatId: number,
  text: string,
): Promise<void> {
  await telegramCall(token, "sendMessage", {
    chat_id: chatId,
    text,
  });
}

/** "/start", "/start@MyBot", "/START payload" → "/start" (Telegram commands are case-insensitive). */
function commandName(text: string): string | null {
  if (!text.startsWith("/")) return null;
  const token = text.split(/\s+/, 1)[0] ?? "";
  const base = token.split("@", 1)[0] || null;
  return base ? base.toLowerCase() : null;
}

async function handleMessage(
  token: string,
  groqApiKey: string,
  message: TelegramMessage,
): Promise<void> {
  const text = message.text?.trim();
  if (!text) return;

  const cmd = commandName(text);
  // Ignore slash commands other than a friendly /start tip
  if (cmd) {
    if (cmd === "/start") {
      console.log(
        `telegram: /start from chat ${message.chat.id}` +
          (message.from?.username ? ` (@${message.from.username})` : ""),
      );
      await sendMessage(
        token,
        message.chat.id,
        "Hi! I'm HoopWatch. Ask about upcoming NBA games, or follow/unfollow teams.",
      );
    } else {
      console.log(`telegram: ignoring command ${cmd} in chat ${message.chat.id}`);
    }
    return;
  }

  const userId = String(message.chat.id);
  console.log(
    `telegram: message from chat ${userId}` +
      (message.from?.username ? ` (@${message.from.username})` : "") +
      `: ${text.slice(0, 80)}`,
  );

  try {
    const { reply, games } = await chat(userId, text, groqApiKey);
    await sendMessage(token, message.chat.id, formatTelegramReply(reply, games));
  } catch (err) {
    const raw = err instanceof Error ? err.message : "Unknown error";
    const safe = raw
      .replace(/gsk_[A-Za-z0-9]+/g, "[redacted]")
      .replace(/\d{8,}:[A-Za-z0-9_-]+/g, "[redacted]");
    console.error("telegram chat error:", safe);
    try {
      await sendMessage(
        token,
        message.chat.id,
        "Sorry — something went wrong answering that. Try again in a moment.",
      );
    } catch {
      // ignore send failure after chat failure
    }
  }
}

async function pollLoop(
  token: string,
  groqApiKey: string,
  signal: AbortSignal,
): Promise<void> {
  let offset = 0;

  while (!signal.aborted) {
    try {
      const updates = await telegramCall<TelegramUpdate[]>(token, "getUpdates", {
        offset,
        timeout: POLL_TIMEOUT_SEC,
        allowed_updates: ["message"],
      });

      for (const update of updates) {
        offset = update.update_id + 1;
        if (update.message) {
          await handleMessage(token, groqApiKey, update.message);
        }
      }
    } catch (err) {
      if (signal.aborted) return;
      const safe = formatFetchError(err);
      // Concurrent getUpdates (second server/process) often surfaces as Conflict
      // or a dropped long-poll connection ("fetch failed").
      if (/Conflict/i.test(safe)) {
        console.error(
          "telegram poll error: another getUpdates is running — keep only one server process.",
          safe,
        );
        await new Promise((r) => setTimeout(r, 5000));
      } else {
        console.error("telegram poll error:", safe);
        // Brief backoff so we don't spin on persistent failures
        await new Promise((r) => setTimeout(r, 3000));
      }
    }
  }
}

export type TelegramStartResult =
  | { started: false; reason: string }
  | { started: true; botUsername: string };

/**
 * Clear any webhook, verify the bot, and start long-polling getUpdates.
 * Skips gracefully when token or Groq key is missing. No proactive notifications.
 */
export async function startTelegramBot(options: {
  token: string | undefined;
  groqApiKey: string;
  signal?: AbortSignal;
}): Promise<TelegramStartResult> {
  const token = options.token?.trim();
  if (!token) {
    console.log(
      "Telegram: TELEGRAM_BOT_TOKEN not set — skipping bot (web chat still works).",
    );
    return { started: false, reason: "TELEGRAM_BOT_TOKEN missing" };
  }
  if (!options.groqApiKey) {
    console.log(
      "Telegram: GROQ_API_KEY not set — skipping bot until Groq is configured.",
    );
    return { started: false, reason: "GROQ_API_KEY missing" };
  }

  // Webhooks block getUpdates; clear any leftover webhook so polling works.
  await telegramCall(token, "deleteWebhook", { drop_pending_updates: false });

  const me = await telegramCall<TelegramUser>(token, "getMe");
  const botUsername = me.username ?? `id:${me.id}`;
  console.log(`Telegram: authenticated as @${botUsername} — starting long poll`);

  const signal = options.signal ?? new AbortController().signal;
  void pollLoop(token, options.groqApiKey, signal).catch((err) => {
    const raw = err instanceof Error ? err.message : "Unknown error";
    console.error(
      "telegram poll loop exited:",
      raw.replace(/\d{8,}:[A-Za-z0-9_-]+/g, "[redacted]"),
    );
  });

  return { started: true, botUsername };
}
