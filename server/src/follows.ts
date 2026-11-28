/** In-memory follows keyed by userId — lost on restart */
const followsByUser = new Map<string, Set<string>>();

/** All 30 NBA teams — canonical full names for follow/unfollow */
export const NBA_TEAMS: readonly string[] = [
  "Atlanta Hawks",
  "Boston Celtics",
  "Brooklyn Nets",
  "Charlotte Hornets",
  "Chicago Bulls",
  "Cleveland Cavaliers",
  "Dallas Mavericks",
  "Denver Nuggets",
  "Detroit Pistons",
  "Golden State Warriors",
  "Houston Rockets",
  "Indiana Pacers",
  "Los Angeles Clippers",
  "Los Angeles Lakers",
  "Memphis Grizzlies",
  "Miami Heat",
  "Milwaukee Bucks",
  "Minnesota Timberwolves",
  "New Orleans Pelicans",
  "New York Knicks",
  "Oklahoma City Thunder",
  "Orlando Magic",
  "Philadelphia 76ers",
  "Phoenix Suns",
  "Portland Trail Blazers",
  "Sacramento Kings",
  "San Antonio Spurs",
  "Toronto Raptors",
  "Utah Jazz",
  "Washington Wizards",
];

/** Canonical team names available for follow/unfollow */
export function listCanonicalTeams(): string[] {
  return [...NBA_TEAMS];
}

/**
 * Common nicknames / abbreviations → canonical full name.
 * Covers every current NBA team, not only those in the mock slate.
 */
const ALIASES: Record<string, string> = {
  // Atlanta Hawks
  hawks: "Atlanta Hawks",
  atlanta: "Atlanta Hawks",
  "atlanta hawks": "Atlanta Hawks",
  atl: "Atlanta Hawks",

  // Boston Celtics
  celtics: "Boston Celtics",
  boston: "Boston Celtics",
  "boston celtics": "Boston Celtics",
  bos: "Boston Celtics",
  celts: "Boston Celtics",

  // Brooklyn Nets
  nets: "Brooklyn Nets",
  brooklyn: "Brooklyn Nets",
  "brooklyn nets": "Brooklyn Nets",
  bkn: "Brooklyn Nets",
  brk: "Brooklyn Nets",

  // Charlotte Hornets
  hornets: "Charlotte Hornets",
  charlotte: "Charlotte Hornets",
  "charlotte hornets": "Charlotte Hornets",
  cha: "Charlotte Hornets",
  cho: "Charlotte Hornets",

  // Chicago Bulls
  bulls: "Chicago Bulls",
  chicago: "Chicago Bulls",
  "chicago bulls": "Chicago Bulls",
  chi: "Chicago Bulls",

  // Cleveland Cavaliers
  cavaliers: "Cleveland Cavaliers",
  cavs: "Cleveland Cavaliers",
  cleveland: "Cleveland Cavaliers",
  "cleveland cavaliers": "Cleveland Cavaliers",
  cle: "Cleveland Cavaliers",

  // Dallas Mavericks
  mavericks: "Dallas Mavericks",
  mavs: "Dallas Mavericks",
  dallas: "Dallas Mavericks",
  "dallas mavericks": "Dallas Mavericks",
  dal: "Dallas Mavericks",

  // Denver Nuggets
  nuggets: "Denver Nuggets",
  denver: "Denver Nuggets",
  "denver nuggets": "Denver Nuggets",
  den: "Denver Nuggets",

  // Detroit Pistons
  pistons: "Detroit Pistons",
  detroit: "Detroit Pistons",
  "detroit pistons": "Detroit Pistons",
  det: "Detroit Pistons",

  // Golden State Warriors
  warriors: "Golden State Warriors",
  "golden state": "Golden State Warriors",
  "golden state warriors": "Golden State Warriors",
  gsw: "Golden State Warriors",
  gs: "Golden State Warriors",
  dubs: "Golden State Warriors",

  // Houston Rockets
  rockets: "Houston Rockets",
  houston: "Houston Rockets",
  "houston rockets": "Houston Rockets",
  hou: "Houston Rockets",

  // Indiana Pacers
  pacers: "Indiana Pacers",
  indiana: "Indiana Pacers",
  "indiana pacers": "Indiana Pacers",
  ind: "Indiana Pacers",

  // Los Angeles Clippers
  clippers: "Los Angeles Clippers",
  clips: "Los Angeles Clippers",
  "la clippers": "Los Angeles Clippers",
  "los angeles clippers": "Los Angeles Clippers",
  lac: "Los Angeles Clippers",

  // Los Angeles Lakers
  lakers: "Los Angeles Lakers",
  "la lakers": "Los Angeles Lakers",
  "los angeles lakers": "Los Angeles Lakers",
  lal: "Los Angeles Lakers",

  // Memphis Grizzlies
  grizzlies: "Memphis Grizzlies",
  grizz: "Memphis Grizzlies",
  memphis: "Memphis Grizzlies",
  "memphis grizzlies": "Memphis Grizzlies",
  mem: "Memphis Grizzlies",

  // Miami Heat
  heat: "Miami Heat",
  miami: "Miami Heat",
  "miami heat": "Miami Heat",
  mia: "Miami Heat",

  // Milwaukee Bucks
  bucks: "Milwaukee Bucks",
  milwaukee: "Milwaukee Bucks",
  "milwaukee bucks": "Milwaukee Bucks",
  mil: "Milwaukee Bucks",

  // Minnesota Timberwolves
  timberwolves: "Minnesota Timberwolves",
  wolves: "Minnesota Timberwolves",
  "t-wolves": "Minnesota Timberwolves",
  twolves: "Minnesota Timberwolves",
  minnesota: "Minnesota Timberwolves",
  "minnesota timberwolves": "Minnesota Timberwolves",
  min: "Minnesota Timberwolves",

  // New Orleans Pelicans
  pelicans: "New Orleans Pelicans",
  pels: "New Orleans Pelicans",
  "new orleans": "New Orleans Pelicans",
  "new orleans pelicans": "New Orleans Pelicans",
  nop: "New Orleans Pelicans",
  no: "New Orleans Pelicans",

  // New York Knicks
  knicks: "New York Knicks",
  "new york": "New York Knicks",
  "new york knicks": "New York Knicks",
  "ny knicks": "New York Knicks",
  nyk: "New York Knicks",
  ny: "New York Knicks",

  // Oklahoma City Thunder
  thunder: "Oklahoma City Thunder",
  okc: "Oklahoma City Thunder",
  "oklahoma city": "Oklahoma City Thunder",
  "oklahoma city thunder": "Oklahoma City Thunder",
  oklahoma: "Oklahoma City Thunder",

  // Orlando Magic
  magic: "Orlando Magic",
  orlando: "Orlando Magic",
  "orlando magic": "Orlando Magic",
  orl: "Orlando Magic",

  // Philadelphia 76ers
  "76ers": "Philadelphia 76ers",
  sixers: "Philadelphia 76ers",
  philly: "Philadelphia 76ers",
  philadelphia: "Philadelphia 76ers",
  "philadelphia 76ers": "Philadelphia 76ers",
  phi: "Philadelphia 76ers",

  // Phoenix Suns
  suns: "Phoenix Suns",
  phoenix: "Phoenix Suns",
  "phoenix suns": "Phoenix Suns",
  phx: "Phoenix Suns",
  pho: "Phoenix Suns",

  // Portland Trail Blazers
  blazers: "Portland Trail Blazers",
  portland: "Portland Trail Blazers",
  "trail blazers": "Portland Trail Blazers",
  "portland trail blazers": "Portland Trail Blazers",
  "portland blazers": "Portland Trail Blazers",
  por: "Portland Trail Blazers",

  // Sacramento Kings
  kings: "Sacramento Kings",
  sacramento: "Sacramento Kings",
  "sacramento kings": "Sacramento Kings",
  sac: "Sacramento Kings",

  // San Antonio Spurs
  spurs: "San Antonio Spurs",
  "san antonio": "San Antonio Spurs",
  "san antonio spurs": "San Antonio Spurs",
  sas: "San Antonio Spurs",
  sa: "San Antonio Spurs",

  // Toronto Raptors
  raptors: "Toronto Raptors",
  raps: "Toronto Raptors",
  toronto: "Toronto Raptors",
  "toronto raptors": "Toronto Raptors",
  tor: "Toronto Raptors",

  // Utah Jazz
  jazz: "Utah Jazz",
  utah: "Utah Jazz",
  "utah jazz": "Utah Jazz",
  uta: "Utah Jazz",

  // Washington Wizards
  wizards: "Washington Wizards",
  wiz: "Washington Wizards",
  washington: "Washington Wizards",
  "washington wizards": "Washington Wizards",
  was: "Washington Wizards",
  wsh: "Washington Wizards",
};

function normalize(input: string): string {
  return input.trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * Resolve user input to a canonical NBA team name.
 * Returns null if the team is unknown.
 */
export function resolveTeam(input: string): string | null {
  const key = normalize(input);
  if (!key) return null;

  const fromAlias = ALIASES[key];
  if (fromAlias) return fromAlias;

  // Exact / case-insensitive match against canonical names
  const canonical = listCanonicalTeams();
  const exact = canonical.find((t) => normalize(t) === key);
  if (exact) return exact;

  // Unique substring of a canonical name (e.g. partial full-name input)
  const substringHits = canonical.filter((t) => normalize(t).includes(key));
  if (substringHits.length === 1) return substringHits[0]!;

  return null;
}

function getSet(userId: string): Set<string> {
  let set = followsByUser.get(userId);
  if (!set) {
    set = new Set();
    followsByUser.set(userId, set);
  }
  return set;
}

export type FollowResult =
  | { ok: true; team: string; teams: string[] }
  | { ok: false; error: string };

export function followTeam(userId: string, teamInput: string): FollowResult {
  const team = resolveTeam(teamInput);
  if (!team) {
    return {
      ok: false,
      error: `Unknown team "${teamInput.trim()}". Use a current NBA team (full name, nickname, or abbreviation).`,
    };
  }
  const set = getSet(userId);
  if (set.has(team)) {
    return { ok: false, error: `You are already following ${team}.` };
  }
  set.add(team);
  return { ok: true, team, teams: listFollowedTeams(userId) };
}

export function unfollowTeam(userId: string, teamInput: string): FollowResult {
  const team = resolveTeam(teamInput);
  if (!team) {
    return {
      ok: false,
      error: `Unknown team "${teamInput.trim()}". Use a current NBA team (full name, nickname, or abbreviation).`,
    };
  }
  const set = getSet(userId);
  if (!set.has(team)) {
    return { ok: false, error: `You are not following ${team}.` };
  }
  set.delete(team);
  return { ok: true, team, teams: listFollowedTeams(userId) };
}

export function listFollowedTeams(userId: string): string[] {
  const set = followsByUser.get(userId);
  if (!set || set.size === 0) return [];
  return [...set].sort();
}
