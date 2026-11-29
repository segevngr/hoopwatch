import test from "node:test";
import assert from "node:assert/strict";
import { mapWebChatError } from "../src/chat-errors.js";

test("mapWebChatError maps timeout to 504 with safe message", () => {
  const mapped = mapWebChatError(new Error("LLM request timed out after 20000ms"));
  assert.deepEqual(mapped, {
    status: 504,
    error: "The assistant is taking too long to respond. Please try again.",
    safe: "LLM request timed out after 20000ms",
  });
});

test("mapWebChatError keeps generic failures as 502 and redacts secrets", () => {
  const mapped = mapWebChatError(new Error("boom gsk_secret123"));
  assert.equal(mapped.status, 502);
  assert.equal(mapped.error, "Groq chat failed: boom [redacted]");
  assert.equal(mapped.safe, "boom [redacted]");
});
