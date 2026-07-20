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
        league: { id: 39, name: 'Premier League', round: 'Regular Season - 5' },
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
  assert.equal(fixtures[0].round, 'Regular Season - 5');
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

test('getFinalScore returns a safe empty result when the fixture is absent', async () => {
  const client = createFootballClient({ apiKey: 'k', fetchFn: fakeFetch({ response: [] }), now: fixedNow });
  const score = await client.getFinalScore(999);
  assert.equal(score.finished, false);
  assert.equal(score.home, '');
  assert.equal(score.homeGoals, null);
});
