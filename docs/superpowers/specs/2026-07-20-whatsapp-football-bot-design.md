# WhatsApp Football Reminder Bot — Design

**Date:** 2026-07-20
**Status:** Approved

## Purpose

A personal bot that sends WhatsApp messages reminding the user about upcoming
football matches across their favorite competitions, so they remember to watch.
All times are shown in **IST** (Asia/Kolkata). It is single-user, config-driven,
and runs 24/7 on the user's EC2 instance.

## Scope

Three kinds of messages, delivered to the user's own WhatsApp "Message Yourself"
chat:

1. **Daily digest** — 8:00 AM IST every day, listing that day's matches across
   the tracked competitions (fixture + IST kickoff time).
2. **Pre-match reminder** — 30 minutes before each match kicks off.
3. **Final score** — one message shortly after each tracked match ends.

### Competitions tracked

All nine, by API-Football league ID:

| Competition | Type | Notes |
|---|---|---|
| FIFA World Cup | International | Seasonal (every 4y) |
| UEFA Champions League | Club | Everyday driver |
| Premier League | Domestic | Everyday driver |
| UEFA European Championship (Euro) | International | Seasonal (every 4y) |
| La Liga | Domestic | Everyday driver |
| Serie A | Domestic | Everyday driver |
| Bundesliga | Domestic | Everyday driver |
| Copa América | International | Seasonal (every 2–4y) |
| Ligue 1 | Domestic | Everyday driver |

Seasonal competitions stay configured permanently; when they are not running
they simply return no fixtures, which requires no special handling.

## Technology choices

- **Runtime:** Node.js
- **WhatsApp delivery:** `whatsapp-web.js` (unofficial, free, no 24h window /
  template restrictions). QR-code login once; session persisted to disk so it
  survives restarts.
- **Match data:** API-Football (api-sports.io), free tier (100 requests/day).
- **Hosting:** EC2 (`t2.micro`/`t3.micro` free tier) with a small swap file
  (headless Chrome used by whatsapp-web.js is memory-hungry on 1GB).
- **Process manager:** `pm2` — restart on reboot, keep the process alive.

## Components

Each component has one job and a well-defined interface. No component knows the
internals of another.

### `whatsapp.js`
Owns the whatsapp-web.js client and session lifecycle (QR login, ready state,
reconnection). Exposes:
- `sendMessage(text)` — send a text message to the configured target chat.

Nothing else in the system knows how WhatsApp works.

### `football.js`
Owns all API-Football HTTP calls and IST timezone conversion. Exposes:
- `getTodaysFixtures()` — return today's fixtures across tracked leagues, with
  kickoff times converted to IST.
- `getFinalScore(matchId)` — return the final score for a finished match, or a
  signal that it is not finished yet.

Nothing else knows about the API or timezone math.

### `scheduler.js`
The brain. Each morning it:
1. Calls `football.getTodaysFixtures()`.
2. Sends the digest via `whatsapp.sendMessage()`.
3. For each match, schedules a reminder job at `kickoff − 30 min` and a
   score-check job at roughly `kickoff + 2h`.

### `config.js`
Single source of tweakable settings: league IDs, timezone (Asia/Kolkata),
digest time (08:00), reminder lead time (30 min), target chat, API key handling.

### `index.js`
Wires the components together, starts the WhatsApp client, and starts the daily
cron.

## Data flow (one day)

```
8:00 AM IST cron
   → football.getTodaysFixtures()      (1 API call)
   → whatsapp.sendMessage(digest)
   → for each match:
        schedule reminder    @ kickoff − 30 min
        schedule score-check @ kickoff + ~2h
Reminder fires → whatsapp.sendMessage("⚽ Match in 30 min: ...")
Score fires    → football.getFinalScore()
                 → if final:      whatsapp.sendMessage("Full time: ...")
                 → if not final:  retry after a delay (give up after a couple tries)
```

## API budget

Approximately 1 digest call + 1 score call per match per day. A busy day
(~15–20 matches) stays well under the 100/day free-tier limit. Score checks that
find a match still in progress retry a limited number of times, which stays
within budget.

## Error handling

- **API down / no internet:** log and skip that cycle; retry at the next
  scheduled run. Never crash the process.
- **WhatsApp session drops:** log a clear, actionable message (re-scan QR); the
  core service stays running.
- **Score not final on first check:** retry after a delay; give up gracefully
  after a couple of attempts.

## Explicitly out of scope (YAGNI)

- Live minute-by-minute in-match updates
- Web UI or dashboard
- Database (in-memory day state is enough; jobs are rescheduled each morning)
- Multiple users
- Configurable leagues via chat commands

## Deployment notes

- New git repo at `~/whatsapp-football-bot`.
- API key and any secrets via environment variables / `.env` (git-ignored).
- WhatsApp session directory git-ignored and persisted on the EC2 disk.
- Run under `pm2` with startup-on-boot enabled.
