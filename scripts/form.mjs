// Adds recent form to picks, from ESPN's public (unofficial, keyless) JSON.
//   prop.form      = { games: [{ date, vs, value, hit }], hits, n, avg }   last 5 games of that stat
//   moneyline.form = { team: ['W','L',...], opponent: [...] }                 last 5 results, newest first
// Anything ESPN can't answer (tennis, MMA, an unknown stat, a name it can't
// find) leaves form as null; the app then just hides the Form dropdown.
const WEB = 'https://site.web.api.espn.com/apis/common/v3';
const SITE = 'https://site.api.espn.com/apis/site/v2/sports';
const N = 5;

// Our league code -> ESPN sport/league. SOC has no fixed league: the search tells us.
const LEAGUES = {
  NFL: ['football', 'nfl'], CFB: ['football', 'college-football'],
  NBA: ['basketball', 'nba'], WNBA: ['basketball', 'wnba'], CBB: ['basketball', 'mens-college-basketball'],
  NHL: ['hockey', 'nhl'], MLB: ['baseball', 'mlb'], SOC: ['soccer', null],
};

// Prop stat label -> ESPN game-log stat names. A list is summed; each entry may
// offer alternatives with '|' because ESPN names differ a little between sports.
const STATS = {
  'Points': ['points'], 'Rebounds': ['totalRebounds|rebounds'], 'Assists': ['assists'],
  '3-Pointers': ['threePointFieldGoalsMade'], '3-Pt attempts': ['threePointFieldGoalsAttempted'],
  'FG made': ['fieldGoalsMade'], 'FG attempts': ['fieldGoalsAttempted'],
  'FT made': ['freeThrowsMade'], 'FT attempts': ['freeThrowsAttempted'],
  'Blk+Stl': ['blocks', 'steals'], 'Pts+Reb+Ast': ['points', 'totalRebounds|rebounds', 'assists'],
  'Pts+Reb': ['points', 'totalRebounds|rebounds'], 'Pts+Ast': ['points', 'assists'], 'Reb+Ast': ['totalRebounds|rebounds', 'assists'],
  'Steals': ['steals'], 'Blocks': ['blocks'], 'Turnovers': ['turnovers'],
  'Rec yards': ['receivingYards'], 'Receptions': ['receptions'], 'Targets': ['receivingTargets'],
  'Rush attempts': ['rushingAttempts'], 'Rush yards': ['rushingYards'], 'Pass yards': ['passingYards'],
  'Pass attempts': ['passingAttempts'], 'Completions': ['completions'], 'Sacks': ['sacks'], 'Tackles': ['totalTackles'],
  'Goals': ['goals|totalGoals'], 'Shots': ['shotsTotal|totalShots|shots'], 'Shots on target': ['shotsOnTarget'],
  'Hits': ['hits'], 'Plus/minus': ['plusMinus'], 'Faceoffs won': ['faceoffsWon|faceOffsWon'],
  'Goals against': ['goalsAgainst|goalsConceded'], 'Saves': ['saves'], 'Blocked shots': ['blockedShots'],
};

async function get(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'S0URPicks (github.com/S0UR-dev, 1.0)' }, signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json();
}
const norm = (s) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// ESPN search item -> { id, sport, league }. Items carry sport/league slugs and
// a uid like "s:40~l:46~a:1966"; we only need the slugs and the id.
function hit(item) {
  const id = item.id ?? String(item.uid || '').match(/~[at]:(\d+)/)?.[1];
  return id ? { id: String(id), sport: item.sport, league: item.league, name: item.displayName || item.name || '' } : null;
}

// Picks the search result that best matches the name. For soccer, where we
// don't know the league, cups, friendlies, youth/reserve and women's sides are
// skipped so "Internazionale" lands on Serie A, not the Women's Champions League.
const JUNK_LEAGUE = /wchampions|women|friendly|\.w\.|youth|u\d\d/;
const JUNK_NAME = /\b(ii|iii|b|u\d\d|women|w|reserves?)\b/;
const DOMESTIC = /^[a-z]{3}\.\d$|^usa\.1$/;
function score(want, x) {
  const n = norm(x.name);
  if (n === want) return 100;
  const a = new Set(want.split(' ')); const b = n.split(' ');
  const shared = b.filter((t) => a.has(t)).length;
  if (!shared) return 0;
  return 10 * shared - Math.abs(b.length - a.size) + (DOMESTIC.test(x.league || '') ? 5 : 0);
}

async function search(name, type, code) {
  const [sport, league] = LEAGUES[code] || [];
  if (!sport) return null;
  const data = await get(`${WEB}/search?query=${encodeURIComponent(name)}&type=${type}&limit=10`);
  const items = (data.items || []).map(hit).filter(Boolean);
  const want = norm(name);
  const ok = items.filter((x) => x.sport === sport && (league ? x.league === league : !JUNK_LEAGUE.test(x.league || '') && !JUNK_NAME.test(norm(x.name))));
  const best = ok.map((x) => [score(want, x), x]).filter(([s]) => s > 0).sort((a, b) => b[0] - a[0])[0];
  return best ? best[1] : null;
}

// Flattens one game-log row into { statName: number }; "5-12" columns
// (named "fieldGoalsMade-fieldGoalsAttempted") become two entries.
function row(names, stats) {
  const out = {};
  names.forEach((n, i) => {
    const v = String(stats[i] ?? '');
    if (n.includes('-') && v.includes('-')) {
      const [a, b] = n.split('-'); const [x, y] = v.split('-');
      out[a] = Number(x); out[b] = Number(y);
    } else out[n] = Number(v.replace(/^\+/, ''));
  });
  return out;
}

function statValue(r, parts) {
  let sum = 0;
  for (const p of parts) {
    const k = p.split('|').find((c) => Number.isFinite(r[c]));
    if (k == null) return null;
    sum += r[k];
  }
  return Math.round(sum * 10) / 10;
}

export async function playerForm(p) {
  const parts = STATS[p.stat];
  if (!parts) return null;
  const who = await search(p.player, 'player', p.league);
  if (!who) return null;
  const log = await get(`${WEB}/sports/${who.sport}/${who.league}/athletes/${who.id}/gamelog`);
  const names = log.names || [];
  const meta = log.events || {};
  const games = [];
  for (const st of log.seasonTypes || []) {
    for (const cat of st.categories || []) {
      for (const e of cat.events || []) {
        const m = meta[e.eventId];
        if (!m || !e.stats) continue;
        const value = statValue(row(names, e.stats), parts);
        if (value == null || !Number.isFinite(value)) continue;
        games.push({ date: (m.gameDate || '').slice(0, 10), vs: `${m.atVs === '@' ? '@' : 'vs'} ${m.opponent?.abbreviation || m.opponent?.displayName || ''}`.trim(), value });
      }
    }
  }
  const last = [...new Map(games.map((g) => [g.date + g.vs, g])).values()].sort((a, b) => b.date.localeCompare(a.date)).slice(0, N);
  if (!last.length) return null;
  for (const g of last) g.hit = p.side === 'UNDER' ? g.value < p.line : g.value > p.line;
  const avg = Math.round((last.reduce((s, g) => s + g.value, 0) / last.length) * 10) / 10;
  return { games: last, hits: last.filter((g) => g.hit).length, n: last.length, avg };
}

async function teamResults(name, code) {
  const who = await search(name, 'team', code);
  if (!who) return null;
  // The default schedule can be postseason-only (college bowls), so also ask for
  // the regular season and merge the two.
  const base = `${SITE}/${who.sport}/${who.league}/teams/${who.id}/schedule`;
  const lists = await Promise.all([get(base), get(`${base}?seasontype=2`).catch(() => ({}))]);
  const events = [...new Map(lists.flatMap((l) => l.events || []).map((e) => [e.id, e])).values()];
  const done = events
    .filter((e) => e.competitions?.[0]?.status?.type?.completed)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, N);
  const out = done.map((e) => {
    const cs = e.competitions[0].competitors || [];
    const me = cs.find((c) => String(c.id ?? c.team?.id) === who.id);
    if (!me) return null;
    if (me.winner === true) return 'W';
    const score = (c) => Number(c.score?.value ?? c.score);
    const them = cs.find((c) => c !== me);
    if (them && score(me) === score(them)) return 'D';
    return 'L';
  }).filter(Boolean);
  return out.length ? out : null;
}

export async function teamForm(p) {
  if (!LEAGUES[p.league]) return null;
  const [team, opponent] = await Promise.all([teamResults(p.team, p.league), teamResults(p.opponent, p.league)]);
  return team || opponent ? { team, opponent } : null;
}

// Runs fn over items a few at a time; a failure on one pick only logs.
async function each(items, fn, width = 4) {
  let i = 0; let ok = 0;
  const worker = async () => {
    while (i < items.length) {
      const it = items[i++];
      try { it.form = await fn(it); if (it.form) ok++; } catch (e) { it.form = null; console.warn(`form: ${e.message}`); }
    }
  };
  await Promise.all(Array.from({ length: width }, worker));
  return ok;
}

export async function addForm(out) {
  const props = await each(out.props, playerForm);
  const ml = await each(out.moneyline, teamForm);
  console.log(`form: props ${props}/${out.props.length}, moneyline ${ml}/${out.moneyline.length}`);
}
