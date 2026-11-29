# HoopWatch

NBA schedule assistant for web chat and Telegram. Ask in plain English to follow teams, browse upcoming games, get tonight/this-week digests, and see head-to-head matchups between teams you follow.

## Live demo

- Web: https://hoopwatch-production.up.railway.app/
- Telegram: [@hoop_watch_bot](https://t.me/hoop_watch_bot)

## Setup instructions

### Prerequisites
- Node.js 20+
- A Groq API key
- Optional: a Telegram bot token from BotFather

### 1. Install
npm run install:all

### 2. Configure env
Copy .env.example to .env and set:
- GROQ_API_KEY
- PORT=3001 (optional)
- TELEGRAM_BOT_TOKEN (optional; omit for web-only)

### 3. Run locally
npm run dev:server   # API + Telegram long poll on :3001
npm run dev:web      # Vite UI on :5173 (proxies /api)

Open http://localhost:5173

### 4. Telegram (optional)
Set TELEGRAM_BOT_TOKEN, start the server, message the bot, send /start.
Keep only one server process running so long polling does not conflict.

### 5. Schedule data
Season schedule is in server/data/games.json. Refresh with: npm run fetch:games

### 6. Tests
npm --prefix server run test

## Architecture

web/ (Vite + React) talks to Express via /api/chat and /api/history.
server/ runs:
- Groq tool-calling assistant
- per-user in-memory follows + history
- games/digest/H2H tools over games.json
- Telegram long-poll bot with inline buttons

Web and Telegram share the same tools. Identity is per channel (web userId vs Telegram chat id).

## Design decisions

- Tool-calling for schedule actions so UI can render structured game tables.
- Fixed JSON schedule (`games.json`) so the demo does not depend on realtime fetches (harder to demo reliably).
- In-memory follows and chat history on purpose for this challenge (simple and fast). A real database would be better for persistence across restarts and multi-instance hosting.
- Telegram long polling for simple local/demo operation without a public webhook URL. Webhooks would be better in production for hosting efficiency and scale.
- Channel-native UX: Telegram buttons for digests/H2H/Next 10; web chat + tables.

## Reliability

- LLM calls time out after ~20s with a clear user-facing retry message (web maps timeouts to 504 vs generic 502 failures).
- Safer error logging (sanitize tokens/secrets in logs; distinguish timeout vs other failures).
- Focused unit tests for tools, channel isolation, error mapping, and Telegram fallbacks.
- Telegram chat/button failures send a generic fallback reply and log the failure separately if the fallback send also fails.

## Known limitations

- Follows and history reset when the server restarts (in-memory).
- No login/signup auth; web identifies the user via a `userId` in localStorage.
- Only one long-polling process per bot token.
- Local/dev still runs web and API as separate processes; production (`npm start` after `npm run build`) serves the Vite build from Express when `web/dist` exists.
- Groq free-tier latency can vary; slow calls time out after ~20s.
- Schedule quality depends on games.json (including team-name aliases).
- No authenticated multi-device sync for web.

## What I would improve with more time

- Persist follows and history in a real database.
- Add auth (login/signup).
- Switch Telegram to webhooks for production hosting.
- Stronger cancellation of timed-out upstream LLM requests.
- More end-to-end coverage of tool + Telegram flows and timezone-aware digests.
