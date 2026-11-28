# HoopWatch v0

Web chat assistant for mock NBA games. Ask about the schedule; the model calls a single `list_games` tool.

**Scope:** web chat only · in-memory mock games · follow/unfollow teams via chat tools · no Telegram / notifications.

## Requirements

- Node.js 20+
- A Groq API key in `.env` (see `.env.example`)

## Setup

```bash
cd /Users/segev/hoopwatch
cp .env.example .env   # if needed — keep your existing GROQ_API_KEY
# edit .env and set GROQ_API_KEY=...

npm run install:all
```

## Run

Two terminals:

```bash
# Terminal 1 — API (port 3001)
npm run dev:server

# Terminal 2 — web UI (port 5173, proxies /api → server)
npm run dev:web
```

Open **http://localhost:5173**

## API

| Method | Path | Body / query |
|--------|------|----------------|
| `POST` | `/api/chat` | `{ "userId": "...", "message": "..." }` → `{ "reply": "..." }` |
| `GET`  | `/api/history?userId=...` | → `{ "messages": [{ role, content }, ...] }` |
| `GET`  | `/api/health` | → `{ "ok": true }` |

Conversation history is in-memory per `userId` (lost on server restart). The web app stores `userId` in `localStorage`.
