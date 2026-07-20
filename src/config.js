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
