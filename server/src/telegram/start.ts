import {
  formatFetchError,
  POLL_TIMEOUT_SEC,
  telegramCall,
  type TelegramUpdate,
  type TelegramUser,
} from "./api.js";
import { handleCallbackQuery, handleMessage } from "./handlers.js";

export type TelegramStartResult =
  | { started: false; reason: string }
  | { started: true; botUsername: string };

/** Long-poll getUpdates until `signal` aborts; dispatches messages and callbacks. */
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
        allowed_updates: ["message", "callback_query"],
      });

      for (const update of updates) {
        offset = update.update_id + 1;
        if (update.callback_query) {
          await handleCallbackQuery(token, update.callback_query);
        } else if (update.message) {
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
