export type Game = {
  id: string;
  homeTeam: string;
  awayTeam: string;
  tipOff: string;
  arena: string;
};

/** Mock NBA slate — in-memory only for v0 */
export const GAMES: Game[] = [
  {
    id: "g1",
    homeTeam: "Los Angeles Lakers",
    awayTeam: "Boston Celtics",
    tipOff: "2026-11-29T02:00:00.000Z",
    arena: "Crypto.com Arena",
  },
  {
    id: "g2",
    homeTeam: "Golden State Warriors",
    awayTeam: "Phoenix Suns",
    tipOff: "2026-11-29T03:30:00.000Z",
    arena: "Chase Center",
  },
  {
    id: "g3",
    homeTeam: "New York Knicks",
    awayTeam: "Miami Heat",
    tipOff: "2026-11-29T00:00:00.000Z",
    arena: "Madison Square Garden",
  },
  {
    id: "g4",
    homeTeam: "Dallas Mavericks",
    awayTeam: "Denver Nuggets",
    tipOff: "2026-11-30T01:00:00.000Z",
    arena: "American Airlines Center",
  },
  {
    id: "g5",
    homeTeam: "Milwaukee Bucks",
    awayTeam: "Chicago Bulls",
    tipOff: "2026-11-30T00:30:00.000Z",
    arena: "Fiserv Forum",
  },
  {
    id: "g6",
    homeTeam: "Philadelphia 76ers",
    awayTeam: "Brooklyn Nets",
    tipOff: "2026-12-01T00:00:00.000Z",
    arena: "Wells Fargo Center",
  },
  {
    id: "g7",
    homeTeam: "Oklahoma City Thunder",
    awayTeam: "Minnesota Timberwolves",
    tipOff: "2026-12-01T01:30:00.000Z",
    arena: "Paycom Center",
  },
  {
    id: "g8",
    homeTeam: "Cleveland Cavaliers",
    awayTeam: "Atlanta Hawks",
    tipOff: "2026-12-02T00:00:00.000Z",
    arena: "Rocket Mortgage FieldHouse",
  },
  {
    id: "g9",
    homeTeam: "Sacramento Kings",
    awayTeam: "Los Angeles Clippers",
    tipOff: "2026-12-02T03:00:00.000Z",
    arena: "Golden 1 Center",
  },
];

export function listGames(): Game[] {
  return GAMES;
}
