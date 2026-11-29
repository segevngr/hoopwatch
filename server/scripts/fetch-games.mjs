#!/usr/bin/env node
/**
 * One-shot refresh of server/data/games.json from ESPN's public NBA APIs.
 * Pulls the full regular-season slate via per-team schedules (deduped by event id).
 * Aborts on any HTTP/parse failure or incomplete slate — never fabricates games.
 *
 * Usage (from repo root or server/):
 *   node server/scripts/fetch-games.mjs
 *   npm run fetch:games --prefix server
 *
 * Env:
 *   SEASON=2027           ESPN season year (ending year; 2027 = 2026-27). Default 2027.
 *   SEASON_TYPE=2         1=preseason, 2=regular, 3=post. Default 2.
 *   MIN_GAMES=1200        Abort if unique named games are below this (~1230 expected).
 *   DAYS=N                Legacy day-by-day scoreboard mode (1–60). If set, ignores team schedules.
 *   START=YYYY-MM-DD      Window start for DAYS mode (default: today UTC).
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SCOREBOARD =
  "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard";
const TEAMS_URL =
  "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams?limit=50";
const TEAM_SCHEDULE =
  "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams";

const SEASON = Number(process.env.SEASON || 2027);
const SEASON_TYPE = Number(process.env.SEASON_TYPE || 2);
const MIN_GAMES = Number(process.env.MIN_GAMES || 1200);
const DAYS = process.env.DAYS != null ? Number(process.env.DAYS) : null;

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

function utcToday() {
  const now = new Date();
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
}

function parseStart() {
  if (process.env.START) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(process.env.START);
    if (!m) {
      console.error(`Invalid START=${process.env.START}; expected YYYY-MM-DD`);
      process.exit(1);
    }
    return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  }
  return utcToday();
}

function ymd(d) {
  const y = d.getUTCFullYear();
  const mo = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}${mo}${day}`;
}

function ymdDash(d) {
  const s = ymd(d);
  return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
}

function tipDay(tipIso) {
  return tipIso.slice(0, 10);
}

function normalizeTip(tip) {
  if (!tip || typeof tip !== "string") {
    throw new Error(`Missing tip-off date: ${tip}`);
  }
  const t = tip.trim();
  if (t.endsWith("Z")) {
    const body = t.slice(0, -1);
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(body)) {
      return `${body}:00.000Z`;
    }
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(body)) {
      return `${body}.000Z`;
    }
    return t;
  }
  const dt = new Date(t);
  if (Number.isNaN(dt.getTime())) {
    throw new Error(`Unparseable tip-off: ${tip}`);
  }
  return dt.toISOString().replace(/\.\d{3}Z$/, ".000Z");
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function fetchJson(url) {
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "application/json" },
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${url}`);
  }
  return { url, data: await res.json() };
}

function isPlaceholderName(name) {
  if (!name || typeof name !== "string") return true;
  const n = name.trim().toLowerCase();
  return !n || n === "tbd" || n === "tba" || n === "to be determined";
}

function eventsToGames(data) {
  const out = [];
  let skippedPlaceholder = 0;
  for (const ev of data.events || []) {
    const comps = ev.competitions || [];
    if (!comps.length) continue;
    const comp = comps[0];
    let home = null;
    let away = null;
    for (const c of comp.competitors || []) {
      const name = c.team?.displayName;
      if (c.homeAway === "home") home = name;
      else if (c.homeAway === "away") away = name;
    }
    const tip = comp.date || ev.date;
    if (!home || !away || !tip) continue;
    if (isPlaceholderName(home) || isPlaceholderName(away)) {
      skippedPlaceholder++;
      continue;
    }
    const id = String(ev.id || comp.id);
    const arena = comp.venue?.fullName || "";
    out.push({
      id,
      homeTeam: home,
      awayTeam: away,
      tipOff: normalizeTip(tip),
      arena,
    });
  }
  return { games: out, skippedPlaceholder };
}

function mergeGames(into, seen, dayGames) {
  let added = 0;
  for (const g of dayGames) {
    if (seen.has(g.id)) continue;
    seen.add(g.id);
    into.push(g);
    added++;
  }
  return added;
}

async function listTeamIds() {
  const { url, data } = await fetchJson(TEAMS_URL);
  const ids = [];
  for (const sport of data.sports || []) {
    for (const league of sport.leagues || []) {
      for (const t of league.teams || []) {
        const id = t.team?.id;
        if (id != null) ids.push(String(id));
      }
    }
  }
  if (ids.length !== 30) {
    throw new Error(
      `Expected 30 NBA teams from ${url}, got ${ids.length}`,
    );
  }
  return { url, ids };
}

async function fetchSeasonViaTeamSchedules() {
  if (!Number.isFinite(SEASON) || SEASON < 2000 || SEASON > 2100) {
    console.error(`Invalid SEASON=${process.env.SEASON}`);
    process.exit(1);
  }
  if (![1, 2, 3].includes(SEASON_TYPE)) {
    console.error(`Invalid SEASON_TYPE=${process.env.SEASON_TYPE}; use 1–3`);
    process.exit(1);
  }
  if (!Number.isFinite(MIN_GAMES) || MIN_GAMES < 1) {
    console.error(`Invalid MIN_GAMES=${process.env.MIN_GAMES}`);
    process.exit(1);
  }

  console.log(
    `Fetching ESPN NBA team schedules season=${SEASON} seasontype=${SEASON_TYPE} (expect ~1230 regular-season games)`,
  );
  console.log(`Teams index: ${TEAMS_URL}`);
  console.log(`Schedule base: ${TEAM_SCHEDULE}/{id}/schedule`);

  const sourceUrls = [];
  const { url: teamsUrl, ids } = await listTeamIds();
  sourceUrls.push(teamsUrl);

  const seen = new Set();
  const games = [];
  let skippedPlaceholder = 0;
  let seasonLabel = null;

  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    const url = `${TEAM_SCHEDULE}/${id}/schedule?seasontype=${SEASON_TYPE}&season=${SEASON}`;
    let data;
    try {
      ({ data } = await fetchJson(url));
    } catch (err) {
      console.error(`ABORT: failed fetching team ${id}:`, err.message || err);
      process.exit(1);
    }
    sourceUrls.push(url);
    if (!seasonLabel && data.season?.displayName) {
      seasonLabel = data.season.displayName;
    }
    if (
      data.season?.type != null &&
      Number(data.season.type) !== SEASON_TYPE
    ) {
      console.error(
        `ABORT: team ${id} returned season.type=${data.season.type}, expected ${SEASON_TYPE}`,
      );
      process.exit(1);
    }
    const parsed = eventsToGames(data);
    skippedPlaceholder += parsed.skippedPlaceholder;
    const added = mergeGames(games, seen, parsed.games);
    const name = data.team?.displayName || id;
    console.log(
      `  ${name}: ${parsed.games.length} events (${added} new; total unique ${games.length})`,
    );
    if (i < ids.length - 1) await sleep(250);
  }

  return {
    games,
    sourceUrls,
    skippedPlaceholder,
    mode: "team-schedule",
    source: `${TEAM_SCHEDULE}/{id}/schedule?seasontype=${SEASON_TYPE}&season=${SEASON}`,
    sourceNote: `ESPN public NBA team schedule API; 30 teams × seasontype=${SEASON_TYPE}&season=${SEASON}; deduped by event id; TBD/placeholder matchups skipped`,
    seasonLabel,
  };
}

async function fetchWindowViaScoreboard() {
  if (!Number.isFinite(DAYS) || DAYS < 1 || DAYS > 60) {
    console.error(`Invalid DAYS=${process.env.DAYS}; use 1–60`);
    process.exit(1);
  }

  const start = parseStart();
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + DAYS - 1);

  const sourceUrls = [];
  const seen = new Set();
  const games = [];
  let skippedPlaceholder = 0;

  console.log(
    `Fetching ESPN NBA scoreboard ${ymdDash(start)} → ${ymdDash(end)} (${DAYS} days)`,
  );
  console.log(`Source base: ${SCOREBOARD}`);

  for (let i = 0; i < DAYS; i++) {
    const d = new Date(start);
    d.setUTCDate(d.getUTCDate() + i);
    const key = ymd(d);
    let url;
    let data;
    try {
      ({ url, data } = await fetchJson(`${SCOREBOARD}?dates=${key}`));
    } catch (err) {
      console.error(`ABORT: failed fetching ${key}:`, err.message || err);
      process.exit(1);
    }
    sourceUrls.push(url);
    const parsed = eventsToGames(data);
    skippedPlaceholder += parsed.skippedPlaceholder;
    mergeGames(games, seen, parsed.games);
    console.log(
      `  ${key}: ${parsed.games.length} events` +
        (parsed.skippedPlaceholder
          ? ` (skipped ${parsed.skippedPlaceholder} TBD)`
          : ""),
    );
    if (i < DAYS - 1) await sleep(400);
  }

  return {
    games,
    sourceUrls,
    skippedPlaceholder,
    mode: "scoreboard-window",
    source: SCOREBOARD,
    sourceNote:
      "ESPN public NBA scoreboard API; one request per calendar day via ?dates=YYYYMMDD; TBD/placeholder matchups skipped",
    window: {
      start: ymdDash(start),
      end: ymdDash(end),
      days: DAYS,
      timezoneNote:
        "calendar days requested in ESPN dates= param (UTC date keys)",
    },
  };
}

async function main() {
  const result =
    DAYS != null
      ? await fetchWindowViaScoreboard()
      : await fetchSeasonViaTeamSchedules();

  const games = result.games;
  games.sort((a, b) => a.tipOff.localeCompare(b.tipOff));

  for (const g of games) {
    if (Number.isNaN(Date.parse(g.tipOff))) {
      console.error(`ABORT: bad tipOff for game ${g.id}: ${g.tipOff}`);
      process.exit(1);
    }
    if (!g.homeTeam || !g.awayTeam || !g.id) {
      console.error(`ABORT: incomplete game record: ${JSON.stringify(g)}`);
      process.exit(1);
    }
  }

  if (result.mode === "team-schedule") {
    if (games.length < MIN_GAMES) {
      console.error(
        `ABORT: incomplete season fetch — got ${games.length} named games, need at least ${MIN_GAMES} (~1230 expected). No files written.`,
      );
      process.exit(1);
    }
  } else if (games.length === 0) {
    console.error(
      "ABORT: 0 games in window (API returned empty slates). No files written.",
    );
    process.exit(1);
  }

  const firstTip = games[0].tipOff;
  const lastTip = games[games.length - 1].tipOff;
  const window =
    result.window ||
    {
      start: tipDay(firstTip),
      end: tipDay(lastTip),
      days:
        Math.round(
          (Date.parse(tipDay(lastTip) + "T00:00:00.000Z") -
            Date.parse(tipDay(firstTip) + "T00:00:00.000Z")) /
            86400000,
        ) + 1,
      timezoneNote:
        "window start/end are UTC calendar dates of first/last tipOff from fetched events",
      season: result.seasonLabel || `${SEASON - 1}-${String(SEASON).slice(2)}`,
      seasonYear: SEASON,
      seasonType: SEASON_TYPE,
    };

  const fetchedAt = new Date().toISOString().replace(/\.\d{3}Z$/, ".000Z");
  const meta = {
    source: result.source,
    sourceNote: result.sourceNote,
    sourceUrls: result.sourceUrls,
    fetchedAt,
    window,
    gameCount: games.length,
    skippedPlaceholder: result.skippedPlaceholder,
  };

  const here = dirname(fileURLToPath(import.meta.url));
  const dataDir = join(here, "..", "data");
  mkdirSync(dataDir, { recursive: true });
  const gamesPath = join(dataDir, "games.json");
  const metaPath = join(dataDir, "games.meta.json");
  writeFileSync(gamesPath, JSON.stringify(games, null, 2) + "\n");
  writeFileSync(metaPath, JSON.stringify(meta, null, 2) + "\n");

  console.log(`\nWrote ${games.length} games → ${gamesPath}`);
  console.log(`Wrote meta → ${metaPath}`);
  console.log(`fetchedAt: ${fetchedAt}`);
  console.log(`date range (tipOff UTC): ${firstTip} → ${lastTip}`);
  console.log(`window dates: ${window.start} → ${window.end}`);
  if (result.skippedPlaceholder) {
    console.log(
      `Skipped ${result.skippedPlaceholder} TBD/placeholder event(s) (not written).`,
    );
  }
  console.log("Sample:");
  for (const g of games.slice(0, 3)) {
    console.log(
      `  ${g.id}: ${g.awayTeam} @ ${g.homeTeam} | ${g.tipOff} | ${g.arena}`,
    );
  }
  console.log("…");
  for (const g of games.slice(-2)) {
    console.log(
      `  ${g.id}: ${g.awayTeam} @ ${g.homeTeam} | ${g.tipOff} | ${g.arena}`,
    );
  }
}

main().catch((err) => {
  console.error("ABORT:", err);
  process.exit(1);
});
