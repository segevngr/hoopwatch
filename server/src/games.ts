import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export type Game = {
  id: string;
  homeTeam: string;
  awayTeam: string;
  tipOff: string;
  arena: string;
};

const dataPath = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "data",
  "games.json",
);

function loadGames(): Game[] {
  const raw = readFileSync(dataPath, "utf8");
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) {
    throw new Error(`Expected games.json to be an array at ${dataPath}`);
  }
  return parsed as Game[];
}

/** Full NBA slate loaded from server/data/games.json (see games.meta.json). */
export const GAMES: Game[] = loadGames();

/** Default cap for the list_games tool / “Next 10” Telegram button. */
export const LIST_GAMES_LIMIT = 10;

/**
 * Next upcoming games by tip-off from `now` (inclusive), sorted ascending.
 * Skips `offset` already-shown games, then caps at `limit`.
 * Digests that need the full season should use `GAMES` directly.
 */
export function listGames(
  limit: number = LIST_GAMES_LIMIT,
  offset: number = 0,
  now: Date = new Date(),
): Game[] {
  const nowMs = now.getTime();
  const start = Math.max(0, Math.floor(offset));
  const size = Math.max(0, limit);
  return GAMES.filter((g) => {
    const t = new Date(g.tipOff).getTime();
    return !Number.isNaN(t) && t >= nowMs;
  })
    .sort(
      (a, b) => new Date(a.tipOff).getTime() - new Date(b.tipOff).getTime(),
    )
    .slice(start, start + size);
}
