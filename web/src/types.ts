export type Game = {
  id: string;
  homeTeam: string;
  awayTeam: string;
  tipOff: string;
  arena: string;
};

export type Message = {
  role: "user" | "assistant";
  content: string;
  games?: Game[];
};