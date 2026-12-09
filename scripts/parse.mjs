// Turns S0UR/Krypt picks-bot embeds into structured picks.
// Moneyline lines look like:
//   "NHL **CAROLINA HURRICANES** ML · vs New York Rangers · 77% to win · 1:00 AM"
//   "> Polymarket 77¢ · **Kalshi 76¢** · Polymarket US 77¢"
// Player props look like:
//   "SOC **Nicolas Jackson** OVER 2.5 Shots · Underdog · **HIGH**"
//   "57% to win, needs 49.0% · vs another site's price · Dabble 2.5"
const clean = (s) => s.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/<t:(\d+)(?::\w)?>/g, (_, n) => `@${n}`).replace(/\*\*|__|`/g, '').replace(/^>\s*/, '').trim();
const LEAGUE = /^\s*`?\s*\[?([A-Z]{2,5})\]?`?\s+/;

export function parseMoneyline(text) {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const m = clean(raw).match(/^([A-Z]{2,5})\s+(.+?)\s+ML\s*·\s*vs\s+(.+?)\s*·\s*(\d+(?:\.\d+)?)%\s*to win(?:\s*·\s*(.+))?$/);
    if (!m) continue;
    const when = (m[5] || '').trim();
    const ts = when.match(/^@(\d+)$/);
    const pick = { league: m[1], team: titleCase(m[2]), opponent: m[3].trim(), winPct: Number(m[4]), time: ts ? null : when, gameAt: ts ? new Date(Number(ts[1]) * 1000).toISOString() : null, prices: [] };
    const next = lines[i + 1] || '';
    if (/Polymarket|Kalshi/.test(next)) {
      for (const part of next.replace(/^>\s*/, '').split('·')) {
        const best = /\*\*/.test(part);
        const pm = clean(part).match(/^(.+?)\s+(\d+(?:\.\d+)?)¢$/);
        const link = part.match(/\]\((https?:\/\/[^)\s]+)\)/);
        if (pm) pick.prices.push({ venue: pm[1].trim(), cents: Number(pm[2]), best, url: link ? link[1] : null });
      }
      i++;
    }
    out.push(pick);
  }
  return out;
}

export function parseProps(text) {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const head = clean(lines[i]).match(/^([A-Z]{2,5})\s+(.+?)\s+(OVER|UNDER)\s+([\d.]+)\s+(.+?)\s*·\s*(.+?)\s*·\s*(HIGH|MEDIUM|LOW)$/);
    if (!head) continue;
    const body = clean(lines[i + 1] || '');
    const b = body.match(/(\d+(?:\.\d+)?)%\s*to win,\s*needs\s*(\d+(?:\.\d+)?)%\s*·\s*(.*)$/);
    const rest = b ? b[3].split('·').map((s) => s.trim()) : [];
    const vsTeam = rest.find((s) => /^vs another site's price vs /.test(s));
    out.push({
      league: head[1], player: head[2], side: head[3], line: Number(head[4]), stat: head[5].trim(),
      book: head[6].trim(), confidence: head[7],
      winPct: b ? Number(b[1]) : null, needsPct: b ? Number(b[2]) : null,
      opponent: vsTeam ? vsTeam.replace(/^vs another site's price vs /, '') : null,
      otherLines: rest.filter((s) => /\s[\d.]+$/.test(s) && !/^vs /.test(s)),
    });
    if (b) i++;
  }
  return out;
}

export function parseRecord(text) {
  const m = clean(text).match(/Record:\s*([\d]+)[–-]([\d]+)\s*\((\d+)%\)\s*·\s*([+-][\d.]+u)/);
  return m ? { wins: Number(m[1]), losses: Number(m[2]), pct: Number(m[3]), units: m[4] } : null;
}

function titleCase(s) {
  return s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}
