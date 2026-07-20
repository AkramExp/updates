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
      round: row.league.round, // e.g. "Final", "Semi-finals", "Regular Season - 5"
      home: row.teams.home.name,
      away: row.teams.away.name,
      kickoff: DateTime.fromISO(row.fixture.date, { setZone: true }).setZone(config.TIMEZONE),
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
