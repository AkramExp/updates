// Clock-face emojis, indexed by hour (0-11). "Half" set is used from :30 onward.
const CLOCK_FULL = ['🕛', '🕐', '🕑', '🕒', '🕓', '🕔', '🕕', '🕖', '🕗', '🕘', '🕙', '🕚'];
const CLOCK_HALF = ['🕧', '🕜', '🕝', '🕞', '🕟', '🕠', '🕡', '🕢', '🕣', '🕤', '🕥', '🕦'];

// Emoji per competition, keyed by the name API-Football returns (with a couple
// of aliases). Unknown competitions fall back to a plain football.
const LEAGUE_EMOJI = {
  'World Cup': '🏆',
  'FIFA World Cup': '🏆',
  'UEFA Champions League': '🇪🇺',
  'Champions League': '🇪🇺',
  'Premier League': '🏴󠁧󠁢󠁥󠁮󠁧󠁿',
  'Euro Championship': '🇪🇺',
  'UEFA European Championship': '🇪🇺',
  'La Liga': '🇪🇸',
  'Serie A': '🇮🇹',
  Bundesliga: '🇩🇪',
  'Copa America': '🌎',
  'Ligue 1': '🇫🇷',
};

function timeIST(kickoff) {
  return kickoff.toFormat('h:mm a');
}

function clockEmoji(kickoff) {
  const h = kickoff.hour % 12;
  return kickoff.minute >= 30 ? CLOCK_HALF[h] : CLOCK_FULL[h];
}

function leagueEmoji(leagueName) {
  return LEAGUE_EMOJI[leagueName] || '⚽';
}

// Turn a raw API-Football round string into something readable.
// "Regular Season - 5" -> "Matchday 5"; plural knockout names -> singular.
export function formatRound(round) {
  if (!round) return '';
  const league = round.match(/regular season\s*-\s*(\d+)/i);
  if (league) return `Matchday ${league[1]}`;
  const group = round.match(/group stage\s*-\s*(\d+)/i);
  if (group) return `Group Stage, Round ${group[1]}`;
  return round
    .replace(/Semi-finals/i, 'Semi-final')
    .replace(/Quarter-finals/i, 'Quarter-final')
    .replace(/8th Finals/i, 'Round of 16');
}

// "<emoji> <League> — <Round>" (round omitted when unknown).
function competitionHeader(leagueName, round) {
  const stage = formatRound(round);
  return `${leagueEmoji(leagueName)} ${leagueName}${stage ? ` — ${stage}` : ''}`;
}

export function formatDigest(fixtures, dateLabel) {
  if (fixtures.length === 0) {
    return `⚽ ${dateLabel}\n\nNo matches today in your leagues.`;
  }

  const sorted = [...fixtures].sort((a, b) => a.kickoff.toMillis() - b.kickoff.toMillis());

  // Group matches by competition + stage, keeping first-seen (time) order.
  const groups = [];
  const indexByKey = new Map();
  for (const f of sorted) {
    const key = `${f.leagueName}||${f.round ?? ''}`;
    if (!indexByKey.has(key)) {
      indexByKey.set(key, groups.length);
      groups.push({ leagueName: f.leagueName, round: f.round, fixtures: [] });
    }
    groups[indexByKey.get(key)].fixtures.push(f);
  }

  const blocks = groups.map((g) => {
    const lines = g.fixtures.map(
      (f) => `  ${clockEmoji(f.kickoff)} ${timeIST(f.kickoff)} · ${f.home} vs ${f.away}`,
    );
    return [competitionHeader(g.leagueName, g.round), ...lines].join('\n');
  });

  return `⚽ Today's matches — ${dateLabel} (IST)\n\n${blocks.join('\n\n')}`;
}

export function formatReminder(f) {
  return `⏰ Kicking off in 30 min!\n${competitionHeader(f.leagueName, f.round)}\n${f.home} vs ${f.away} · ${timeIST(f.kickoff)} IST`;
}

export function formatFinalScore(f, score) {
  const stage = formatRound(f.round);
  const context = stage ? `${f.leagueName}, ${stage}` : f.leagueName;
  return `🏁 Full time — ${context}\n${score.home} ${score.homeGoals} - ${score.awayGoals} ${score.away}`;
}
