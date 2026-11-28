import type { Game } from "./types";

function formatTipOff(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

type Props = {
  games: Game[];
};

export function GamesTable({ games }: Props) {
  if (games.length === 0) return null;

  return (
    <div className="games-table-wrap">
      <table className="games-table">
        <caption className="sr-only">Upcoming games</caption>
        <thead>
          <tr>
            <th scope="col">Away</th>
            <th scope="col">Home</th>
            <th scope="col">Tip-off</th>
            <th scope="col">Arena</th>
          </tr>
        </thead>
        <tbody>
          {games.map((g) => (
            <tr key={g.id}>
              <td data-label="Away">{g.awayTeam}</td>
              <td data-label="Home">{g.homeTeam}</td>
              <td data-label="Tip-off">{formatTipOff(g.tipOff)}</td>
              <td data-label="Arena">{g.arena}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}