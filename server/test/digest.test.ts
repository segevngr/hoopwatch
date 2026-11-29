import test from "node:test";
import assert from "node:assert/strict";
import { listFollowedH2H, listFollowedGames } from "../src/digest.js";
import { followTeam } from "../src/follows.js";

function uniqueUser(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

test("listFollowedH2H returns only games between followed teams with alias normalization", () => {
  const user = uniqueUser("h2h-alias");
  assert.equal(followTeam(user, "Lakers").ok, true);
  assert.equal(followTeam(user, "Clippers").ok, true);

  const result = listFollowedH2H(user, new Date("2026-11-29T00:00:00.000Z"));

  assert.equal(result.needTwoTeams, false);
  assert.ok(result.games.length > 0);
  assert.ok(
    result.games.some(
      (g) =>
        (g.homeTeam === "LA Clippers" && g.awayTeam === "Los Angeles Lakers") ||
        (g.homeTeam === "Los Angeles Lakers" && g.awayTeam === "LA Clippers"),
    ),
  );
});

test("listFollowedGames returns a clear no-games result when window is empty", () => {
  const user = uniqueUser("digest-empty");
  assert.equal(followTeam(user, "Lakers").ok, true);

  const result = listFollowedGames(user, "tonight", new Date("2030-07-01T00:00:00.000Z"));

  assert.equal(result.emptyFollows, false);
  assert.deepEqual(result.games, []);
  assert.equal(result.message, "No games for your followed teams tonight.");
});
