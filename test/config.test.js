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
  assert.equal(config.DIGEST_MINUTE, 0);
  assert.equal(config.REMINDER_LEAD_MINUTES, 30);
  assert.equal(config.SCORE_CHECK_DELAY_MINUTES, 120);
  assert.equal(config.SCORE_CHECK_RETRY_MINUTES, 20);
  assert.equal(config.MAX_SCORE_RETRIES, 3);
  assert.equal(config.API_BASE, 'https://v3.football.api-sports.io');
});

test('apiKey() reads from environment', () => {
  const prev = process.env.API_FOOTBALL_KEY;
  process.env.API_FOOTBALL_KEY = 'test-key-123';
  assert.equal(config.apiKey(), 'test-key-123');
  if (prev === undefined) delete process.env.API_FOOTBALL_KEY;
  else process.env.API_FOOTBALL_KEY = prev;
});
