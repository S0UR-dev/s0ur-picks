// Pick'em sites shown as logo buttons on each prop card.
// None of these sites publish a public page per player, so each button opens
// the site's own pick'em board, where the player is one search away. Swap a
// url for a referral link any time: the app reads it from picks.json.
export const SITES = {
  PrizePicks: 'https://app.prizepicks.com/',
  Underdog: 'https://underdogfantasy.com/pick-em/higher-lower',
  Sleeper: 'https://sleeper.com/',
  Dabble: 'https://dabble.com/',
  Splash: 'https://splashsports.com/',
};

/** [{ name, line, url, picked }] for the pick's own book plus "other books" lines. */
export function sitesFor(p) {
  const seen = new Map();
  seen.set(p.book, { name: p.book, line: p.line, url: SITES[p.book] ?? null, picked: true });
  for (const o of p.otherLines || []) {
    const m = o.match(/^(.+?)\s+([\d.]+)$/);
    if (!m || seen.has(m[1])) continue;
    seen.set(m[1], { name: m[1], line: Number(m[2]), url: SITES[m[1]] ?? null, picked: false });
  }
  return [...seen.values()];
}
