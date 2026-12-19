// Reads the picks channels with the S0UR Picks bot and writes picks.json.
// Env: DISCORD_BOT_TOKEN, MONEYLINE_CHANNEL_IDS, PROPS_CHANNEL_IDS (comma-separated).
import { writeFileSync } from 'node:fs';
import { parseMoneyline, parseProps, parseRecord } from './parse.mjs';
import { addForm } from './form.mjs';
import { sitesFor } from './sites.mjs';

const token = process.env.DISCORD_BOT_TOKEN;
if (!token) { console.error('DISCORD_BOT_TOKEN missing'); process.exit(1); }
const ids = (v) => (process.env[v] || '').split(',').map((s) => s.trim()).filter(Boolean);
const LOOKBACK_H = 36;

async function messages(channelId) {
  const res = await fetch(`https://discord.com/api/v10/channels/${channelId}/messages?limit=50`, {
    headers: { Authorization: `Bot ${token}`, 'User-Agent': 'S0URPicks (github.com/S0UR-dev, 1.0)' },
  });
  if (!res.ok) throw new Error(`channel ${channelId}: ${res.status} ${await res.text()}`);
  return res.json();
}
const textOf = (m) => [m.content, ...(m.embeds || []).flatMap((e) => [e.title, e.description, ...(e.fields || []).flatMap((f) => [f.name, f.value])])].filter(Boolean).join('\n');
const cutoff = Date.now() - LOOKBACK_H * 3600_000;

const moneyline = []; const props = []; let record = null;
for (const id of ids('MONEYLINE_CHANNEL_IDS')) {
  for (const m of await messages(id)) {
    if (Date.parse(m.timestamp) < cutoff) continue;
    const t = textOf(m);
    for (const p of parseMoneyline(t)) moneyline.push({ ...p, postedAt: m.timestamp });
    record = record || parseRecord(t);
  }
}
for (const id of ids('PROPS_CHANNEL_IDS')) {
  for (const m of await messages(id)) {
    if (Date.parse(m.timestamp) < cutoff) continue;
    for (const p of parseProps(textOf(m))) props.push({ ...p, postedAt: m.timestamp });
  }
}
const key = (p) => JSON.stringify([p.league, p.team || p.player, p.opponent, p.stat, p.side, p.line]);
const dedupe = (arr) => [...new Map(arr.sort((a, b) => a.postedAt.localeCompare(b.postedAt)).map((p) => [key(p), p])).values()];
const out = { updatedAt: new Date().toISOString(), source: 'Krypt Scout picks bot', record, moneyline: dedupe(moneyline), props: dedupe(props) };
for (const p of out.props) p.sites = sitesFor(p);
try { await addForm(out); } catch (e) { console.warn(`form skipped: ${e.message}`); }
writeFileSync('picks.json', JSON.stringify(out, null, 2) + '\n');
console.log(`moneyline ${out.moneyline.length}, props ${out.props.length}`);
