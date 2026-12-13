'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path'), fs = require('fs');
const api = require('./src/api'), A = require('./src/analysis');
const BASE = 'https://api.deadlock-api.com';
let autoUpdater = null; try { autoUpdater = require('electron-updater').autoUpdater; } catch {}
const RANK_NAMES = ['Без ранга', 'Послушник', 'Искатель', 'Аколит', 'Страж', 'Мистик', 'Ритуалист', 'Эмиссар', 'Оракул', 'Фантом', 'Владыка', 'Этернус'];
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI'];

let win, storeFile, S;
const fresh = () => ({ accountId: null, history: {}, meta: {}, noMeta: {}, manual: {}, salts: {}, heroes: {}, items: {}, heroImg: {}, itemImg: {},
  itemSlot: {}, itemType: {}, itemClass: {}, heroSmall: {}, names: {}, itemInfo: {}, rank: null, rankInfo: {}, profile: null, metaVer: 3, assetsVer: 0, lastUpdate: null });
const load = () => {
  try { S = Object.assign(fresh(), JSON.parse(fs.readFileSync(storeFile, 'utf8'))); } catch { S = fresh(); }
  if (S.metaVer !== 3) { S.meta = {}; S.noMeta = {}; S.metaVer = 3; } // формат метаданных изменился: загрузим заново
};
const save = () => fs.writeFileSync(storeFile, JSON.stringify(S));
function pickImg(o, keys) {
  for (const k of keys) if (typeof o[k] === 'string' && o[k].startsWith('http')) return o[k];
  const im = o.images;
  if (im && typeof im === 'object') for (const k of keys) if (typeof im[k] === 'string' && im[k].startsWith('http')) return im[k];
  const any = im && Object.values(im).find(v => typeof v === 'string' && /^https?:/.test(v));
  return any || null;
}
const heroName = id => S.heroes[id] || `Герой #${id}`;
const itemName = id => S.items[id] || `Предмет #${id}`;
const heroImg = id => S.heroImg[id] || null;
const itemImg = id => S.itemImg[id] || null;
const itemSlot = id => S.itemSlot[id] || null;
// только предметы из магазина: умения героев (Мощное рассечение и т.п.) в метаданных тоже лежат в списке «предметов»
const isShop = id => {
  const t = S.itemType[id], c = S.itemClass[id];
  if (t) return String(t).toLowerCase() === 'upgrade';
  if (c) return /^upgrade_/.test(c);
  return true;
};
const sleep = ms => new Promise(r => setTimeout(r, ms));
const SUPPORTED = ['normal', 'ranked', 'street', 'unknown'];
const inMode = (m, mode) => mode === 'all' ? SUPPORTED.includes(m.mode) : m.mode === mode;

function allMatches() {
  const out = [];
  Object.values(S.history).forEach(h => { const m = A.buildMatch(h, S.meta[h.match_id], S.accountId); if (m) out.push(m); });
  Object.keys(S.manual).forEach(id => {
    if (S.history[id] || !S.meta[id]) return;
    const m = A.buildFromMeta(S.meta[id], S.accountId, +id);
    if (m) { m.manual = true; out.push(m); }
  });
  out.forEach(m => { if (m.items) m.items = m.items.filter(i => isShop(i.id)); });
  return out;
}
function progress(text) { win && win.webContents.send('progress', text); }

// храним только нужное, чтобы файл не разрастался
function slim(d) {
  const mi = d.match_info || d;
  return { match_id: mi.match_id, duration_s: mi.duration_s, winning_team: mi.winning_team, game_mode: mi.game_mode, match_mode: mi.match_mode, start_time: mi.start_time,
    players: (mi.players || []).map(p => ({
      account_id: p.account_id, team: p.team, hero_id: p.hero_id, kills: p.kills, deaths: p.deaths, assists: p.assists,
      net_worth: p.net_worth, last_hits: p.last_hits, denies: p.denies, level: p.level != null ? p.level : ((p.stats || []).slice(-1)[0] || {}).level,
      stats: (p.stats || []).slice(-1).map(s => ({ player_damage: s.player_damage, boss_damage: s.boss_damage, player_healing: s.player_healing })),
      items: (p.items || []).map(i => ({ item_id: i.item_id, game_time_s: i.game_time_s, sold_time_s: i.sold_time_s })),
    })) };
}

// Характеристики предмета для всплывающей подсказки (текст без HTML и служебных меток)
const clean = s => String(s == null ? '' : s).replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/\{[^}]*\}/g, '').replace(/\s+/g, ' ').trim();
function propLine(p) { if (!p || p.value == null || !p.label) return null; const v = clean(p.value); return v ? `${clean(p.prefix)}${v}${clean(p.postfix)} ${clean(p.label)}`.trim() : null; }
function buildInfo(i) {
  const props = i.properties || {}, keys = [];
  (i.tooltip_sections || []).forEach(sec => (sec.section_attributes || []).forEach(a => [...(a.important_properties || []), ...(a.elevated_properties || []), ...(a.properties || [])].forEach(k => { if (!keys.includes(k)) keys.push(k); })));
  if (!keys.length) Object.keys(props).forEach(k => keys.push(k));
  const d = i.description || {};
  return { name: i.name, img: pickImg(i, ['image_webp', 'image', 'shop_image_small', 'shop_image']), slot: String(i.item_slot_type || '').toLowerCase(), tier: i.item_tier, cost: i.cost,
    shopable: i.shopable !== false, disabled: !!i.disabled, active: !!i.is_active_item,
    desc: [clean(d.desc), clean(d.desc2), d.passive ? 'Пассивно: ' + clean(d.passive) : '', d.active ? 'Активно: ' + clean(d.active) : ''].filter(Boolean).join('\n').slice(0, 700),
    props: keys.map(k => propLine(props[k])).filter(Boolean).slice(0, 12) };
}
async function loadAssets() {
  const hs = await api.heroes();
  (Array.isArray(hs) ? hs : []).forEach(h => { S.heroes[h.id] = h.name; const im = pickImg(h, ['icon_hero_card', 'icon_image_small', 'hero_card', 'icon']); if (im) S.heroImg[h.id] = im; const sm = pickImg(h, ['icon_image_small', 'icon_image_small_webp', 'icon_hero_card']); if (sm) S.heroSmall[h.id] = sm; });
  const its = await api.items();
  (Array.isArray(its) ? its : []).forEach(i => {
    S.items[i.id] = i.name; S.itemClass[i.id] = i.class_name || '';
    if (i.type) S.itemType[i.id] = String(i.type);
    const im = pickImg(i, ['image_webp', 'image', 'shop_image_small', 'shop_image']); if (im) S.itemImg[i.id] = im;
    const sl = String(i.item_slot_type || '').toLowerCase(); if (sl) S.itemSlot[i.id] = sl;
    if (String(i.type || '').toLowerCase() === 'upgrade' || /^upgrade_/.test(i.class_name || '')) S.itemInfo[i.id] = buildInfo(i);
  });
  try { (await api.ranks() || []).forEach(r => { if (r.tier != null) S.rankInfo[r.tier] = { name: r.name, images: r.images || {} }; }); } catch {}
  S.assetsVer = 4;
}

async function refresh() {
  if (!S.accountId) return { ok: false, error: 'Сначала укажи ID аккаунта', lastUpdate: S.lastUpdate };
  let histErr = null;
  try {
    progress('Загружаю историю матчей…');
    try { (await api.history(S.accountId)).forEach(h => { S.history[h.match_id] = h; }); } catch (e) { histErr = e.message; }
    if (S.assetsVer !== 4 || !Object.keys(S.heroes).length) { progress('Справочники героев и предметов…'); await loadAssets(); }
    try { S.rank = await api.rank(S.accountId); } catch {}
    try { const p = await api.steam(S.accountId), x = Array.isArray(p) ? p[0] : p; if (x) S.profile = { name: x.personaname, avatar: x.avatarfull || x.avatarmedium || x.avatar }; } catch {}
    const hist = Object.values(S.history).filter(h => !S.meta[h.match_id] && (S.noMeta[h.match_id] || 0) < 3 && [1, 2].includes(h.player_match_outcome)).map(h => String(h.match_id));
    const man = Object.keys(S.manual).filter(id => !S.meta[id]); // добавленные вручную пробуем при каждом обновлении
    const todo = [...new Set([...man, ...hist])];
    let done = 0;
    for (const id of todo) {
      progress(`Метаданные матчей: ${++done} из ${todo.length}`);
      try { S.meta[id] = slim(await api.metadata(id)); }
      catch (e) {
        if (e.status === 429) { progress('Лимит запросов API, остальное при следующем обновлении'); break; }
        if (!S.manual[id]) S.noMeta[id] = (S.noMeta[id] || 0) + 1;
      }
      if (done % 10 === 0) save();
      await sleep(250);
    }
    S.lastUpdate = Date.now(); save();
    return histErr ? { ok: false, error: histErr, lastUpdate: S.lastUpdate } : { ok: true, lastUpdate: S.lastUpdate };
  } catch (e) { save(); return { ok: false, error: e.message, lastUpdate: S.lastUpdate }; }
}

// ---- добавление игр вручную / из кэша Steam
function addIds(ids, salts) {
  let added = 0, known = 0;
  ids.forEach(id => {
    if (salts && salts[id]) S.salts[id] = salts[id];
    if (S.history[id] || S.manual[id]) { known++; return; }
    S.manual[id] = true; added++;
  });
  save(); return { added, known };
}
// Кэш Steam (appcache/httpcache): читаем только первые килобайты каждого файла и ищем ссылки на повторы Deadlock (app 1422450)
function scanCache(dir) {
  const found = {}; let files = 0; const stack = [dir];
  const re = /\/1422450\/(\d{6,})_(\d+)\.(?:meta|dem)\.bz2/g, buf = Buffer.alloc(8192);
  while (stack.length) {
    const d = stack.pop(); let ents; try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { continue; }
    for (const e of ents) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { stack.push(p); continue; }
      files++;
      try {
        const fd = fs.openSync(p, 'r'), n = fs.readSync(fd, buf, 0, buf.length, 0); fs.closeSync(fd);
        const txt = buf.toString('latin1', 0, n); let m; re.lastIndex = 0;
        while ((m = re.exec(txt))) found[m[1]] = { salt: m[2] };
      } catch {}
    }
  }
  return { files, ids: Object.keys(found), salts: found };
}

// Каталог предметов + твоя статистика по ним в выбранном режиме
function itemsCatalog(mode) {
  const ms = allMatches().filter(m => inMode(m, mode) && m.items), use = {};
  ms.forEach(m => { const seen = new Set(); m.items.forEach(i => {
    const e = use[i.id] || (use[i.id] = { buys: 0, matches: 0, wins: 0 }); e.buys++;
    if (!seen.has(i.id)) { seen.add(i.id); e.matches++; if (m.win) e.wins++; } }); });
  const items = Object.entries(S.itemInfo).filter(([id, x]) => use[id] || (x.shopable && !x.disabled))
    .map(([id, x]) => ({ id: +id, ...x, uses: use[id] ? { matches: use[id].matches, buys: use[id].buys, winPct: Math.round(100 * use[id].wins / use[id].matches) } : null }));
  return { items, played: ms.length };
}

function summary(mode) {
  const byHero = {};
  allMatches().filter(m => inMode(m, mode)).forEach(m => (byHero[m.heroId] = byHero[m.heroId] || []).push(m));
  const mainId = (() => { const e = Object.entries(allMatches().filter(m => inMode(m, mode)).reduce((o, m) => (o[m.heroId] = (o[m.heroId] || 0) + 1, o), {})).sort((a, b) => b[1] - a[1])[0]; return e ? +e[0] : null; })();
  return Object.entries(byHero).map(([id, ms]) => {
    const r = A.analyzeHero(ms);
    const sorted = [...ms].sort((a, b) => a.start - b.start), sc = A.scoreSeries(sorted);
    const last = sorted.slice(-10).map((m, i, arr) => ({ win: m.win, score: sc[sorted.length - arr.length + i] }));
    const form = last.length ? Math.round(last.reduce((s, x) => s + x.score, 0) / last.length) : null;
    return { heroId: +id, name: heroName(id), img: heroImg(id), games: r.games, wins: r.wins, winPct: Math.round(100 * r.wins / r.games), enough: r.enough,
      worst: (r.worst || []).map(w => w.name), strong: (r.strong || []).slice(0, 2), last, form, isMain: +id === mainId };
  }).sort((a, b) => b.games - a.games);
}

const avgOf = a => { const v = a.filter(x => x != null); return v.length ? Math.round(v.reduce((s, x) => s + x, 0) / v.length) : null; };
function heroDetail(heroId, mode) {
  const ms = allMatches().filter(m => m.heroId === heroId && inMode(m, mode)).sort((a, b) => a.start - b.start);
  const res = A.analyzeHero(ms), sc = A.scoreSeries(ms);
  const full = A.analyzeItemsFull(ms, itemName), win = A.analyzeItems(ms, itemName);
  const wmap = {}; win.rows.forEach(r => wmap[r.id] = { recent: r.recent ? r.recent.buys : 0, prior: r.prior ? r.prior.buys : 0 });
  const ref = id => ({ name: heroName(id), img: heroImg(id) });
  return {
    name: heroName(heroId), img: heroImg(heroId), res,
    avgDamage: avgOf(ms.map(m => m.damage)), avgBoss: avgOf(ms.map(m => m.bossDamage)),
    items: { total: full.length ? full[0].N : 0, recentN: win.recentN, priorN: win.priorN,
      rows: full.map(r => ({ ...r, ...(wmap[r.id] || { recent: 0, prior: 0 }), img: itemImg(r.id), slot: itemSlot(r.id) })) },
    series: ms.map((m, i) => ({ t: m.start, win: m.win, score: sc[i], ...A.values(m) })),
    matches: ms.slice().reverse().map(m => ({
      id: m.matchId, start: m.start, win: m.win, mode: m.mode, min: m.minutes, k: m.kills, d: m.deaths, a: m.assists,
      kda: (m.kills + m.assists) / Math.max(1, m.deaths), souls: m.souls, spm: m.souls / m.minutes, dmg: m.damage, boss: m.bossDamage, place: m.place || null,
      items: m.items ? m.items.map(i => ({ id: i.id, name: itemName(i.id), img: itemImg(i.id), slot: itemSlot(i.id), t: i.t, sold: i.sold })) : null,
      teams: m.players ? { mine: m.players.filter(x => x.team === m.team).map(x => ({ ...ref(x.hero), me: x.me })), enemy: m.players.filter(x => x.team !== m.team).map(x => ref(x.hero)) } : null,
    })),
    metricsList: A.METRICS.map(k => ({ key: k.key, name: k.name })),
  };
}

function profile(mode) {
  const every = allMatches(), all = every.filter(m => inMode(m, mode || 'all')), by = {};
  all.forEach(m => by[m.heroId] = (by[m.heroId] || 0) + 1);
  const top = Object.entries(by).sort((a, b) => b[1] - a[1])[0];
  const modes = {}; ['normal', 'ranked', 'street'].forEach(k => { const ms = every.filter(m => m.mode === k); modes[k] = { games: ms.length, wins: ms.filter(m => m.win).length }; });
  let rank = null;
  if (S.rank && S.rank.badge && (!mode || mode === 'all' || mode === 'ranked')) {
    const t = S.rank.rank, sub = S.rank.subrank, info = S.rankInfo[t] || {}, im = info.images || {};
    const img = im[`large_subrank${sub}_webp`] || im[`large_subrank${sub}`] || im.large_webp || im.large || `${BASE}/v1/assets/ranks/${t}/${sub}/image`;
    rank = { name: RANK_NAMES[t] || info.name || `Ранг ${t}`, sub: ROMAN[sub] || '', img };
  }
  return { accountId: S.accountId, name: S.profile ? S.profile.name : null, avatar: S.profile ? S.profile.avatar : null, rank, modes,
    games: all.length, wins: all.filter(m => m.win).length, heroesCount: Object.keys(by).length,
    main: top ? { heroId: +top[0], name: heroName(top[0]), img: heroImg(top[0]), games: top[1] } : null,
    pending: Object.keys(S.manual).filter(id => !S.meta[id]).length, lastUpdate: S.lastUpdate };
}

// Табло матча: все 12 игроков, как в игре
async function matchDetail(id) {
  const meta = S.meta[id]; if (!meta) return null;
  const need = (meta.players || []).map(p => p.account_id).filter(a => a && !S.names[a]);
  if (need.length) { try { (await api.steam(need)).forEach(x => { if (x && x.account_id != null) S.names[x.account_id] = x.personaname; }); save(); } catch {} }
  const mine = (meta.players || []).find(p => Number(p.account_id) === Number(S.accountId));
  const myTeam = mine ? mine.team : (meta.players[0] || {}).team;
  const rows = (meta.players || []).map(p => {
    const st = (p.stats || [])[0] || {};
    return { me: Number(p.account_id) === Number(S.accountId), team: p.team, mine: p.team === myTeam, name: S.names[p.account_id] || null,
      hero: heroName(p.hero_id), img: S.heroSmall[p.hero_id] || heroImg(p.hero_id), level: p.level, souls: p.net_worth, k: p.kills, d: p.deaths, a: p.assists,
      dmg: st.player_damage, boss: st.boss_damage, heal: st.player_healing,
      items: (p.items || []).filter(i => i.game_time_s > 0 && !i.sold_time_s && isShop(i.item_id)).sort((x, y) => x.game_time_s - y.game_time_s).slice(0, 12)
        .map(i => ({ id: i.item_id, name: itemName(i.item_id), img: itemImg(i.item_id), slot: itemSlot(i.item_id) })) };
  });
  rows.sort((x, y) => (y.souls || 0) - (x.souls || 0)).forEach((r, i) => r.place = i + 1);
  const team = flag => { const t = rows.filter(r => r.mine === flag); return { win: mine ? (meta.winning_team === (flag ? myTeam : (meta.players.find(p => p.team !== myTeam) || {}).team)) : null,
    kills: t.reduce((s, r) => s + (r.k || 0), 0), souls: t.reduce((s, r) => s + (r.souls || 0), 0), players: t }; };
  return { id, start: meta.start_time, min: (meta.duration_s || 0) / 60, mode: A.modeOf({ game_mode: meta.game_mode, match_mode: meta.match_mode }), mine: team(true), enemy: team(false) };
}

app.whenReady().then(() => {
  if (!storeFile) storeFile = path.join(app.getPath('userData'), 'store.json');
  load();
  win = new BrowserWindow({ width: 1180, height: 800, backgroundColor: '#0b0a0c', icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true } });
  win.setMenuBarVisibility(false);
  // автообновление из релизов GitHub (только в установленной версии)
  if (app.isPackaged && autoUpdater) { try { autoUpdater.checkForUpdatesAndNotify().catch(() => {}); } catch {} }
  win.loadFile('renderer/index.html');
  ipcMain.handle('state', () => ({ accountId: S.accountId, lastUpdate: S.lastUpdate, total: Object.keys(S.history).length }));
  ipcMain.handle('setAccount', async (_, v) => {
    const id = await api.parseAccountId(v);
    if (S.accountId !== id) { S.accountId = id; S.history = {}; S.meta = {}; S.noMeta = {}; S.manual = {}; S.rank = null; S.profile = null; S.lastUpdate = null; save(); }
    return id;
  });
  ipcMain.handle('refresh', refresh);
  ipcMain.handle('summary', (_, mode) => summary(mode));
  ipcMain.handle('hero', (_, heroId, mode) => heroDetail(heroId, mode));
  ipcMain.handle('profile', (_, mode) => profile(mode));
  ipcMain.handle('match', (_, id) => matchDetail(id));
  ipcMain.handle('items', (_, mode) => itemsCatalog(mode));
  ipcMain.handle('itemInfo', () => S.itemInfo);
  ipcMain.handle('addMatches', (_, text) => addIds([...new Set(String(text || '').match(/\d{6,}/g) || [])]));
  ipcMain.handle('pickCache', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Выбери папку httpcache целиком', properties: ['openDirectory'], defaultPath: 'C:\\Program Files (x86)\\Steam\\appcache' });
    if (r.canceled || !r.filePaths[0]) return { canceled: true };
    const res = scanCache(r.filePaths[0]);
    return { files: res.files, found: res.ids.length, ...addIds(res.ids, res.salts) };
  });
  ipcMain.handle('openExternal', (_, url) => { if (/^https:\/\/deadlock-api\.com\//.test(url)) shell.openExternal(url); });
});
app.on('window-all-closed', () => app.quit());
