'use strict';
// Чистая логика: разбор записей, метрики, вердикт. Без сети и Electron.
const MIN_GAMES = 20, WINDOW = 10;
const THRESH_SPLIT = 5, THRESH_POOLED = 10; // проценты
const METRICS = [
  { key: 'kda', name: 'KDA', better: 1 },
  { key: 'spm', name: 'Души/мин', better: 1 },
  { key: 'dpm', name: 'Урон/мин', better: 1 },
  { key: 'lhpm', name: 'Добивания/мин', better: 1 },
  { key: 'denpm', name: 'Денаи/мин', better: 1 },
  { key: 'bdpm', name: 'Урон по постройкам/мин', better: 1 },
  { key: 'deathpm', name: 'Смерти/мин', better: -1 },
];

function modeOf(h) {
  const g = String(h.game_mode), mm = String(h.match_mode);
  if (g === '4' || /street|brawl/i.test(g)) return 'street';
  if (g === '1' || /normal/i.test(g)) {
    if (mm === '4' || /(^|_)ranked/i.test(mm)) return 'ranked';
    if (mm === '1' || /unranked/i.test(mm)) return 'normal';
  }
  return 'other';
}

// h - запись истории, meta - метаданные матча (может быть null)
function buildMatch(h, meta, accountId) {
  const out = h.player_match_outcome;
  if (out !== 1 && out !== 2) return null; // не засчитан
  const min = Math.max(1, h.match_duration_s) / 60;
  const m = {
    matchId: h.match_id, heroId: h.hero_id, mode: modeOf(h), start: h.start_time,
    win: out === 1, minutes: min, kills: h.player_kills, deaths: h.player_deaths,
    assists: h.player_assists, lastHits: h.last_hits, denies: h.denies, souls: h.net_worth,
    damage: null, items: null,
  };
  if (meta) {
    const mi = meta.match_info || meta;
    const ps = mi.players || [];
    const p = ps.find(x => Number(x.account_id) === Number(accountId));
    if (p) {
      const st = p.stats || [];
      const last = st[st.length - 1];
      const dmg = p.damage != null ? p.damage : (last ? last.player_damage : null);
      const boss = p.boss_damage != null ? p.boss_damage : (last ? last.boss_damage : null);
      if (dmg != null) m.damage = dmg;
      if (boss != null) m.bossDamage = boss;
      m.team = p.team;
      if (ps.length > 1 && ps[0].hero_id != null) {
        const nw = x => x.net_worth != null ? x.net_worth : 0;
        m.players = ps.map(x => ({ hero: x.hero_id, team: x.team, nw: nw(x), me: Number(x.account_id) === Number(accountId) }));
        m.place = 1 + ps.filter(x => nw(x) > nw(p)).length;
      }
      m.items = (p.items || [])
        .filter(i => i.game_time_s > 0)
        .map(i => ({ id: i.item_id, t: i.game_time_s, sold: i.sold_time_s || 0 }))
        .sort((a, b) => a.t - b.t);
    }
  }
  return m;
}

function values(m) {
  return {
    kda: (m.kills + m.assists) / Math.max(1, m.deaths),
    spm: m.souls / m.minutes,
    dpm: m.damage == null ? null : m.damage / m.minutes,
    lhpm: m.lastHits / m.minutes,
    denpm: m.denies / m.minutes,
    bdpm: m.bossDamage == null ? null : m.bossDamage / m.minutes,
    deathpm: m.deaths / m.minutes,
  };
}
const avg = a => { const v = a.filter(x => x != null); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
function avgMetrics(ms) { const vs = ms.map(values); const o = {}; METRICS.forEach(k => o[k.key] = avg(vs.map(v => v[k.key]))); return o; }
// отклонение в %: отрицательное = хуже (с учётом направления показателя)
function dev(cur, base, better) {
  if (cur == null || base == null || base === 0) return null;
  return ((cur - base) / Math.abs(base)) * 100 * better;
}

// matches: матчи одного героя в выбранном режиме, по времени (старые -> новые)
function analyzeHero(matches) {
  const ms = [...matches].sort((a, b) => a.start - b.start);
  const n = ms.length;
  const res = { games: n, enough: n >= MIN_GAMES, wins: ms.filter(m => m.win).length };
  if (!res.enough) return res;
  const recent = ms.slice(-WINDOW), prior = ms.slice(0, -WINDOW);
  const rW = recent.filter(m => m.win), rL = recent.filter(m => !m.win);
  const pW = prior.filter(m => m.win), pL = prior.filter(m => !m.win);
  const a = {
    recent: avgMetrics(recent), prior: avgMetrics(prior),
    rW: rW.length ? avgMetrics(rW) : null, pW: pW.length ? avgMetrics(pW) : null,
    rL: rL.length ? avgMetrics(rL) : null, pL: pL.length ? avgMetrics(pL) : null,
  };
  res.rows = METRICS.map(k => {
    const pooled = dev(a.recent[k.key], a.prior[k.key], k.better);
    const w = a.rW && a.pW ? dev(a.rW[k.key], a.pW[k.key], k.better) : null;
    const l = a.rL && a.pL ? dev(a.rL[k.key], a.pL[k.key], k.better) : null;
    return {
      key: k.key, name: k.name, recent: a.recent[k.key], prior: a.prior[k.key], pooled, win: w, loss: l,
      weak: (pooled != null && pooled <= -THRESH_POOLED) || (w != null && w <= -THRESH_SPLIT) || (l != null && l <= -THRESH_SPLIT),
    };
  });
  // худшие: ранжирование по среднему отклонению (пул, победы, поражения), только слабые
  res.worst = res.rows.map(r => ({ ...r, score: avg([r.pooled, r.win, r.loss]) }))
    .filter(r => r.weak && r.score != null && r.score < 0)
    .sort((x, y) => x.score - y.score).slice(0, 3);
  res.strong = res.rows.filter(r => !r.weak && r.pooled != null && r.pooled > 0).map(r => r.name);
  return res;
}

// предметы: предыдущие 10 против последних 10; процент побед считаем по всем матчам героя
function analyzeItems(matches, itemName) {
  const ms = [...matches].filter(m => m.items).sort((a, b) => a.start - b.start);
  const recent = ms.slice(-WINDOW), prior = ms.slice(-2 * WINDOW, -WINDOW);
  const agg = (list) => {
    const o = {};
    list.forEach(m => m.items.forEach(i => {
      const e = o[i.id] || (o[i.id] = { id: i.id, name: itemName(i.id), buys: 0, times: [], matchSet: new Set(), wins: 0 });
      e.buys++; e.times.push(i.t);
      if (!e.matchSet.has(m.matchId)) { e.matchSet.add(m.matchId); if (m.win) e.wins++; }
    }));
    return o;
  };
  const R = agg(recent), P = agg(prior), ids = new Set([...Object.keys(R), ...Object.keys(P)]);
  const rows = [...ids].map(id => {
    const r = R[id], p = P[id];
    const f = e => e ? { buys: e.buys, avgT: avg(e.times), winPct: Math.round(100 * e.wins / e.matchSet.size) } : null;
    return { id, name: (r || p).name, recent: f(r), prior: f(p) };
  }).sort((a, b) => ((b.recent?.buys || 0) - (a.recent?.buys || 0)) || ((b.prior?.buys || 0) - (a.prior?.buys || 0)));
  return { rows, recentN: recent.length, priorN: prior.length };
}

// полная таблица предметов по герою: матчи, время покупки/продажи, винрейт
function analyzeItemsFull(matches, itemName) {
  const ms = matches.filter(m => m.items), agg = {};
  ms.forEach(m => {
    const seen = new Set();
    m.items.forEach(i => {
      if (seen.has(i.id)) return; seen.add(i.id);
      const e = agg[i.id] || (agg[i.id] = { id: i.id, name: itemName(i.id), n: 0, wins: 0, buy: [], sold: [] });
      e.n++; if (m.win) e.wins++; e.buy.push(i.t); if (i.sold) e.sold.push(i.sold);
    });
  });
  const rows = Object.values(agg).map(e => ({ id: e.id, name: e.name, n: e.n, N: ms.length, winPct: Math.round(100 * e.wins / e.n),
    avgBuy: avg(e.buy), soldPct: Math.round(100 * e.sold.length / e.n), avgSold: avg(e.sold) }))
    .sort((a, b) => b.n - a.n || a.avgBuy - b.avgBuy);
  return rows;
}

// оценка матча 0-100: 50 = собственное среднее на герое (в выбранном режиме)
function scoreSeries(ms) {
  const vs = ms.map(values), means = {};
  METRICS.forEach(k => means[k.key] = avg(vs.map(v => v[k.key])));
  return vs.map(v => {
    const devs = METRICS.map(k => dev(v[k.key], means[k.key], k.better)).filter(x => x != null).map(x => Math.max(-100, Math.min(100, x)));
    if (!devs.length) return 50;
    return Math.max(0, Math.min(100, Math.round(50 + 0.6 * devs.reduce((s, x) => s + x, 0) / devs.length)));
  });
}

// Матч, собранный только из метаданных (игры, добавленные вручную или из кэша Steam)
function buildFromMeta(meta, accountId, matchId) {
  const mi = meta.match_info || meta;
  const p = (mi.players || []).find(x => Number(x.account_id) === Number(accountId));
  if (!p || mi.duration_s == null || mi.winning_team == null || p.team == null) return null;
  const known = mi.game_mode != null || mi.match_mode != null;
  const m = buildMatch({ match_id: mi.match_id || matchId, hero_id: p.hero_id, start_time: mi.start_time, game_mode: mi.game_mode, match_mode: mi.match_mode,
    player_match_outcome: String(p.team) === String(mi.winning_team) ? 1 : 2, player_kills: p.kills, player_deaths: p.deaths, player_assists: p.assists,
    last_hits: p.last_hits, denies: p.denies, net_worth: p.net_worth, match_duration_s: mi.duration_s }, meta, accountId);
  if (m && !known) m.mode = 'unknown';
  return m;
}

module.exports = { buildFromMeta, analyzeItemsFull, scoreSeries, MIN_GAMES, WINDOW, METRICS, modeOf, buildMatch, values, analyzeHero, analyzeItems };
