import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DateTime } from 'luxon';
import { formatDigest, formatReminder, formatFinalScore, formatRound } from '../src/formatters.js';

const fixture = {
  id: 101,
  leagueName: 'Premier League',
  round: 'Regular Season - 5',
  home: 'Arsenal',
  away: 'Chelsea',
  kickoff: DateTime.fromISO('2026-07-20T19:30:00', { zone: 'Asia/Kolkata' }),
};

const finalFixture = {
  id: 202,
  leagueName: 'World Cup',
  round: 'Final',
  home: 'Spain',
  away: 'Argentina',
  kickoff: DateTime.fromISO('2026-07-20T00:30:00', { zone: 'Asia/Kolkata' }),
};

test('formatRound turns "Regular Season - N" into "Matchday N"', () => {
  assert.equal(formatRound('Regular Season - 5'), 'Matchday 5');
});

test('formatRound singularizes knockout rounds and passes Final through', () => {
  assert.equal(formatRound('Semi-finals'), 'Semi-final');
  assert.equal(formatRound('Quarter-finals'), 'Quarter-final');
  assert.equal(formatRound('Final'), 'Final');
});

test('formatRound is safe when the round is missing', () => {
  assert.equal(formatRound(undefined), '');
});

test('formatDigest lists each fixture with league, teams, and IST time', () => {
  const out = formatDigest([fixture], 'Mon, 20 Jul 2026');
  assert.match(out, /Mon, 20 Jul 2026/);
  assert.match(out, /Premier League/);
  assert.match(out, /Arsenal vs Chelsea/);
  assert.match(out, /7:30 PM/);
});

test('formatDigest shows the match stage in the competition header', () => {
  const out = formatDigest([finalFixture], 'Mon, 20 Jul 2026');
  assert.match(out, /World Cup — Final/);
});

test('formatDigest groups matches under one header per competition + stage', () => {
  const second = { ...fixture, id: 102, home: 'Spurs', away: 'Everton' };
  const out = formatDigest([fixture, second], 'Mon, 20 Jul 2026');
  // Only one "Premier League — Matchday 5" header for both matches.
  const headers = out.match(/Premier League — Matchday 5/g) || [];
  assert.equal(headers.length, 1);
  assert.match(out, /Arsenal vs Chelsea/);
  assert.match(out, /Spurs vs Everton/);
});

test('formatDigest handles an empty day', () => {
  const out = formatDigest([], 'Tue, 21 Jul 2026');
  assert.match(out, /No matches/i);
});

test('formatReminder shows 30-min warning with stage and kickoff time', () => {
  const out = formatReminder(finalFixture);
  assert.match(out, /Spain vs Argentina/);
  assert.match(out, /12:30 AM/);
  assert.match(out, /30 min/i);
  assert.match(out, /World Cup — Final/);
});

test('formatFinalScore shows the final result with competition and stage', () => {
  const score = { finished: true, home: 'Spain', away: 'Argentina', homeGoals: 2, awayGoals: 1 };
  const out = formatFinalScore(finalFixture, score);
  assert.match(out, /Spain 2 - 1 Argentina/);
  assert.match(out, /Full time/i);
  assert.match(out, /World Cup, Final/);
});

test('formatters stay readable when a fixture has no round', () => {
  const noRound = { ...fixture, round: undefined };
  const digest = formatDigest([noRound], 'Mon, 20 Jul 2026');
  assert.match(digest, /Premier League/);
  assert.doesNotMatch(digest, /—\s*$/m); // no dangling "— " with an empty stage
  const reminder = formatReminder(noRound);
  assert.match(reminder, /Premier League/);
});
