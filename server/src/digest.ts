import { listFollowedTeams, resolveTeam } from "./follows.js";
import { GAMES, type Game } from "./games.js";

export type DigestWindow = "week" | "tonight";

export type FollowedGamesResult = {
  window: DigestWindow;
  games: Game[];
  /** True when the user follows no teams — they should follow first. */
  emptyFollows: boolean;
  message: string;
};

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** Start of the UTC calendar day for `date`. */
export function startOfUtcDay(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
}

/** Weekday + short date in UTC, e.g. "Sat, Nov 29". */
export function utcDayHeading(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(date);
}

/** Normalize user/input aliases into `"week"` | `"tonight"`, or null. */
export function parseDigestWindow(raw: unknown): DigestWindow | null {
  if (typeof raw !== "string") return null;
  const key = raw.trim().toLowerCase();
  if (key === "week" || key === "this_week" || key === "this week") {
    return "week";
  }
  if (
    key === "tonight" ||
    key === "today" ||
    key === "tonight_only" ||
    key === "tonight only"
  ) {
    return "tonight";
  }
  return null;
}

function followedHasTeam(teams: Set<string>, teamName: string): boolean {
  // Guard against schedule naming variants (e.g. "LA Clippers" vs canonical follows).
  const canonical = resolveTeam(teamName);
  return teams.has(teamName) || (canonical ? teams.has(canonical) : false);
}

function gameInvolvesTeam(game: Game, teams: Set<string>): boolean {
  return followedHasTeam(teams, game.homeTeam) || followedHasTeam(teams, game.awayTeam);
}

/** UTC half-open `[start, end)` for tonight (1 day) or week (7 days). */
function windowBounds(
  window: DigestWindow,
  now: Date,
): { start: Date; end: Date } {
  const dayStart = startOfUtcDay(now);
  if (window === "tonight") {
    return { start: dayStart, end: new Date(dayStart.getTime() + MS_PER_DAY) };
  }
  // "week" = next 7 UTC calendar days starting today
  return { start: dayStart, end: new Date(dayStart.getTime() + 7 * MS_PER_DAY) };
}

/** Games whose tip-off falls in the window, sorted by tip-off ascending. */
function gamesInWindow(
  games: Game[],
  window: DigestWindow,
  now: Date,
): Game[] {
  const { start, end } = windowBounds(window, now);
  const startMs = start.getTime();
  const endMs = end.getTime();
  return games
    .filter((g) => {
      const t = new Date(g.tipOff).getTime();
      return !Number.isNaN(t) && t >= startMs && t < endMs;
    })
    .sort(
      (a, b) => new Date(a.tipOff).getTime() - new Date(b.tipOff).getTime(),
    );
}

/**
 * Games for the user's followed teams in a time window.
 * Empty follows → clear message to follow first (no games).
 */
export function listFollowedGames(
  userId: string,
  window: DigestWindow,
  now: Date = new Date(),
): FollowedGamesResult {
  const followed = listFollowedTeams(userId);
  if (followed.length === 0) {
    return {
      window,
      games: [],
      emptyFollows: true,
      message:
        "You are not following any teams yet. Follow a team first (e.g. “follow the Lakers”), then ask for this week or tonight.",
    };
  }

  const teamSet = new Set(followed);
  const inWindow = gamesInWindow(GAMES, window, now);
  const games = inWindow.filter((g) => gameInvolvesTeam(g, teamSet));

  const windowLabel = window === "week" ? "this week" : "tonight";
  let message: string;
  if (games.length === 0) {
    message = `No games for your followed teams ${windowLabel}.`;
  } else {
    message = `Found ${games.length} game${games.length === 1 ? "" : "s"} for your followed teams ${windowLabel}.`;
  }

  return {
    window,
    games,
    emptyFollows: false,
    message,
  };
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

/** Plain-text games grouped by UTC day (for Telegram). */
export function formatGamesByDay(games: Game[]): string {
  if (games.length === 0) return "";

  const sorted = [...games].sort(
    (a, b) => new Date(a.tipOff).getTime() - new Date(b.tipOff).getTime(),
  );

  const lines: string[] = [];
  let lastHeading = "";
  for (const g of sorted) {
    const heading = utcDayHeading(g.tipOff);
    if (heading !== lastHeading) {
      if (lines.length > 0) lines.push("");
      lines.push(heading);
      lastHeading = heading;
    }
    const when = formatTipOffPlain(g.tipOff);
    lines.push(`• ${g.awayTeam} @ ${g.homeTeam} — ${when}`);
  }
  return lines.join("\n");
}

/** Caption + day-grouped list; empty games → caption only. */
function withGamesByDay(message: string, games: Game[]): string {
  if (games.length === 0) return message;
  return `${message}\n\n${formatGamesByDay(games)}`;
}

/**
 * Build a full Telegram digest body: caption + day-grouped list.
 */
export function formatDigestTelegramText(result: FollowedGamesResult): string {
  if (result.emptyFollows) {
    return result.message;
  }
  return withGamesByDay(result.message, result.games);
}

export type FollowedH2HResult = {
  games: Game[];
  /** True when the user follows fewer than 2 teams. */
  needTwoTeams: boolean;
  followedCount: number;
  message: string;
};

function bothTeamsFollowed(game: Game, teams: Set<string>): boolean {
  return followedHasTeam(teams, game.homeTeam) && followedHasTeam(teams, game.awayTeam);
}

/**
 * Upcoming games where BOTH home and away are in the user's follows.
 * Fewer than 2 follows → clear need-two-teams message (no games).
 */
export function listFollowedH2H(
  userId: string,
  now: Date = new Date(),
): FollowedH2HResult {
  const followed = listFollowedTeams(userId);
  const followedCount = followed.length;

  if (followedCount < 2) {
    return {
      games: [],
      needTwoTeams: true,
      followedCount,
      message:
        followedCount === 0
          ? "You need to follow at least 2 teams to see head-to-head games. Follow a team first (e.g. “follow the Lakers”), then follow another."
          : `You are following only 1 team. Follow at least one more team to see head-to-head matchups between your followed teams.`,
    };
  }

  const teamSet = new Set(followed);
  const startMs = startOfUtcDay(now).getTime();
  const games = GAMES.filter((g) => {
    const t = new Date(g.tipOff).getTime();
    return (
      !Number.isNaN(t) &&
      t >= startMs &&
      bothTeamsFollowed(g, teamSet)
    );
  }).sort(
    (a, b) => new Date(a.tipOff).getTime() - new Date(b.tipOff).getTime(),
  );

  let message: string;
  if (games.length === 0) {
    message =
      "No upcoming head-to-head games between your followed teams on the schedule.";
  } else {
    message = `Found ${games.length} head-to-head game${games.length === 1 ? "" : "s"} between your followed teams.`;
  }

  return {
    games,
    needTwoTeams: false,
    followedCount,
    message,
  };
}

/** Telegram body for followed head-to-head results. */
export function formatH2HTelegramText(result: FollowedH2HResult): string {
  if (result.needTwoTeams) {
    return result.message;
  }
  return withGamesByDay(result.message, result.games);
}
