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
