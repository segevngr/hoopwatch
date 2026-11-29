import { chat } from "../assistant.js";
import { telegramChatFallbackMessage } from "../chat-errors.js";
import {
  formatDigestTelegramText,
  formatGamesByDay,
  formatH2HTelegramText,
  listFollowedGames,
  listFollowedH2H,
  type DigestWindow,
} from "../digest.js";
import { listFollowedTeams } from "../follows.js";
import { LIST_GAMES_LIMIT, listGames, type Game } from "../games.js";
import {
  answerCallbackQuery,
  sendMessage,
  type TelegramCallbackQuery,
  type TelegramMessage,
} from "./api.js";
import { digestKeyboard, parseButtonCallback } from "./keyboards.js";

const MAX_MESSAGE_LEN = 4096;
const TELEGRAM_INTRO =
  "Hey! I'm HoopWatch — your NBA schedule buddy.\n\n" +
  "Here's what I can do:\n" +
  "• Follow or unfollow teams (try “Follow the Lakers”)\n" +
  "• Digests for your teams — this week or tonight\n" +
  "• Upcoming schedule (next tip-offs)\n" +
  "• Head-to-head games between teams you follow\n\n" +
  "Just ask in plain English whenever you're ready.";

type TelegramHandlerDeps = {
  chat: typeof chat;
  sendMessage: typeof sendMessage;
  answerCallbackQuery: typeof answerCallbackQuery;
};

const telegramHandlerDeps: TelegramHandlerDeps = {
  chat,
  sendMessage,
  answerCallbackQuery,
};

export function __setTelegramHandlerDepsForTest(
  overrides: Partial<TelegramHandlerDeps>,
): void {
  Object.assign(telegramHandlerDeps, overrides);
}

export function __resetTelegramHandlerDepsForTest(): void {
  telegramHandlerDeps.chat = chat;
  telegramHandlerDeps.sendMessage = sendMessage;
  telegramHandlerDeps.answerCallbackQuery = answerCallbackQuery;
}

/** Compact plain-text game lines for Telegram, grouped by UTC day. */
export function formatGamesPlain(games: Game[]): string {
  return formatGamesByDay(games);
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

/** "/start", "/start@MyBot", "/START payload" → "/start" (Telegram commands are case-insensitive). */
function commandName(text: string): string | null {
  if (!text.startsWith("/")) return null;
  const token = text.split(/\s+/, 1)[0] ?? "";
  const base = token.split("@", 1)[0] || null;
  return base ? base.toLowerCase() : null;
}

/** Direct Next 10 path (no LLM) — same tool logic as list_games, with offset. */
function runNext10(offset: number): {
  text: string;
  fullPage: boolean;
  nextOffset: number;
} {
  const games = listGames(LIST_GAMES_LIMIT, offset);
  if (games.length === 0) {
    return {
      text: "No more upcoming games on the schedule.",
      fullPage: false,
      nextOffset: offset,
    };
  }
  const caption = `Next ${games.length} upcoming game${games.length === 1 ? "" : "s"}:`;
  return {
    text: truncate(`${caption}\n\n${formatGamesPlain(games)}`),
    fullPage: games.length === LIST_GAMES_LIMIT,
    nextOffset: offset + games.length,
  };
}

/** Direct digest path (no LLM) — same tool logic as list_followed_games. */
function runDigestForUser(userId: string, window: DigestWindow): string {
  return truncate(formatDigestTelegramText(listFollowedGames(userId, window)));
}

/** Direct H2H path (no LLM) — same tool logic as list_followed_h2h. */
function runH2HForUser(userId: string): string {
  return truncate(formatH2HTelegramText(listFollowedH2H(userId)));
}

export async function handleCallbackQuery(
  token: string,
  query: TelegramCallbackQuery,
): Promise<void> {
  const chatId = query.message?.chat.id;
  if (chatId == null) {
    await telegramHandlerDeps.answerCallbackQuery(token, query.id, "No chat for this button.");
    return;
  }

  const action = parseButtonCallback(query.data);
  if (!action) {
    await telegramHandlerDeps.answerCallbackQuery(token, query.id);
    return;
  }

  const userId = String(chatId);
  const label =
    action.kind === "next10"
      ? "next10"
      : action.kind === "h2h"
        ? "h2h"
        : action.window;
  console.log(
    `telegram: button callback ${label} from chat ${userId}` +
      (query.from.username ? ` (@${query.from.username})` : ""),
  );

  try {
    const ack =
      action.kind === "next10"
        ? "Next 10…"
        : action.kind === "h2h"
          ? "Head-to-head…"
          : action.window === "week"
            ? "This week…"
            : "Tonight…";
    await telegramHandlerDeps.answerCallbackQuery(token, query.id, ack);
    let text: string;
    let includeNext10 = false;
    let next10Offset: number | undefined;
    if (action.kind === "next10") {
      const next = runNext10(action.offset);
      text = next.text;
      includeNext10 = next.fullPage;
      next10Offset = next.nextOffset;
    } else if (action.kind === "h2h") {
      text = runH2HForUser(userId);
    } else {
      text = runDigestForUser(userId, action.window);
    }
    const followCount = listFollowedTeams(userId).length;
    await telegramHandlerDeps.sendMessage(
      token,
      chatId,
      text,
      digestKeyboard(followCount, { includeNext10, next10Offset }),
    );
  } catch (err) {
    const raw = err instanceof Error ? err.message : "Unknown error";
    const safe = raw.replace(/\d{8,}:[A-Za-z0-9_-]+/g, "[redacted]");
    console.error("telegram button callback error:", safe);
    try {
      await telegramHandlerDeps.answerCallbackQuery(token, query.id, "Something went wrong.");
      await telegramHandlerDeps.sendMessage(
        token,
        chatId,
        "Sorry — could not load that. Try again in a moment.",
      );
    } catch (secondaryErr) {
      const secondaryRaw =
        secondaryErr instanceof Error ? secondaryErr.message : "Unknown error";
      console.error(
        "telegram button fallback send error:",
        secondaryRaw.replace(/\d{8,}:[A-Za-z0-9_-]+/g, "[redacted]"),
      );
    }
  }
}

export async function handleMessage(
  token: string,
  groqApiKey: string,
  message: TelegramMessage,
): Promise<void> {
  const text = message.text?.trim();
  if (!text) return;

  const userId = String(message.chat.id);
  const cmd = commandName(text);

  // Ignore slash commands other than a friendly /start tip
  if (cmd) {
    if (cmd === "/start") {
      const followCount = listFollowedTeams(userId).length;
      console.log(
        `telegram: /start from chat ${message.chat.id}` +
          (message.from?.username ? ` (@${message.from.username})` : "") +
          (followCount > 0 ? ` (follows=${followCount})` : ""),
      );
      await telegramHandlerDeps.sendMessage(
        token,
        message.chat.id,
        TELEGRAM_INTRO,
        digestKeyboard(followCount),
      );
    } else {
      console.log(`telegram: ignoring command ${cmd} in chat ${message.chat.id}`);
    }
    return;
  }

  console.log(
    `telegram: message from chat ${userId}` +
      (message.from?.username ? ` (@${message.from.username})` : "") +
      `: ${text.slice(0, 80)}`,
  );

  try {
    const { reply, games, upcomingGamesFullPage } = await telegramHandlerDeps.chat(
      userId,
      text,
      groqApiKey,
      { channel: "telegram" },
    );
    const followCount = listFollowedTeams(userId).length;
    await telegramHandlerDeps.sendMessage(
      token,
      message.chat.id,
      formatTelegramReply(reply, games),
      digestKeyboard(followCount, {
        includeNext10: upcomingGamesFullPage === true,
        next10Offset: LIST_GAMES_LIMIT,
      }),
    );
  } catch (err) {
    const raw = err instanceof Error ? err.message : "Unknown error";
    const safe = raw
      .replace(/gsk_[A-Za-z0-9]+/g, "[redacted]")
      .replace(/\d{8,}:[A-Za-z0-9_-]+/g, "[redacted]");
    console.error("telegram chat error:", safe);
    const fallback = telegramChatFallbackMessage(err);
    try {
      await telegramHandlerDeps.sendMessage(
        token,
        message.chat.id,
        fallback,
      );
    } catch (secondaryErr) {
      const secondaryRaw =
        secondaryErr instanceof Error ? secondaryErr.message : "Unknown error";
      console.error(
        "telegram fallback send error:",
        secondaryRaw.replace(/\d{8,}:[A-Za-z0-9_-]+/g, "[redacted]"),
      );
    }
  }
}
