# HoopWatch v0

Web + Telegram chat assistant for mock NBA games. Ask about the schedule; the model calls tools (`list_games`, `follow_team`, `unfollow_team`, `list_followed_teams`).

**Scope:** web chat · Telegram long-polling demo · in-memory mock games · follow/unfollow via chat tools · no proactive game notifications.

## Requirements

- Node.js 20+
- A Groq API key in `.env` (see `.env.example`)
- Optional: a Telegram bot token for the chat demo

## Setup

```bash
cd /Users/segev/hoopwatch
cp .env.example .env   # if needed — keep your existing keys
# edit .env and set GROQ_API_KEY=...
# optional: TELEGRAM_BOT_TOKEN=... (from @BotFather)

npm run install:all
```

### Telegram bot (optional)

1. Open Telegram and message [@BotFather](https://t.me/BotFather).
2. Create a bot with `/newbot` and copy the token into `.env` as `TELEGRAM_BOT_TOKEN=...`.
3. Start the API server (`npm run dev:server`). On boot it clears any webhook (`deleteWebhook`) and starts **long polling** (`getUpdates`).
4. Open your bot in Telegram (search its `@username` or use the `t.me/...` link BotFather gave you) and send a message.

This demo uses **long polling instead of a webhook** so you can run locally without a public HTTPS URL. If `TELEGRAM_BOT_TOKEN` is missing, the server logs a skip message and web chat still works. Proactive game notifications are out of scope.

Telegram `userId` is the chat id (string). When the assistant returns games, the bot appends a compact plain-text list under the caption (no HTML table).

## Run

Two terminals:

```bash
# Terminal 1 — API (port 3001; also starts Telegram polling if token is set)
npm run dev:server

# Terminal 2 — web UI (port 5173, proxies /api → server)
npm run dev:web
```

Open **http://localhost:5173** for the web UI, or chat with the Telegram bot if configured.

## API

| Method | Path | Body / query |
|--------|------|----------------|
| `POST` | `/api/chat` | `{ "userId": "...", "message": "..." }` → `{ "reply": "..." }` (optional `games`) |
| `GET`  | `/api/history?userId=...` | → `{ "messages": [{ role, content }, ...] }` |
| `GET`  | `/api/health` | → `{ "ok": true }` |

Conversation history is in-memory per `userId` (lost on server restart). The web app stores `userId` in `localStorage`; Telegram uses `chat.id` as `userId`.
