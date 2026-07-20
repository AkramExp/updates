# WhatsApp Football Reminder Bot Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A personal Node.js bot running on EC2 that sends WhatsApp messages (daily digest, 30-min pre-match reminders, and final scores) for 9 football competitions, all in IST.

**Architecture:** Small ES-module Node service. Pure, injectable components: `config` (settings), `formatters` (pure message strings), `football` (API-Football client, factory with injected `fetch`/`now`), `scheduler` (the brain, factory with injected deps), `whatsapp` (thin whatsapp-web.js wrapper), and `index` (wiring + daily cron). Business logic is unit-tested via dependency injection; only the thin WhatsApp/cron wiring is tested manually.

**Tech Stack:** Node.js 18+ (built-in `fetch` + built-in `node:test`), ES modules, `luxon` (timezone/IST math), `whatsapp-web.js` + `qrcode-terminal` (delivery), `node-cron` (daily trigger), `pm2` (process manager on EC2). Data from API-Football (api-sports.io) free tier.

## Global Constraints

- **Node.js 18 or newer** — required for global `fetch` and the built-in `node:test` runner. No `axios`, no third-party test framework.
- **ES modules** — `package.json` has `"type": "module"`; use `import`/`export` everywhere.
- **All user-facing times in IST** — timezone is `Asia/Kolkata`, handled via `luxon`. Never print a raw UTC time.
- **Business logic is injectable and unit-tested** — `football` and `scheduler` are factory functions that accept their dependencies (`fetch`, `now`, `scheduleAt`, `football`, `whatsapp`) as parameters so tests pass fakes. No module reaches for a global clock or network directly inside business logic.
- **Secrets via environment** — API key from `process.env.API_FOOTBALL_KEY`. Never hard-code it. `.env`, `.wwebjs_auth/`, `.wwebjs_cache/`, `node_modules/` stay git-ignored (already in `.gitignore`).
- **Frequent commits** — one commit per task, using the message shown in that task's final step.

---

## File Structure

- `package.json` — ESM project manifest, deps, `test` script.
- `src/config.js` — league IDs, timezone, digest time, lead/score-check timings, API base/key. Single source of tunable settings.
- `src/formatters.js` — pure functions: `formatDigest`, `formatReminder`, `formatFinalScore`. No I/O.
- `src/football.js` — `createFootballClient({ apiKey, fetchFn, now })` → `{ getTodaysFixtures, getFinalScore }`. Owns all API-Football calls + IST conversion.
- `src/scheduler.js` — `createScheduler({ football, whatsapp, now, scheduleAt })` → `{ runDailyCycle }`. The brain.
- `src/whatsapp.js` — `createWhatsApp()` → `{ start, sendMessage }`. Thin whatsapp-web.js wrapper (manual test only).
- `src/index.js` — wires everything, starts WhatsApp, runs today's cycle once, schedules the daily 8 AM IST cron.
- `test/formatters.test.js`, `test/football.test.js`, `test/scheduler.test.js` — unit tests.
- `README.md` — setup, API key, EC2 + pm2 deploy, QR login.

**Shared data shapes (used across tasks):**

```
Fixture = {
  id: number,          // API-Football fixture id
  leagueName: string,  // e.g. "Premier League"
  home: string,        // home team name
  away: string,        // away team name
  kickoff: DateTime    // luxon DateTime in zone Asia/Kolkata
}

Score = {
  finished: boolean,
  home: string,
  away: string,
  homeGoals: number | null,
  awayGoals: number | null
}
```

---

### Task 1: Project scaffold + config

**Files:**
- Create: `package.json`
- Create: `src/config.js`
- Test: `test/config.test.js`

**Interfaces:**
- Consumes: nothing.
- Produces: `config` default export — object with `LEAGUES` (array of `{ id: number, name: string }`), `TIMEZONE` (`'Asia/Kolkata'`), `DIGEST_HOUR` (`8`), `DIGEST_MINUTE` (`0`), `REMINDER_LEAD_MINUTES` (`30`), `SCORE_CHECK_DELAY_MINUTES` (`120`), `SCORE_CHECK_RETRY_MINUTES` (`20`), `MAX_SCORE_RETRIES` (`3`), `API_BASE` (`'https://v3.football.api-sports.io'`), `apiKey()` (function returning `process.env.API_FOOTBALL_KEY`).

- [ ] **Step 1: Create `package.json`**

```json
{
  "name": "whatsapp-football-bot",
  "version": "1.0.0",
  "type": "module",
  "engines": { "node": ">=18" },
  "scripts": {
    "test": "node --test",
    "start": "node src/index.js"
  },
  "dependencies": {
    "luxon": "^3.4.4",
    "node-cron": "^3.0.3",
    "qrcode-terminal": "^0.12.0",
    "whatsapp-web.js": "^1.23.0"
  }
}
```

- [ ] **Step 2: Install dependencies**

Run: `cd ~/whatsapp-football-bot && npm install`
Expected: `node_modules/` created, no error. (whatsapp-web.js pulls in puppeteer — this download is large and may take a minute.)

- [ ] **Step 3: Write the failing test**

Create `test/config.test.js`:

```javascript
import { test } from 'node:test';
import assert from 'node:assert/strict';
import config from '../src/config.js';

test('config lists all 9 competitions with numeric ids', () => {
  assert.equal(config.LEAGUES.length, 9);
  for (const l of config.LEAGUES) {
    assert.equal(typeof l.id, 'number');
    assert.equal(typeof l.name, 'string');
  }
});

test('config uses IST and sensible defaults', () => {
  assert.equal(config.TIMEZONE, 'Asia/Kolkata');
  assert.equal(config.DIGEST_HOUR, 8);
  assert.equal(config.REMINDER_LEAD_MINUTES, 30);
});

test('apiKey() reads from environment', () => {
  process.env.API_FOOTBALL_KEY = 'test-key-123';
  assert.equal(config.apiKey(), 'test-key-123');
});
```

- [ ] **Step 4: Run test to verify it fails**

Run: `node --test test/config.test.js`
Expected: FAIL — cannot find module `../src/config.js`.

- [ ] **Step 5: Write `src/config.js`**

```javascript
// API-Football (api-sports.io) league ids.
const LEAGUES = [
  { id: 1, name: 'FIFA World Cup' },
  { id: 2, name: 'UEFA Champions League' },
  { id: 39, name: 'Premier League' },
  { id: 4, name: 'Euro Championship' },
  { id: 140, name: 'La Liga' },
  { id: 135, name: 'Serie A' },
  { id: 78, name: 'Bundesliga' },
  { id: 9, name: 'Copa America' },
  { id: 61, name: 'Ligue 1' },
];

const config = {
  LEAGUES,
  TIMEZONE: 'Asia/Kolkata',
  DIGEST_HOUR: 8,
  DIGEST_MINUTE: 0,
  REMINDER_LEAD_MINUTES: 30,
  SCORE_CHECK_DELAY_MINUTES: 120,
  SCORE_CHECK_RETRY_MINUTES: 20,
  MAX_SCORE_RETRIES: 3,
  API_BASE: 'https://v3.football.api-sports.io',
  apiKey: () => process.env.API_FOOTBALL_KEY,
};

export default config;
```

- [ ] **Step 6: Run test to verify it passes**

Run: `node --test test/config.test.js`
Expected: PASS (3 tests).

- [ ] **Step 7: Commit**

```bash
git add package.json package-lock.json src/config.js test/config.test.js
git commit -m "feat: project scaffold and config module"
```

---

### Task 2: Message formatters (pure)

**Files:**
- Create: `src/formatters.js`
- Test: `test/formatters.test.js`

**Interfaces:**
- Consumes: `Fixture`, `Score` shapes (see File Structure). `luxon` DateTime for `kickoff`.
- Produces:
  - `formatDigest(fixtures: Fixture[], dateLabel: string): string`
  - `formatReminder(fixture: Fixture): string`
  - `formatFinalScore(fixture: Fixture, score: Score): string`

- [ ] **Step 1: Write the failing test**

Create `test/formatters.test.js`:

```javascript
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DateTime } from 'luxon';
import { formatDigest, formatReminder, formatFinalScore } from '../src/formatters.js';

const fixture = {
  id: 101,
  leagueName: 'Premier League',
  home: 'Arsenal',
  away: 'Chelsea',
  kickoff: DateTime.fromISO('2026-07-20T19:30:00', { zone: 'Asia/Kolkata' }),
};

test('formatDigest lists each fixture with league, teams, and IST time', () => {
  const out = formatDigest([fixture], 'Mon, 20 Jul 2026');
  assert.match(out, /Mon, 20 Jul 2026/);
  assert.match(out, /Premier League/);
  assert.match(out, /Arsenal vs Chelsea/);
  assert.match(out, /7:30 PM/);
});

test('formatDigest handles an empty day', () => {
  const out = formatDigest([], 'Tue, 21 Jul 2026');
  assert.match(out, /No matches/i);
});

test('formatReminder shows 30-min warning with kickoff time', () => {
  const out = formatReminder(fixture);
  assert.match(out, /Arsenal vs Chelsea/);
  assert.match(out, /7:30 PM/);
});

test('formatFinalScore shows the final result', () => {
  const score = { finished: true, home: 'Arsenal', away: 'Chelsea', homeGoals: 2, awayGoals: 1 };
  const out = formatFinalScore(fixture, score);
  assert.match(out, /Arsenal 2 - 1 Chelsea/);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test test/formatters.test.js`
Expected: FAIL — cannot find module `../src/formatters.js`.

- [ ] **Step 3: Write `src/formatters.js`**

```javascript
function timeIST(kickoff) {
  return kickoff.toFormat('h:mm a');
}

export function formatDigest(fixtures, dateLabel) {
  if (fixtures.length === 0) {
    return `⚽ ${dateLabel}\n\nNo matches today in your leagues.`;
  }
  const lines = fixtures
    .slice()
    .sort((a, b) => a.kickoff.toMillis() - b.kickoff.toMillis())
    .map((f) => `• ${timeIST(f.kickoff)} — ${f.home} vs ${f.away} (${f.leagueName})`);
  return `⚽ Today's matches — ${dateLabel} (IST)\n\n${lines.join('\n')}`;
}

export function formatReminder(f) {
  return `⏰ Kicking off in 30 min!\n${f.home} vs ${f.away}\n${f.leagueName} — ${timeIST(f.kickoff)} IST`;
}

export function formatFinalScore(f, score) {
  return `🏁 Full time\n${score.home} ${score.homeGoals} - ${score.awayGoals} ${score.away}\n${f.leagueName}`;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test test/formatters.test.js`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add src/formatters.js test/formatters.test.js
git commit -m "feat: pure message formatters"
```

---

### Task 3: Football data client

**Files:**
- Create: `src/football.js`
- Test: `test/football.test.js`

**Interfaces:**
- Consumes: `config` (LEAGUES, TIMEZONE, API_BASE). Injected `fetchFn` (fetch-compatible), injected `now` (`() => DateTime`), `apiKey` (string).
- Produces: `createFootballClient({ apiKey, fetchFn, now }): { getTodaysFixtures(): Promise<Fixture[]>, getFinalScore(id: number): Promise<Score> }`.

**Notes on API-Football:**
- Fixtures for a date: `GET {API_BASE}/fixtures?date=YYYY-MM-DD&timezone=Asia/Kolkata`, header `x-apisports-key: <key>`. Returns `{ response: [ { fixture: { id, date, status:{short} }, league:{ id, name }, teams:{ home:{name}, away:{name} }, goals:{ home, away } } ] }`.
- We request the whole day, then keep only fixtures whose `league.id` is in our configured list.
- Single fixture: `GET {API_BASE}/fixtures?id=<id>`. Finished when `status.short` is one of `FT`, `AET`, `PEN`.

- [ ] **Step 1: Write the failing test**

Create `test/football.test.js`:

```javascript
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DateTime } from 'luxon';
import { createFootballClient } from '../src/football.js';

function fakeFetch(payload) {
  return async () => ({ json: async () => payload });
}

const fixedNow = () => DateTime.fromISO('2026-07-20T09:00:00', { zone: 'Asia/Kolkata' });

test('getTodaysFixtures maps API rows and keeps only configured leagues', async () => {
  const payload = {
    response: [
      {
        fixture: { id: 101, date: '2026-07-20T19:30:00+05:30', status: { short: 'NS' } },
        league: { id: 39, name: 'Premier League' },
        teams: { home: { name: 'Arsenal' }, away: { name: 'Chelsea' } },
        goals: { home: null, away: null },
      },
      {
        fixture: { id: 999, date: '2026-07-20T20:00:00+05:30', status: { short: 'NS' } },
        league: { id: 88, name: 'Some Random League' }, // not configured -> dropped
        teams: { home: { name: 'X' }, away: { name: 'Y' } },
        goals: { home: null, away: null },
      },
    ],
  };
  const client = createFootballClient({ apiKey: 'k', fetchFn: fakeFetch(payload), now: fixedNow });
  const fixtures = await client.getTodaysFixtures();

  assert.equal(fixtures.length, 1);
  assert.equal(fixtures[0].id, 101);
  assert.equal(fixtures[0].leagueName, 'Premier League');
  assert.equal(fixtures[0].home, 'Arsenal');
  assert.equal(fixtures[0].kickoff.zoneName, 'Asia/Kolkata');
  assert.equal(fixtures[0].kickoff.toFormat('h:mm a'), '7:30 PM');
});

test('getFinalScore reports finished matches', async () => {
  const payload = {
    response: [
      {
        fixture: { id: 101, date: '2026-07-20T19:30:00+05:30', status: { short: 'FT' } },
        league: { id: 39, name: 'Premier League' },
        teams: { home: { name: 'Arsenal' }, away: { name: 'Chelsea' } },
        goals: { home: 2, away: 1 },
      },
    ],
  };
  const client = createFootballClient({ apiKey: 'k', fetchFn: fakeFetch(payload), now: fixedNow });
  const score = await client.getFinalScore(101);
  assert.equal(score.finished, true);
  assert.equal(score.homeGoals, 2);
  assert.equal(score.awayGoals, 1);
  assert.equal(score.home, 'Arsenal');
});

test('getFinalScore reports not-finished matches', async () => {
  const payload = {
    response: [
      {
        fixture: { id: 101, date: '2026-07-20T19:30:00+05:30', status: { short: '2H' } },
        league: { id: 39, name: 'Premier League' },
        teams: { home: { name: 'Arsenal' }, away: { name: 'Chelsea' } },
        goals: { home: 1, away: 1 },
      },
    ],
  };
  const client = createFootballClient({ apiKey: 'k', fetchFn: fakeFetch(payload), now: fixedNow });
  const score = await client.getFinalScore(101);
  assert.equal(score.finished, false);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test test/football.test.js`
Expected: FAIL — cannot find module `../src/football.js`.

- [ ] **Step 3: Write `src/football.js`**

```javascript
import { DateTime } from 'luxon';
import config from './config.js';

const FINISHED = new Set(['FT', 'AET', 'PEN']);
const LEAGUE_IDS = new Set(config.LEAGUES.map((l) => l.id));

export function createFootballClient({ apiKey, fetchFn, now }) {
  async function apiGet(query) {
    const url = `${config.API_BASE}/fixtures?${query}`;
    const res = await fetchFn(url, { headers: { 'x-apisports-key': apiKey } });
    const body = await res.json();
    return body.response || [];
  }

  function toFixture(row) {
    return {
      id: row.fixture.id,
      leagueName: row.league.name,
      home: row.teams.home.name,
      away: row.teams.away.name,
      kickoff: DateTime.fromISO(row.fixture.date).setZone(config.TIMEZONE),
    };
  }

  async function getTodaysFixtures() {
    const date = now().setZone(config.TIMEZONE).toFormat('yyyy-MM-dd');
    const rows = await apiGet(`date=${date}&timezone=${config.TIMEZONE}`);
    return rows.filter((r) => LEAGUE_IDS.has(r.league.id)).map(toFixture);
  }

  async function getFinalScore(id) {
    const rows = await apiGet(`id=${id}`);
    const row = rows[0];
    if (!row) return { finished: false, home: '', away: '', homeGoals: null, awayGoals: null };
    return {
      finished: FINISHED.has(row.fixture.status.short),
      home: row.teams.home.name,
      away: row.teams.away.name,
      homeGoals: row.goals.home,
      awayGoals: row.goals.away,
    };
  }

  return { getTodaysFixtures, getFinalScore };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test test/football.test.js`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add src/football.js test/football.test.js
git commit -m "feat: API-Football client with IST conversion"
```

---

### Task 4: Scheduler (the brain)

**Files:**
- Create: `src/scheduler.js`
- Test: `test/scheduler.test.js`

**Interfaces:**
- Consumes: `config` (timings), `formatters` (`formatDigest`/`formatReminder`/`formatFinalScore`), and injected deps `{ football, whatsapp, now, scheduleAt }` where:
  - `football`: `{ getTodaysFixtures, getFinalScore }` (from Task 3)
  - `whatsapp`: `{ sendMessage(text): Promise<void> }` (from Task 5)
  - `now`: `() => DateTime`
  - `scheduleAt`: `(date: DateTime, fn: () => void) => void`
- Produces: `createScheduler(deps): { runDailyCycle(): Promise<void> }`.

**Behavior:** `runDailyCycle` fetches today's fixtures, sends the digest, then for each fixture schedules a reminder at `kickoff − REMINDER_LEAD_MINUTES` (only if still in the future) and a score check at `kickoff + SCORE_CHECK_DELAY_MINUTES`. A score check that finds the match unfinished reschedules itself `SCORE_CHECK_RETRY_MINUTES` later, up to `MAX_SCORE_RETRIES` attempts.

- [ ] **Step 1: Write the failing test**

Create `test/scheduler.test.js`:

```javascript
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DateTime } from 'luxon';
import { createScheduler } from '../src/scheduler.js';

function harness({ fixtures, score }) {
  const messages = [];
  const jobs = []; // { at: DateTime, fn }
  const now = () => DateTime.fromISO('2026-07-20T09:00:00', { zone: 'Asia/Kolkata' });
  const deps = {
    football: {
      getTodaysFixtures: async () => fixtures,
      getFinalScore: async () => score,
    },
    whatsapp: { sendMessage: async (t) => { messages.push(t); } },
    now,
    scheduleAt: (at, fn) => jobs.push({ at, fn }),
  };
  return { deps, messages, jobs };
}

const fixture = {
  id: 101,
  leagueName: 'Premier League',
  home: 'Arsenal',
  away: 'Chelsea',
  kickoff: DateTime.fromISO('2026-07-20T19:30:00', { zone: 'Asia/Kolkata' }),
};

test('runDailyCycle sends the digest immediately', async () => {
  const { deps, messages } = harness({ fixtures: [fixture] });
  await createScheduler(deps).runDailyCycle();
  assert.equal(messages.length, 1);
  assert.match(messages[0], /Today's matches/);
});

test('runDailyCycle schedules a reminder and a score check per fixture', async () => {
  const { deps, jobs } = harness({ fixtures: [fixture] });
  await createScheduler(deps).runDailyCycle();
  assert.equal(jobs.length, 2);
  // reminder at 19:00, score check at 21:30
  const times = jobs.map((j) => j.at.toFormat('HH:mm')).sort();
  assert.deepEqual(times, ['19:00', '21:30']);
});

test('reminder job sends a reminder message when fired', async () => {
  const { deps, jobs, messages } = harness({ fixtures: [fixture] });
  await createScheduler(deps).runDailyCycle();
  const reminder = jobs.find((j) => j.at.toFormat('HH:mm') === '19:00');
  await reminder.fn();
  assert.ok(messages.some((m) => /Kicking off in 30 min/.test(m)));
});

test('score job sends final score when the match is finished', async () => {
  const score = { finished: true, home: 'Arsenal', away: 'Chelsea', homeGoals: 2, awayGoals: 1 };
  const { deps, jobs, messages } = harness({ fixtures: [fixture], score });
  await createScheduler(deps).runDailyCycle();
  const scoreJob = jobs.find((j) => j.at.toFormat('HH:mm') === '21:30');
  await scoreJob.fn();
  assert.ok(messages.some((m) => /Arsenal 2 - 1 Chelsea/.test(m)));
});

test('score job retries when match not finished, up to the cap', async () => {
  const score = { finished: false, home: 'Arsenal', away: 'Chelsea', homeGoals: 1, awayGoals: 1 };
  const { deps, jobs, messages } = harness({ fixtures: [fixture], score });
  await createScheduler(deps).runDailyCycle();
  // Fire the initial score check (attempt 1); it should schedule a retry.
  const scoreJob = jobs.find((j) => j.at.toFormat('HH:mm') === '21:30');
  const before = jobs.length;
  await scoreJob.fn();
  assert.equal(jobs.length, before + 1); // one retry queued
  assert.ok(!messages.some((m) => /Full time/.test(m))); // no score sent yet
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test test/scheduler.test.js`
Expected: FAIL — cannot find module `../src/scheduler.js`.

- [ ] **Step 3: Write `src/scheduler.js`**

```javascript
import config from './config.js';
import { formatDigest, formatReminder, formatFinalScore } from './formatters.js';

export function createScheduler({ football, whatsapp, now, scheduleAt }) {
  function scheduleScoreCheck(fixture, at, attempt) {
    scheduleAt(at, async () => {
      try {
        const score = await football.getFinalScore(fixture.id);
        if (score.finished) {
          await whatsapp.sendMessage(formatFinalScore(fixture, score));
        } else if (attempt < config.MAX_SCORE_RETRIES) {
          const retryAt = now().plus({ minutes: config.SCORE_CHECK_RETRY_MINUTES });
          scheduleScoreCheck(fixture, retryAt, attempt + 1);
        }
      } catch (err) {
        console.error(`Score check failed for fixture ${fixture.id}:`, err.message);
      }
    });
  }

  async function runDailyCycle() {
    const fixtures = await football.getTodaysFixtures();
    const dateLabel = now().setZone(config.TIMEZONE).toFormat('ccc, dd LLL yyyy');
    await whatsapp.sendMessage(formatDigest(fixtures, dateLabel));

    for (const fixture of fixtures) {
      const remindAt = fixture.kickoff.minus({ minutes: config.REMINDER_LEAD_MINUTES });
      if (remindAt > now()) {
        scheduleAt(remindAt, async () => {
          try {
            await whatsapp.sendMessage(formatReminder(fixture));
          } catch (err) {
            console.error(`Reminder failed for fixture ${fixture.id}:`, err.message);
          }
        });
      }
      const scoreAt = fixture.kickoff.plus({ minutes: config.SCORE_CHECK_DELAY_MINUTES });
      scheduleScoreCheck(fixture, scoreAt, 1);
    }
  }

  return { runDailyCycle };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test test/scheduler.test.js`
Expected: PASS (5 tests).

- [ ] **Step 5: Run the full suite**

Run: `npm test`
Expected: PASS — all tests across config/formatters/football/scheduler green.

- [ ] **Step 6: Commit**

```bash
git add src/scheduler.js test/scheduler.test.js
git commit -m "feat: scheduler with reminders, score checks, and retries"
```

---

### Task 5: WhatsApp wrapper + app entrypoint

**Files:**
- Create: `src/whatsapp.js`
- Create: `src/index.js`

**Interfaces:**
- Consumes: `whatsapp-web.js`, `qrcode-terminal`, `node-cron`, `luxon`, `config`, `createFootballClient`, `createScheduler`.
- Produces:
  - `createWhatsApp(): { start(): Promise<void>, sendMessage(text: string): Promise<void> }` — `start` resolves once the client is authenticated and ready; `sendMessage` sends to the user's own chat ("Message Yourself").
  - `src/index.js` — runnable entrypoint (no exports).

**Note:** This task is verified manually (it drives a real WhatsApp session and real network), so it has no unit test. Keep the wrapper thin — all testable logic already lives in Tasks 2–4.

- [ ] **Step 1: Write `src/whatsapp.js`**

```javascript
import pkg from 'whatsapp-web.js';
import qrcode from 'qrcode-terminal';

const { Client, LocalAuth } = pkg;

export function createWhatsApp() {
  const client = new Client({
    authStrategy: new LocalAuth(), // session persisted to ./.wwebjs_auth
    puppeteer: {
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox'], // required on EC2
    },
  });

  let selfId = null;

  client.on('qr', (qr) => {
    console.log('Scan this QR code with WhatsApp (Linked Devices):');
    qrcode.generate(qr, { small: true });
  });

  client.on('disconnected', (reason) => {
    console.error('WhatsApp disconnected:', reason, '— restart the process to re-link.');
  });

  function start() {
    return new Promise((resolve, reject) => {
      client.on('ready', () => {
        selfId = client.info.wid._serialized; // own number -> "Message Yourself" chat
        console.log('WhatsApp client ready.');
        resolve();
      });
      client.on('auth_failure', (msg) => reject(new Error(`Auth failure: ${msg}`)));
      client.initialize();
    });
  }

  async function sendMessage(text) {
    if (!selfId) throw new Error('WhatsApp client not ready');
    await client.sendMessage(selfId, text);
  }

  return { start, sendMessage };
}
```

- [ ] **Step 2: Write `src/index.js`**

```javascript
import cron from 'node-cron';
import { DateTime } from 'luxon';
import config from './config.js';
import { createFootballClient } from './football.js';
import { createScheduler } from './scheduler.js';
import { createWhatsApp } from './whatsapp.js';

function scheduleAt(date, fn) {
  const ms = date.toMillis() - DateTime.now().toMillis();
  if (ms <= 0) return; // in the past, skip
  setTimeout(fn, ms);
}

async function main() {
  const apiKey = config.apiKey();
  if (!apiKey) {
    console.error('Missing API_FOOTBALL_KEY environment variable.');
    process.exit(1);
  }

  const whatsapp = createWhatsApp();
  await whatsapp.start();

  const football = createFootballClient({
    apiKey,
    fetchFn: fetch,
    now: () => DateTime.now(),
  });
  const scheduler = createScheduler({
    football,
    whatsapp,
    now: () => DateTime.now(),
    scheduleAt,
  });

  // Run today's cycle now (covers a mid-day restart), then every morning at 8 IST.
  try {
    await scheduler.runDailyCycle();
  } catch (err) {
    console.error('Initial daily cycle failed:', err.message);
  }

  cron.schedule(
    `${config.DIGEST_MINUTE} ${config.DIGEST_HOUR} * * *`,
    async () => {
      try {
        await scheduler.runDailyCycle();
      } catch (err) {
        console.error('Daily cycle failed:', err.message);
      }
    },
    { timezone: config.TIMEZONE },
  );

  console.log(`Bot running. Daily digest at ${config.DIGEST_HOUR}:00 ${config.TIMEZONE}.`);
}

main().catch((err) => {
  console.error('Fatal:', err);
  process.exit(1);
});
```

- [ ] **Step 3: Manual smoke test (local)**

Run: `API_FOOTBALL_KEY=<your-key> npm start`
Expected: a QR code prints. Scan it in WhatsApp → **Settings → Linked Devices → Link a Device**. After linking, console prints `WhatsApp client ready.` and you receive today's digest message in your own chat. (If today has no matches in your leagues, you get the "No matches today" digest — that still confirms the whole pipeline works.)

- [ ] **Step 4: Commit**

```bash
git add src/whatsapp.js src/index.js
git commit -m "feat: whatsapp wrapper and app entrypoint"
```

---

### Task 6: Deployment docs (EC2 + pm2)

**Files:**
- Create: `README.md`

**Interfaces:**
- Consumes: nothing (documentation).
- Produces: `README.md` with setup, run, and EC2/pm2 deployment steps.

- [ ] **Step 1: Write `README.md`**

````markdown
# WhatsApp Football Reminder Bot

Sends WhatsApp messages (daily digest, 30-min pre-match reminders, final scores)
for 9 football competitions, all in IST, to your own "Message Yourself" chat.

## Prerequisites

- Node.js 18+
- A free API-Football key from https://www.api-sports.io/ (dashboard → your key)
- A phone with WhatsApp (to link the session once)

## Setup

```bash
npm install
export API_FOOTBALL_KEY=your_key_here
npm start
```

On first run a QR code prints in the terminal. Open WhatsApp →
**Settings → Linked Devices → Link a Device** and scan it. The session is saved
under `.wwebjs_auth/`, so you only scan once.

## Run the tests

```bash
npm test
```

## Deploy on EC2 (Amazon Linux / Ubuntu)

1. **Launch** a `t2.micro`/`t3.micro` instance.
2. **Add swap** (headless Chrome needs the headroom on 1 GB RAM):
   ```bash
   sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile
   sudo mkswap /swapfile && sudo swapon /swapfile
   echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
   ```
3. **Install Node 18+ and Chrome dependencies** the puppeteer build needs:
   ```bash
   # Ubuntu
   sudo apt-get update
   sudo apt-get install -y nodejs npm \
     libnss3 libatk1.0-0 libatk-bridge2.0-0 libcups2 libdrm2 libxkbcommon0 \
     libxcomposite1 libxdamage1 libxrandr2 libgbm1 libpango-1.0-0 libasound2
   ```
4. **Clone and install**:
   ```bash
   git clone <your-repo-url> && cd whatsapp-football-bot
   npm install
   ```
5. **Set the key** and run once to link WhatsApp (scan the QR shown in your SSH terminal):
   ```bash
   export API_FOOTBALL_KEY=your_key_here
   npm start
   ```
   Once you see `WhatsApp client ready.`, stop with `Ctrl+C`.
6. **Run under pm2** so it survives reboots:
   ```bash
   sudo npm install -g pm2
   API_FOOTBALL_KEY=your_key_here pm2 start src/index.js --name football-bot
   pm2 save
   pm2 startup   # run the command it prints
   ```

## Logs & re-linking

```bash
pm2 logs football-bot
```

If you see a `disconnected` message, WhatsApp dropped the link. Restart and
re-scan: `pm2 restart football-bot` then `pm2 logs football-bot` to see the QR.

## Configuration

Edit `src/config.js` to change leagues, digest time, or reminder lead time.
````

- [ ] **Step 2: Commit**

```bash
git add README.md
git commit -m "docs: setup and EC2/pm2 deployment guide"
```

---

## Self-Review

**Spec coverage:**
- Daily digest 8 AM IST → Task 4 (`runDailyCycle` + `formatDigest`), cron in Task 5, time in `config` (Task 1). ✓
- Pre-match reminder 30 min before → Task 4 (reminder scheduling) + Task 2 (`formatReminder`). ✓
- Final score after match → Task 4 (score check + retries) + Task 2 (`formatFinalScore`) + Task 3 (`getFinalScore`). ✓
- All 9 leagues incl. seasonal → Task 1 `LEAGUES`; seasonal ones simply return no fixtures (filter in Task 3). ✓
- IST everywhere → `luxon` + `Asia/Kolkata` in config/football/scheduler. ✓
- whatsapp-web.js to self-chat → Task 5 `createWhatsApp` (`selfId`). ✓
- API-Football free tier → Task 3, ~1 digest + 1 score/match/day. ✓
- Error handling (API down, session drop, score-not-final retries) → try/catch in scheduler (Task 4) + `disconnected` handler (Task 5) + retry cap (Task 4). ✓
- EC2 + pm2 + swap + QR-once → Task 6 README. ✓
- Secrets via env, session git-ignored → Task 5 (`config.apiKey`), `.gitignore` (already present). ✓

**Placeholder scan:** No TBD/TODO; every code and test step shows complete content. ✓

**Type consistency:** `Fixture`/`Score` shapes are identical across Tasks 2–4; `createFootballClient`, `createScheduler`, `createWhatsApp` signatures match how `index.js` calls them; `sendMessage`, `getTodaysFixtures`, `getFinalScore`, `runDailyCycle`, `scheduleAt` names are consistent throughout. ✓
