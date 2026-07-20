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
  assert.match(out, /30 min/i);
});

test('formatFinalScore shows the final result', () => {
  const score = { finished: true, home: 'Arsenal', away: 'Chelsea', homeGoals: 2, awayGoals: 1 };
  const out = formatFinalScore(fixture, score);
  assert.match(out, /Arsenal 2 - 1 Chelsea/);
  assert.match(out, /Full time/i);
});
