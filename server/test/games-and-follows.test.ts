import test from "node:test";
import assert from "node:assert/strict";
import {
  followTeam,
  listFollowedTeams,
  unfollowTeam,
} from "../src/follows.js";
import { GAMES, listGames } from "../src/games.js";

function uniqueUser(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

test("listGames paginates upcoming games without overlap", () => {
  const now = new Date("2026-01-01T00:00:00.000Z");
  const firstPage = listGames(5, 0, now);
  const secondPage = listGames(5, 5, now);

  assert.equal(firstPage.length, 5);
  assert.equal(secondPage.length, 5);
  assert.deepEqual(
    new Set([...firstPage, ...secondPage].map((g) => g.id)).size,
    10,
  );
  assert.ok(
    firstPage.every(
      (g, i) =>
        i === 0 ||
        new Date(firstPage[i - 1]!.tipOff).getTime() <=
          new Date(g.tipOff).getTime(),
    ),
  );
});

test("followTeam resolves alias and canonical names and rejects duplicates", () => {
  const aliasUser = uniqueUser("follow-alias");
  const canonicalUser = uniqueUser("follow-canonical");

  const aliasResult = followTeam(aliasUser, "Clippers");
  assert.equal(aliasResult.ok, true);
  assert.deepEqual(listFollowedTeams(aliasUser), ["Los Angeles Clippers"]);

  const canonicalResult = followTeam(canonicalUser, "Los Angeles Lakers");
  assert.equal(canonicalResult.ok, true);
  assert.deepEqual(listFollowedTeams(canonicalUser), ["Los Angeles Lakers"]);

  const duplicate = followTeam(aliasUser, "Los Angeles Clippers");
  assert.equal(duplicate.ok, false);
  if (!duplicate.ok) {
    assert.match(duplicate.error, /already following/i);
  }
});

test("unfollowTeam removes followed team and rejects missing team", () => {
  const user = uniqueUser("unfollow");
  assert.equal(followTeam(user, "Lakers").ok, true);

  const removed = unfollowTeam(user, "Los Angeles Lakers");
  assert.equal(removed.ok, true);
  assert.deepEqual(listFollowedTeams(user), []);

  const missing = unfollowTeam(user, "Lakers");
  assert.equal(missing.ok, false);
  if (!missing.ok) {
    assert.match(missing.error, /not following/i);
  }
});

test("listFollowedTeams is isolated per user", () => {
  const userA = uniqueUser("list-followed-a");
  const userB = uniqueUser("list-followed-b");

  assert.equal(followTeam(userA, "Celtics").ok, true);
  assert.equal(followTeam(userB, "Lakers").ok, true);

  assert.deepEqual(listFollowedTeams(userA), ["Boston Celtics"]);
  assert.deepEqual(listFollowedTeams(userB), ["Los Angeles Lakers"]);
});

test("games fixture is populated enough for pagination coverage", () => {
  assert.ok(GAMES.length > 20);
});
