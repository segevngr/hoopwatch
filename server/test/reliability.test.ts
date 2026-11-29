import test from "node:test";
import assert from "node:assert/strict";
import { followTeam, listFollowedTeams } from "../src/follows.js";
import { listFollowedH2H } from "../src/digest.js";
import { setHistory, toPublicHistory } from "../src/history.js";
import { isLlmTimeoutError } from "../src/assistant.js";

function uniqueUser(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

test("follow state is isolated per user", () => {
  const userA = uniqueUser("follows-a");
  const userB = uniqueUser("follows-b");

  const a = followTeam(userA, "Lakers");
  assert.equal(a.ok, true);
  assert.deepEqual(listFollowedTeams(userA), ["Los Angeles Lakers"]);
  assert.deepEqual(listFollowedTeams(userB), []);
});

test("history public view stays isolated and strips non-user/assistant roles", () => {
  const userA = uniqueUser("history-a");
  const userB = uniqueUser("history-b");

  setHistory(userA, [
    { role: "system", content: "internal prompt" },
    { role: "user", content: "show games" },
    { role: "tool", tool_call_id: "c1", content: "{\"ok\":true}" },
    { role: "assistant", content: "Here are the next games." },
  ], [
    {
      id: "g1",
      homeTeam: "Los Angeles Lakers",
      awayTeam: "Boston Celtics",
      tipOff: "2027-01-01T01:00:00.000Z",
      arena: "Arena",
    },
  ]);

  setHistory(userB, [{ role: "assistant", content: "Only B sees this." }]);

  assert.deepEqual(toPublicHistory(userA), [
    { role: "user", content: "show games" },
    {
      role: "assistant",
      content: "Here are the next games.",
      games: [
        {
          id: "g1",
          homeTeam: "Los Angeles Lakers",
          awayTeam: "Boston Celtics",
          tipOff: "2027-01-01T01:00:00.000Z",
          arena: "Arena",
        },
      ],
    },
  ]);
  assert.deepEqual(toPublicHistory(userB), [
    { role: "assistant", content: "Only B sees this." },
  ]);
});
