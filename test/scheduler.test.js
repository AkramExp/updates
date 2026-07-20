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
  assert.equal(messages.length, 1); // only the digest — no score sent yet
});

test('score job stops after the cap of MAX_SCORE_RETRIES total attempts', async () => {
  const score = { finished: false, home: 'Arsenal', away: 'Chelsea', homeGoals: 1, awayGoals: 1 };
  const { deps, jobs, messages } = harness({ fixtures: [fixture], score });
  await createScheduler(deps).runDailyCycle();

  // Fire the initial score check, then keep firing each newly-queued retry
  // until firing one produces no further job (the cap is reached).
  let attempts = 0;
  let job = jobs.find((j) => j.at.toFormat('HH:mm') === '21:30');
  for (let round = 0; round < 10 && job; round++) {
    const before = jobs.length;
    await job.fn();
    attempts += 1;
    job = jobs.length > before ? jobs[jobs.length - 1] : null; // new retry, or stop
  }

  assert.equal(attempts, 3); // initial + 2 retries = MAX_SCORE_RETRIES total
  assert.equal(messages.length, 1); // never finished -> only the digest, no final score
});

test('runDailyCycle on a no-fixtures day still sends a digest and schedules nothing', async () => {
  const { deps, messages, jobs } = harness({ fixtures: [] });
  await createScheduler(deps).runDailyCycle();
  assert.equal(messages.length, 1);
  assert.match(messages[0], /No matches/i);
  assert.equal(jobs.length, 0);
});
