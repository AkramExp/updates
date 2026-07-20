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

  const digestTime = `${config.DIGEST_HOUR}:${String(config.DIGEST_MINUTE).padStart(2, '0')}`;
  console.log(`Bot running. Daily digest at ${digestTime} ${config.TIMEZONE}.`);
}

main().catch((err) => {
  console.error('Fatal:', err);
  process.exit(1);
});
