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
