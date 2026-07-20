function timeIST(kickoff) {
  return kickoff.toFormat('h:mm a');
}

export function formatDigest(fixtures, dateLabel) {
  if (fixtures.length === 0) {
    return `⚽ ${dateLabel}\n\nNo matches today in your leagues.`;
  }
  const lines = fixtures
    .slice()
    .sort((a, b) => a.kickoff.toMillis() - b.kickoff.toMillis())
    .map((f) => `• ${timeIST(f.kickoff)} — ${f.home} vs ${f.away} (${f.leagueName})`);
  return `⚽ Today's matches — ${dateLabel} (IST)\n\n${lines.join('\n')}`;
}

export function formatReminder(f) {
  return `⏰ Kicking off in 30 min!\n${f.home} vs ${f.away}\n${f.leagueName} — ${timeIST(f.kickoff)} IST`;
}

export function formatFinalScore(f, score) {
  return `🏁 Full time\n${score.home} ${score.homeGoals} - ${score.awayGoals} ${score.away}\n${f.leagueName}`;
}
