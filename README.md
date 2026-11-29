# HoopWatch v0

Web + Telegram chat assistant for upcoming NBA games. Ask about the schedule; the model calls tools (`list_games`, `list_followed_games`, `list_followed_h2h`, `follow_team`, `unfollow_team`, `list_followed_teams`).

**Scope:** web chat · Telegram long-polling demo · schedule from ESPN NBA team schedules (full regular season) · `list_games` = next 10 by tip-off from now · follow/unfollow via chat tools · personalized week/tonight/H2H digest (tool + Telegram inline buttons) · no tip-off scheduler / proactive alerts.

## Schedule data

Games load at runtime from `server/data/games.json` (Game shape: `id`, `homeTeam`, `awayTeam`, `tipOff` ISO, `arena`). Provenance is in `server/data/games.meta.json` (`source`, `sourceUrls`, `fetchedAt`, window).

- **Source (default):** [ESPN NBA team schedules](https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams) — all 30 teams’ regular-season events for the season year (ESPN `season=2027` = **2026-27**), deduped by event id. TBD/placeholder Cup slots are skipped. NBA CDN schedule endpoints returned 403 from this environment.
- **Window:** full regular season tip-off span from the fetch (currently ~2026-10-20 → 2027-04-12 UTC; ~1230 named games when ESPN has published the full slate). Provenance/`window` live in `games.meta.json`.
- **Refresh** (aborts on HTTP/parse failure or incomplete season slate; does not invent games):

```bash
npm run fetch:games
# or: npm run fetch:games --prefix server
# defaults: SEASON=2027 SEASON_TYPE=2 MIN_GAMES=1200
# legacy short window: DAYS=14 START=2026-11-29 npm run fetch:games
```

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

Telegram `userId` is the chat id (string). When the assistant returns games, the bot appends a compact plain-text list under the caption, grouped by UTC day (no HTML table).

### Next 10 games

- Ask in chat about upcoming games → `list_games` returns at most the **next 10** games with `tipOff >= now`, sorted by tip-off (web table + Telegram list).
- Telegram: after a `list_games` reply that returned a full page (10 games), the reply includes a **Next 10** inline button. Tap runs `listGames(limit, offset)` directly (no LLM), skipping games already shown; each full page re-attaches Next 10 with the next offset. `/start` and other replies do not show Next 10.

### Followed-team digest

- Ask in chat: “what’s on for my teams this week?” or “tonight’s games for my teams” → `list_followed_games` (`window`: `week` | `tonight`/`today`).
- Ask for head-to-head / games between followed teams → `list_followed_h2h` (both sides must be followed). Fewer than 2 follows → clear “need 2 teams” message (tool still runs).
- Empty follows → clear “follow a team first” message.
- Web: after a successful follow, the reply appends text hints — **Try this week digest / tonight digest** (and **/ head-to-head** when follows ≥ 2). Telegram does not add those hints.
- Telegram: with follows, replies also include **This week digest** / **Tonight digest**; with **2+ follows**, **Head-to-head**. Button taps run digest/H2H directly (same logic as the tools, no LLM). Digests still search the full season slate.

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
| `POST` | `/api/chat` | `{ "userId": "...", "message": "...", "channel": "web" }` (`channel` optional; `"web"` \| `"telegram"`, default `web`) → `{ "reply": "..." }` (optional `games`) |
| `GET`  | `/api/history?userId=...` | → `{ "messages": [{ role, content }, ...] }` |
| `GET`  | `/api/health` | → `{ "ok": true }` |

Conversation history is in-memory per `userId` (lost on server restart). The web app stores `userId` in `localStorage`; Telegram uses `chat.id` as `userId`.
