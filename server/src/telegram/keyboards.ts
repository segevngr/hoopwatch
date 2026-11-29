import type { DigestWindow } from "../digest.js";
import { LIST_GAMES_LIMIT } from "../games.js";
import type { InlineKeyboardMarkup } from "./api.js";

/** Bare callback (legacy) or `games:next10:<offset>` to skip already-shown games. */
const CALLBACK_NEXT_10 = "games:next10";
const CALLBACK_NEXT_10_PREFIX = "games:next10:";
const CALLBACK_DIGEST_WEEK = "digest:week";
const CALLBACK_DIGEST_TONIGHT = "digest:tonight";
const CALLBACK_DIGEST_H2H = "digest:h2h";

/**
 * Inline keyboard: digest buttons when the user has follows; Head-to-head with 2+.
 * “Next 10” only when `includeNext10` (after a full list_games page).
 * `next10Offset` is how many upcoming games to skip (already shown); defaults to
 * LIST_GAMES_LIMIT after the first page.
 * Returns undefined when there are no buttons to attach.
 */
export function digestKeyboard(
  followCount: number,
  options?: { includeNext10?: boolean; next10Offset?: number },
): InlineKeyboardMarkup | undefined {
  const rows: { text: string; callback_data: string }[][] = [];
  if (options?.includeNext10) {
    const offset = Math.max(
      0,
      Math.floor(options.next10Offset ?? LIST_GAMES_LIMIT),
    );
    rows.push([
      {
        text: "Next 10",
        callback_data: `${CALLBACK_NEXT_10_PREFIX}${offset}`,
      },
    ]);
  }
  if (followCount > 0) {
    rows.push([
      { text: "This week digest", callback_data: CALLBACK_DIGEST_WEEK },
      { text: "Tonight digest", callback_data: CALLBACK_DIGEST_TONIGHT },
    ]);
  }
  if (followCount >= 2) {
    rows.push([{ text: "Head-to-Head games", callback_data: CALLBACK_DIGEST_H2H }]);
  }
  if (rows.length === 0) return undefined;
  return { inline_keyboard: rows };
}

export type ButtonCallback =
  | { kind: "next10"; offset: number }
  | { kind: "window"; window: DigestWindow }
  | { kind: "h2h" };

export function parseButtonCallback(data: string | undefined): ButtonCallback | null {
  if (data === CALLBACK_NEXT_10) {
    // Legacy button with no offset → skip the first page.
    return { kind: "next10", offset: LIST_GAMES_LIMIT };
  }
  if (data?.startsWith(CALLBACK_NEXT_10_PREFIX)) {
    const raw = data.slice(CALLBACK_NEXT_10_PREFIX.length);
    const offset = Number.parseInt(raw, 10);
    if (Number.isFinite(offset) && offset >= 0) {
      return { kind: "next10", offset };
    }
    return null;
  }
  if (data === CALLBACK_DIGEST_WEEK) return { kind: "window", window: "week" };
  if (data === CALLBACK_DIGEST_TONIGHT) {
    return { kind: "window", window: "tonight" };
  }
  if (data === CALLBACK_DIGEST_H2H) return { kind: "h2h" };
  return null;
}
