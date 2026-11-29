import cors from "cors";
import dotenv from "dotenv";
import express from "express";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chat, type ChatChannel } from "./assistant.js";
import { mapWebChatError } from "./chat-errors.js";
import { toPublicHistory } from "./history.js";
import { startTelegramBot } from "./telegram/index.js";

function parseChannel(raw: unknown): ChatChannel {
  const value = String(raw ?? "").trim().toLowerCase();
  return value === "telegram" ? "telegram" : "web";
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../.env") });

const PORT = Number(process.env.PORT) || 3001;
const GROQ_API_KEY = process.env.GROQ_API_KEY?.trim() ?? "";
const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN?.trim() ?? "";

const app = express();
app.use(cors());
app.use(express.json());

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, service: "hoopwatch" });
});

app.get("/api/history", (req, res) => {
  const userId = String(req.query.userId ?? "").trim();
  if (!userId) {
    res.status(400).json({ error: "userId query parameter is required" });
    return;
  }
  res.json({ messages: toPublicHistory(userId) });
});

app.post("/api/chat", async (req, res) => {
  const startedAt = Date.now();
  try {
    const userId = String(req.body?.userId ?? "").trim();
    const message = String(req.body?.message ?? "").trim();
    const channel = parseChannel(req.body?.channel);

    if (!userId) {
      res.status(400).json({ error: "userId is required" });
      return;
    }
    if (!message) {
      res.status(400).json({ error: "message is required" });
      return;
    }
    if (!GROQ_API_KEY) {
      res.status(500).json({
        error: "GROQ_API_KEY is not set. Add it to /Users/segev/hoopwatch/.env",
      });
      return;
    }

    const { reply, games } = await chat(userId, message, GROQ_API_KEY, {
      channel,
    });
    res.json(games ? { reply, games } : { reply });
    const durationMs = Date.now() - startedAt;
    console.log(
      `[api] /api/chat ok user=${userId} channel=${channel} status=${res.statusCode} durationMs=${durationMs}`,
    );
  } catch (err) {
    const mapped = mapWebChatError(err);
    console.error("chat error:", mapped.safe);
    res.status(mapped.status).json({ error: mapped.error });
  }
});

/** Serve the Vite production build when present (Railway / single-service deploy). */
const webDist = path.resolve(__dirname, "../../web/dist");
const webIndex = path.join(webDist, "index.html");
if (existsSync(webIndex)) {
  app.use(express.static(webDist));
  app.get(/^(?!\/api(?:\/|$)).*/, (_req, res) => {
    res.sendFile(webIndex);
  });
  console.log(`Serving web UI from ${webDist}`);
}

app.listen(PORT, () => {
  console.log(`HoopWatch server listening on http://localhost:${PORT}`);
  void startTelegramBot({
    token: TELEGRAM_BOT_TOKEN,
    groqApiKey: GROQ_API_KEY,
  }).catch((err) => {
    const raw = err instanceof Error ? err.message : "Unknown error";
    console.error(
      "Telegram failed to start:",
      raw.replace(/\d{8,}:[A-Za-z0-9_-]+/g, "[redacted]"),
    );
  });
});
