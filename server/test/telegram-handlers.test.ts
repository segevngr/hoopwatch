import test from "node:test";
import assert from "node:assert/strict";
import {
  __resetTelegramHandlerDepsForTest,
  __setTelegramHandlerDepsForTest,
  handleCallbackQuery,
  handleMessage,
} from "../src/telegram/handlers.js";

test("Telegram /start sends the current intro copy", async () => {
  const sent: Array<{ text: string; replyMarkup: unknown }> = [];
  __setTelegramHandlerDepsForTest({
    async sendMessage(_token, _chatId, text, replyMarkup) {
      sent.push({ text, replyMarkup });
    },
  });

  try {
    await handleMessage("token", "groq-key", {
      message_id: 1,
      chat: { id: 1001, type: "private" },
      text: "/start",
      date: 0,
      from: { id: 7, is_bot: false, first_name: "Test" },
    });
  } finally {
    __resetTelegramHandlerDepsForTest();
  }

  assert.equal(sent.length, 1);
  assert.match(sent[0]!.text, /Hey! I'm HoopWatch — your NBA schedule buddy\./);
  assert.equal(sent[0]!.replyMarkup, undefined);
});

test("Telegram message handling sends generic fallback when assistant chat fails", async () => {
  const sent: string[] = [];
  __setTelegramHandlerDepsForTest({
    async chat() {
      throw new Error("tool failed");
    },
    async sendMessage(_token, _chatId, text) {
      sent.push(text);
    },
  });

  try {
    await handleMessage("token", "groq-key", {
      message_id: 2,
      chat: { id: 1002, type: "private" },
      text: "what's next?",
      date: 0,
      from: { id: 8, is_bot: false, first_name: "Test" },
    });
  } finally {
    __resetTelegramHandlerDepsForTest();
  }

  assert.deepEqual(sent, [
    "Sorry — something went wrong answering that. Try again in a moment.",
  ]);
});

test("Telegram callback handling sends fallback ack and message after callback failure", async () => {
  const callbackTexts: Array<string | undefined> = [];
  const sent: string[] = [];
  let sendCount = 0;

  __setTelegramHandlerDepsForTest({
    async answerCallbackQuery(_token, _id, text) {
      callbackTexts.push(text);
    },
    async sendMessage(_token, _chatId, text) {
      sendCount++;
      if (sendCount === 1) {
        throw new Error("primary send failed");
      }
      sent.push(text);
    },
  });

  try {
    await handleCallbackQuery("token", {
      id: "cb-1",
      from: { id: 9, is_bot: false, first_name: "Test" },
      message: {
        message_id: 3,
        chat: { id: 1003, type: "private" },
        text: "button",
        date: 0,
      },
      data: "digest:week",
      chat_instance: "chat-instance",
    });
  } finally {
    __resetTelegramHandlerDepsForTest();
  }

  assert.deepEqual(callbackTexts, ["This week…", "Something went wrong."]);
  assert.deepEqual(sent, ["Sorry — could not load that. Try again in a moment."]);
});
