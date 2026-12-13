'use strict';
const BASE = 'https://api.deadlock-api.com';
const OFFSET = 76561197960265728n;

async function parseAccountId(input) {
  const s = String(input || '').trim();
  let m = s.match(/profiles\/(\d+)/) || s.match(/^(\d+)$/);
  if (!m) {
    const v = s.match(/steamcommunity\.com\/id\/([^\/?#\s]+)/) || s.match(/^([A-Za-z0-9_\-]+)$/);
    if (!v) throw new Error('Нужен ID, ссылка на профиль или ник из ссылки steamcommunity.com/id/…');
    const r = await fetch(`https://steamcommunity.com/id/${encodeURIComponent(v[1])}/?xml=1`);
    const x = await r.text();
    const id = x.match(/<steamID64>(\d+)<\/steamID64>/);
    if (!id) throw new Error('Профиль с таким ником не найден (проверь ссылку или укажи числовой ID)');
    m = [null, id[1]];
  }
  const n = BigInt(m[1]);
  return Number(n >= OFFSET ? n - OFFSET : n);
}
async function get(path) {
  const r = await fetch(BASE + path, { headers: { accept: 'application/json' } });
  if (!r.ok) { const e = new Error(`API ${r.status} ${path}`); e.status = r.status; throw e; }
  return r.json();
}
const history = id => get(`/v1/players/${id}/match-history`);
const metadata = mid => get(`/v1/matches/${mid}/metadata`);
const heroes = () => get('/v1/assets/heroes?language=russian');
const rank = id => get(`/v1/players/${id}/rank`);
const steam = ids => get(`/v1/players/steam?account_ids=${[].concat(ids).join(',')}`);
const ranks = () => get('/v1/assets/ranks?language=russian');
const items = () => get('/v1/assets/items?language=russian');
module.exports = { parseAccountId, history, metadata, heroes, items, rank, steam, ranks };
