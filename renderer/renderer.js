const $ = s => document.querySelector(s), main = $('#main'), status = $('#status');
const MODES = [['all', 'Все режимы'], ['normal', 'Обычный'], ['ranked', 'Рейтинговый'], ['street', 'Уличная стычка']];
const SLOT = { weapon: '#f0a030', vitality: '#7fc21d', spirit: '#b57cf5' };
let mode = 'all', view = 'games', charts = [], currentHero = null, lastDetail = null, itemInfo = {}, itemUses = {};
const rerender = () => currentHero ? showHero(currentHero) : view === 'items' ? showItems() : showList();
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const f = (v, d = 2) => v == null ? '—' : v.toFixed(d);
const mm = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const date = t => new Date(t * 1000).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
const stamp = t => t ? 'данные от ' + new Date(t).toLocaleString('ru-RU') : 'данные ещё не загружены';
const sgn = v => Math.abs(v) < 0.05 ? '0.0%' : (v > 0 ? '+' : '') + v.toFixed(1) + '%';
// положение на шкале: середина = обычное значение; для смертей меньше = лучше, поэтому шкала перевёрнута
const pos = x => { const r = x.prior ? x.recent / x.prior : 1; return Math.max(4, Math.min(100, (x.key === 'deathpm' ? 2 - r : r) * 50)); };
const img = (u, c, col, title, did) => u ? `<img class="${c}" style="--c:${col || ''}" ${title ? `title="${title}"` : ''} ${did != null ? `data-item="${did}"` : ''} src="${u}" onerror="this.style.visibility='hidden'">` : `<span class="${c}" ${title ? `title="${title}"` : ''} ${did != null ? `data-item="${did}"` : ''} style="--c:${col || ''};display:inline-block"></span>`;
const MODE_NAME = { normal: 'Обычный', ranked: 'Рейтинг', street: 'Уличная стычка', unknown: 'Матч' };
const fmtK = v => v == null ? '—' : v >= 1000 ? (v / 1000).toFixed(1) + 'K' : String(Math.round(v));
const gi = i => img(i.img, 'gi', SLOT[i.slot], '', i.id);
function expander(btn, items, label) { btn.onclick = () => { const open = items[0].hidden; items.forEach(e => e.hidden = !open); btn.textContent = open ? 'Свернуть' : label; }; }
const clearCharts = () => { charts.forEach(c => c.destroy()); charts = []; };
const formCls = v => v == null ? 'mid' : v >= 55 ? 'hi' : v >= 46 ? 'mid' : v >= 36 ? 'lo' : 'vlo';
const formTxt = v => v == null ? '' : v >= 55 ? 'Выше среднего' : v >= 46 ? 'Норма' : v >= 36 ? 'Слабо' : 'Тяжёлый период';

function drawPills() {
  $('#pills').innerHTML = MODES.map(([k, n]) => `<button class="${k === mode ? 'on' : ''}" data-m="${k}">${n}</button>`).join(' ');
  document.querySelectorAll('#pills button').forEach(b => b.onclick = () => { mode = b.dataset.m; drawPills(); rerender(); });
}
async function init() {
  const s = await api.state();
  if (s.accountId) $('#acc').value = s.accountId;
  status.textContent = stamp(s.lastUpdate);
  api.onProgress(t => status.textContent = t);
  drawPills(); wireMenu(); api.itemInfo().then(x => { itemInfo = x || {}; }); showList();
}
const MODE_NAME_ALL = { all: 'Все режимы', normal: 'Обычный', ranked: 'Рейтинговый', street: 'Уличная стычка' };
function modeStrip(p) {
  return '<div class="mstrip">' + [['normal', 'Обычный'], ['ranked', 'Рейтинг'], ['street', 'Стычка']].map(([k, n]) => {
    const m = p.modes[k], wr = m.games ? Math.round(100 * m.wins / m.games) : null;
    return `<div class="ms ${mode === k ? 'on' : ''}" data-m="${k}"><small>${n}</small><b>${m.games} игр</b><span class="${wr == null ? 'mu' : wr >= 50 ? 'ok' : 'bad'}">${wr == null ? '—' : wr + ' %'}</span></div>`;
  }).join('') + '</div>';
}
function profileCard(p) {
  if (!p.accountId) return '<div class="card"><span class="tag">Профиль</span><p class="mu">Укажи Steam ID и нажми «Сохранить ID», затем «Обновить».</p></div>';
  const wr = p.games ? Math.round(100 * p.wins / p.games) : 0;
  return `<div class="card prof"><span class="tag">Профиль · ${MODE_NAME_ALL[mode]}</span><div class="pgrid">
    <div>${img(p.main && p.main.img, 'hic big')}</div>
    <div><h2>${p.avatar ? `<img class="ava" src="${p.avatar}">` : ''}${p.name || 'Игрок'}</h2><div class="mu mono">#${p.accountId}</div>
      <div class="tiles">
        <div class="tile"><small>ИГР</small><big>${p.games}</big><span>${p.heroesCount} героев</span></div>
        <div class="tile"><small>ВИНРЕЙТ</small><big class="${wr >= 50 ? 'ok' : 'bad'}">${wr} %</big><span>${p.wins}–${p.games - p.wins}</span></div>
        <div class="tile" style="grid-column:span 2"><small>ГЛАВНЫЙ ГЕРОЙ</small><big style="font-size:22px">${p.main ? p.main.name : '—'}</big><span>${p.main ? p.main.games + ' матчей' : ''}</span></div>
        <div class="tile"><small>РАНГ</small><big style="font-size:20px">${p.rank ? p.rank.name + ' ' + p.rank.sub : '—'}</big><span>&nbsp;</span></div>
      </div>
      ${modeStrip(p)}
      <button id="addbtn">Добавить игры</button>${p.pending ? `<span class="mu mono"> ждут данных от API: ${p.pending}</span>` : ''}</div>
    <div class="prank">${p.rank ? img(p.rank.img, 'rk') + `<b>${p.rank.name} ${p.rank.sub}</b>` : `<span class="mu">${mode === 'ranked' || mode === 'all' ? 'ранг неизвестен' : 'ранг есть только в рейтинге'}</span>`}</div></div></div>`;
}
function addPanel() {
  return `<div class="card panel" id="addp" hidden><span class="tag">Добавить игры</span>
    <p class="mu" style="margin-top:0">Если API не выгрузил часть матчей, добавь их сам. Нужны только номера матчей.</p>
    <b class="disp" style="font-size:13px">1. По номерам матчей</b>
    <textarea id="addids" placeholder="Номера матчей через пробел, запятую или с новой строки"></textarea>
    <div class="row"><button id="addgo" class="on">Добавить и загрузить</button></div>
    <b class="disp" style="font-size:13px">2. Из кэша Steam</b>
    <ol><li>Открой папку Steam (обычно <code>C:\\Program Files (x86)\\Steam</code>) → <code>appcache</code></li>
    <li>Нажми кнопку ниже и выбери папку <code>httpcache</code> целиком (не заходя внутрь)</li>
    <li>Приложение прочитает только начало каждого файла и найдёт ссылки на повторы Deadlock. Личные данные не собираются</li></ol>
    <div class="row"><button id="addcache" class="on">Выбрать папку httpcache</button></div>
    <p class="mu" style="font-size:12px">Если API ещё не знает такой матч, он появится в счётчике «ждут данных». Загрузи ту же папку в официальный инструмент deadlock-api.com/ingest-cache и позже нажми «Обновить».</p>
    <div class="row"><button id="ingest">Открыть ingest-инструмент</button></div><div class="res" id="addres"></div></div>`;
}
async function doRefresh() {
  const r = await api.refresh();
  status.textContent = r.ok ? stamp(r.lastUpdate) : `Ошибка: ${r.error}. Показан кэш, ${stamp(r.lastUpdate)}`;
  api.itemInfo().then(x => itemInfo = x || {});
  rerender();
}
function wirePanel() {
  document.querySelectorAll('.ms').forEach(e => e.onclick = () => { mode = mode === e.dataset.m ? 'all' : e.dataset.m; drawPills(); showList(); });
  const b = $('#addbtn'); if (!b) return;
  b.onclick = () => $('#addp').hidden = !$('#addp').hidden;
  const res = $('#addres');
  const report = r => `Найдено новых: ${r.added}, уже были: ${r.known}` + (r.files != null ? ` (файлов просмотрено: ${r.files})` : '') + '. Загружаю данные…';
  $('#addgo').onclick = async () => { const r = await api.addMatches($('#addids').value); res.textContent = report(r); await doRefresh(); };
  $('#addcache').onclick = async () => { const r = await api.pickCache(); if (r.canceled) return; res.textContent = report(r); await doRefresh(); };
  $('#ingest').onclick = () => api.openExternal('https://deadlock-api.com/ingest-cache');
}
async function showList() {
  currentHero = null; clearCharts();
  const [list, p] = await Promise.all([api.summary(mode), api.profile(mode)]);
  let h = profileCard(p) + addPanel();
  if (!list.length) { main.innerHTML = h + '<p class="mu">Матчей в этом режиме нет. Укажи ID и нажми «Обновить».</p>'; wirePanel(); return; }
  h += `<div class="card" style="padding-top:14px"><span class="tag" style="margin:-14px 0 12px -20px">Форма по героям</span>` + list.map(x => {
    const tags = x.enough ? x.strong.map(n => `<span class="pill g">▲ ${n}</span>`).join('') + x.worst.map(n => `<span class="pill r">▼ ${n}</span>`).join('') : `<span class="pill r" style="background:#2a2724;color:var(--mu)">мало данных ${x.games}/20</span>`;
    return `<div class="hrow" data-id="${x.heroId}">
      <div class="por">${img(x.img, 'hic')}<em>${x.winPct} %</em></div>
      <div class="hn"><b>${x.name}${x.isMain ? '<span class="star">★ главный</span>' : ''}</b><span class="or mono">${x.games} матчей</span> <span class="mono mu">· ${x.wins}–${x.games - x.wins}</span><div class="tags">${tags}</div></div>
      <div class="hs ${formCls(x.form)}"><big>${x.form ?? '—'}</big><small>${formTxt(x.form)}</small></div>
      <div class="spark"><small>ПОСЛЕДНИЕ ${x.last.length}</small><div class="bars">${x.last.map(l => `<i class="${l.win ? '' : 'l'}" style="height:${Math.max(10, l.score)}%"></i>`).join('')}</div></div></div>`;
  }).join('') + '</div>';
  main.innerHTML = h; wirePanel();
  document.querySelectorAll('.hrow').forEach(e => e.onclick = () => showHero(+e.dataset.id));
}

function metricRow(x) {
  const better = x.pooled != null && x.pooled >= 0;
  const w = pos(x);
  const cls = x.weak ? 'r' : better ? 'g' : 'n';
  const split = [x.win != null ? `поб ${sgn(x.win)}` : '', x.loss != null ? `пор ${sgn(x.loss)}` : ''].filter(Boolean).join(' · ');
  return `<div class="mrow"><div class="mn"><b>${x.name}</b><small>${f(x.recent)} · ранее ${f(x.prior)}</small></div>
    <div class="mbar"><i class="${cls}" style="width:${w}%"></i><u></u></div>
    <div class="mv ${x.weak ? 'r' : better ? 'g' : ''}">${x.pooled == null ? '—' : sgn(x.pooled)}<small>${split}</small></div>
    <button class="g" data-k="${x.key}">График</button></div>`;
}
function sideCards(r) {
  const out = [];
  const strong = r.rows.filter(x => !x.weak && x.pooled != null && x.pooled > 0).sort((a, b) => b.pooled - a.pooled)[0];
  if (strong) out.push(`<div class="sc"><div class="ico g">✓</div><div><span class="tag g">Сильная сторона</span><div style="margin-top:6px">${strong.name}: ${f(strong.recent)} при обычном ${f(strong.prior)}</div>
    <div class="b"><i class="g" style="width:${pos(strong)}%"></i><u></u></div></div></div>`);
  r.worst.forEach(x => out.push(`<div class="sc"><div class="ico r">!</div><div><span class="tag r">Слабое место</span><div style="margin-top:6px">${x.name}: ${f(x.recent)} при обычном ${f(x.prior)}</div>
    <div class="b"><i class="r" style="width:${pos(x)}%"></i><u></u></div></div></div>`));
  if (!r.worst.length) out.push('<div class="sc"><div class="ico g">✓</div><div><span class="tag g">Без провалов</span><div style="margin-top:6px" class="mu">Заметных ухудшений нет</div></div></div>');
  return out.join('');
}
async function showHero(id) {
  currentHero = id; clearCharts();
  const d = await api.hero(id, mode); lastDetail = d;
  const r = d.res, losses = r.games - r.wins, wr = Math.round(100 * r.wins / r.games);
  const last = d.series.slice(-10), form = last.length ? Math.round(last.reduce((s, x) => s + x.score, 0) / last.length) : null;
  let h = `<p><button id="back">← К героям</button></p>
  <div class="card hhead"><div>${img(d.img, 'hic')}</div><div>
    <h2>${d.name}</h2><div style="margin:10px 0 14px"><span class="tag">${MODES.find(m => m[0] === mode)[1]}</span></div>
    <div class="tiles">
      <div class="tile"><small>ИТОГ</small><big><span class="ok">${r.wins}</span> — <span class="bad">${losses}</span></big><span>${r.games} матчей</span></div>
      <div class="tile"><small>ВИНРЕЙТ</small><big class="${wr >= 50 ? 'ok' : 'bad'}">${wr} %</big><span>за всё время</span></div>
      <div class="tile"><small>ФОРМА</small><big class="hs ${formCls(form)}" style="font-size:30px">${form ?? '—'}</big><span>${formTxt(form)}</span></div>
      <div class="tile"><small>УРОН ПО ГЕРОЯМ</small><big>${fmtK(d.avgDamage)}</big><span>в среднем за матч</span></div>
      <div class="tile"><small>УРОН ПО ПОСТРОЙКАМ</small><big>${fmtK(d.avgBoss)}</big><span>в среднем за матч</span></div>
    </div></div></div>`;
  if (!r.enough) { main.innerHTML = h + `<p class="mu">Для вердикта нужно минимум 20 матчей на герое, сейчас ${r.games}. Ниже список сыгранных.</p>` + matchList(d); $('#back').onclick = showList; wireMore(); return; }
  h += `<div class="two"><div class="card paper" style="padding-top:20px"><span class="tag" style="margin:-20px 0 10px -20px">Показатели</span>
      <p class="mu" style="margin:0 0 6px;font-size:12px">Последние 10 игр против более ранних. Пороги: −5% по победам/поражениям отдельно, −10% вместе. Чёрная черта = твоё обычное значение.</p>
      ${r.rows.map(metricRow).join('')}
      <p style="margin:12px 0 0"><button id="all">Все графики</button></p></div>
    <div>${sideCards(r)}</div></div>
    <div class="card"><span class="tag">Кривая формы</span><div class="chartbox"><canvas id="fc"></canvas></div></div>
    <div class="card" id="cc" hidden><span class="tag">Графики</span><div class="chartbox" id="cb" hidden><canvas id="cv"></canvas></div><div class="grid" id="grid"></div></div>`
    + itemsBlock(d) + matchList(d);
  main.innerHTML = h; $('#back').onclick = showList; wireMore();
  formChart(d);
  document.querySelectorAll('.g[data-k]').forEach(b => b.onclick = () => oneChart(d, b.dataset.k));
  $('#all').onclick = () => allCharts(d);
}
function itemsBlock(d) {
  const it = d.items;
  if (!it.rows.length) return '<div class="card"><span class="tag">Предметы</span><span class="mu">Данных о предметах пока нет (метаданные матчей не загружены).</span></div>';
  const arrow = r => r.recent > r.prior ? '<span class="ok">▲</span>' : r.recent < r.prior ? '<span class="bad">▼</span>' : '';
  return `<div class="card"><span class="tag">Предметы</span><span class="mu"> по ${it.total} матчам · «последние» — ${it.recentN}, «ранее» — ${it.priorN} матчей</span>
  <table><tr><th>Предмет</th><th>Куплен</th><th>Продан</th><th>Матчи</th><th>Последние · ранее</th><th style="text-align:right">Винрейт</th></tr>` + it.rows.map((r, i) => {
    const col = SLOT[r.slot] || '#777';
    return `<tr class="it" ${i >= 10 ? 'hidden data-x="i"' : ''} style="--c:${col}"><td>${gi(r)}${r.name}</td><td class="mono">мин ${mm(Math.round(r.avgBuy))}</td>
      <td class="mono">${r.soldPct === 0 || r.avgSold == null ? '<span class="ok">оставлен</span>' : 'мин ' + mm(Math.round(r.avgSold)) + `<span class="sm">продан в ${r.soldPct} %</span>`}</td>
      <td class="mono">${r.n}<span class="mu">/${r.N}</span><div class="mb"><i style="width:${Math.min(100, r.n / Math.max(1, r.N) * 100)}%"></i></div></td>
      <td class="mono">${r.recent}/${it.recentN} <span class="mu">· ${r.prior}/${it.priorN}</span> ${arrow(r)}</td><td class="wr">${r.winPct} %</td></tr>`;
  }).join('') + `</table>` + (it.rows.length > 10 ? `<button class="more-btn" id="moreItems">Показать все предметы (${it.rows.length})</button>` : '') + '</div>';
}
function matchCard(m, d, i) {
  const own = (m.items || []).filter(x => !x.sold).slice(0, 12);
  const teams = m.teams ? `<div class="mteams"><div class="col">${m.teams.mine.slice(0, 6).map(x => `<span class="${x.me ? 'me' : ''}">${img(x.img, 'hic', '', x.name)}</span>`).join('')}</div><span>vs</span><div class="col">${m.teams.enemy.slice(0, 6).map(x => img(x.img, 'hic', '', x.name)).join('')}</div></div>` : '';
  return `<div class="mcard ${m.win ? 'w' : ''}" data-id="${m.id}" ${i >= 10 ? 'hidden data-x="m"' : ''}>
    <div class="mport">${img(d.img, 'hic')}<span class="res ${m.win ? 'w' : ''}">${m.win ? 'ПОБЕДА' : 'ПОРАЖЕНИЕ'}</span></div>
    <div class="minfo"><b>${d.name}</b><div class="mono mu">${mm(Math.round(m.min * 60))} · ${date(m.start)}</div><span class="tag sm2">${MODE_NAME[m.mode] || ''}</span>${m.place ? ` <span class="tag sm2" style="background:#3a3631;color:var(--tx)">#${m.place}</span>` : ''}<div class="mono mu">#${m.id}</div></div>
    <div class="mkda"><div class="kd"><span class="ok">${m.k}</span><span class="s"> / </span>${m.d}<span class="s"> / </span><span class="a">${m.a}</span></div><div class="mono">${m.kda.toFixed(2)} KDA</div></div>
    <div class="mstat"><div>${fmtK(m.dmg)}<small>урон по героям</small></div><div>${fmtK(m.boss)}<small>по постройкам</small></div><div>${fmtK(m.souls)}<small>душ · ${Math.round(m.spm)}/мин</small></div></div>
    <div class="mitems">${own.length ? own.map(gi).join('') : '<span class="mu" style="grid-column:span 6">нет данных о предметах</span>'}</div>${teams}</div>`;
}
function matchList(d) {
  return `<div class="card"><span class="tag">Матчи</span>` + d.matches.map((m, i) => matchCard(m, d, i)).join('') +
    (d.matches.length > 10 ? `<button class="more-btn" id="moreMatches">Показать все матчи (${d.matches.length})</button>` : '') + '</div>';
}
function wireMatches() { document.querySelectorAll('.mcard').forEach(c => c.onclick = () => showMatch(c.dataset.id)); }
async function showMatch(id) {
  const d = await api.match(id);
  if (!d) { status.textContent = 'Для этого матча нет подробных данных (метаданные ещё не загружены)'; return; }
  const all = [...d.mine.players, ...d.enemy.players], mx = k => Math.max(...all.map(p => p[k] || 0)), mn = Math.min(...all.map(p => p.d == null ? 99 : p.d));
  const best = { souls: mx('souls'), k: mx('k'), a: mx('a'), dmg: mx('dmg'), boss: mx('boss'), heal: mx('heal') };
  const c = (p, k, fmt) => `<td class="mono ${p[k] != null && p[k] === best[k] && best[k] > 0 ? 'best' : ''}">${fmt ? fmt(p[k]) : (p[k] ?? '—')}</td>`;
  const team = (t, title, cls) => `<div class="tteam ${cls}"><div class="tth"><b class="disp">${title}</b>${t.win == null ? '' : `<span class="vic ${t.win ? 'w' : 'l'}">${t.win ? 'Победа' : 'Поражение'}</span>`}<span class="mu mono">${t.kills} убийств · ${fmtK(t.souls)} душ</span></div>
    <table class="sbt"><tr><th></th><th>Игрок</th><th>Души</th><th>K</th><th>D</th><th>A</th><th>Урон</th><th>По постр.</th><th>Лечение</th><th>Предметы</th><th>Место</th></tr>` +
    t.players.map(p => `<tr class="${p.me ? 'me' : ''}"><td class="ph">${img(p.img, 'hic')}<em>${p.level ?? ''}</em></td><td class="pn"><b>${p.name || p.hero}</b><small>${p.hero}</small></td>
      ${c(p, 'souls', fmtK)}${c(p, 'k')}<td class="mono ${p.d === mn ? 'best' : ''}">${p.d ?? '—'}</td>${c(p, 'a')}${c(p, 'dmg', fmtK)}${c(p, 'boss', fmtK)}${c(p, 'heal', fmtK)}
      <td class="its">${p.items.map(gi).join('')}${'<span class="gi empty"></span>'.repeat(Math.max(0, 12 - p.items.length))}</td><td class="mono mu">#${p.place}</td></tr>`).join('') + '</table></div>';
  const ov = document.createElement('div'); ov.className = 'ovl';
  ov.innerHTML = `<div class="sb"><div class="sbh"><b class="disp">Матч #${d.id}</b><span class="mu mono">${MODE_NAME[d.mode] || ''} · ${mm(Math.round(d.min * 60))} · ${date(d.start)}</span><button id="sbclose">Закрыть</button></div>
    ${team(d.mine, 'Твоя команда', 'mine')}${team(d.enemy, 'Противники', 'enemy')}</div>`;
  const close = () => { ov.remove(); document.removeEventListener('keydown', esc); }, esc = e => { if (e.key === 'Escape') close(); };
  ov.onclick = e => { if (e.target === ov || e.target.id === 'sbclose') close(); };
  document.addEventListener('keydown', esc); document.body.appendChild(ov);
}
// ---- боковое меню (шторка)
function setView(v) {
  view = v; currentHero = null; clearCharts();
  $('#drawer').classList.remove('open'); $('#dback').hidden = true;
  document.querySelectorAll('.drawer button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  v === 'items' ? showItems() : showList();
}
function wireMenu() {
  const toggle = open => { $('#drawer').classList.toggle('open', open); $('#dback').hidden = !open; };
  $('#dbtn').onclick = () => toggle(!$('#drawer').classList.contains('open'));
  $('#dback').onclick = () => toggle(false);
  document.querySelectorAll('.drawer button').forEach(b => b.onclick = () => setView(b.dataset.v));
  document.addEventListener('keydown', e => { if (e.key === 'Escape') toggle(false); if (e.target.tagName !== 'INPUT' && e.target.tagName !== 'TEXTAREA') { if (e.key === '1') setView('games'); if (e.key === '2') setView('items'); } });
}
// ---- страница «Предметы»: каталог магазина, внизу твоя статистика
let itemFilter = 'all', itemQuery = '';
async function showItems() {
  currentHero = null; clearCharts();
  const c = await api.items(mode);
  itemUses = {}; c.items.forEach(x => { itemUses[x.id] = x.uses; itemInfo[x.id] = Object.assign(itemInfo[x.id] || {}, x); });
  if (!c.items.length) { main.innerHTML = '<div class="card"><span class="tag">Предметы</span><p class="mu">Справочник предметов ещё не загружен. Укажи ID и нажми «Обновить».</p></div>'; return; }
  const q = itemQuery.trim().toLowerCase();
  const list = c.items.filter(x => (itemFilter === 'all' || x.uses) && (!q || x.name.toLowerCase().includes(q)));
  const tiers = [...new Set(list.map(x => x.tier))].sort((a, b) => a - b);
  const cols = [['weapon', 'Оружие'], ['spirit', 'Дух'], ['vitality', 'Живучесть']];
  const tile = x => `<div class="itile" data-item="${x.id}" style="--c:${SLOT[x.slot] || '#777'}">${img(x.img, 'gi big', SLOT[x.slot])}<b>${x.name}</b>${x.uses ? `<i class="cnt" title="матчей с предметом">${x.uses.matches}</i>` : ''}</div>`;
  main.innerHTML = `<div class="card"><span class="tag">Предметы</span>
    <div class="ifil"><button data-f="all" class="${itemFilter === 'all' ? 'on' : ''}">Все</button><button data-f="mine" class="${itemFilter === 'mine' ? 'on' : ''}">Мои</button>
      <input id="isearch" placeholder="Поиск предмета" value="${itemQuery.replace(/"/g, '')}"></div>
    <p class="mu" style="margin:6px 0 14px">Задержи курсор на предмете на 0,5 секунды — появятся характеристики. Число на плитке — в скольких твоих матчах (в выбранном режиме) предмет был куплен.</p>
    ${tiers.map(t => { const g = list.filter(x => x.tier === t), cost = Math.min(...g.map(x => x.cost || 1e9)); return `<div class="tierh disp">${cost < 1e9 ? cost : 'Уровень ' + t}</div><div class="icols">` +
      cols.map(([k, n]) => `<div class="icol" style="--c:${SLOT[k]}"><div class="icolh">${n}</div><div class="itiles">${g.filter(x => x.slot === k).map(tile).join('') || '<span class="mu">—</span>'}</div></div>`).join('') + '</div>'; }).join('')}
    ${list.length ? '' : '<p class="mu">Ничего не найдено.</p>'}</div>`;
  document.querySelectorAll('.ifil button').forEach(b => b.onclick = () => { itemFilter = b.dataset.f; showItems(); });
  $('#isearch').oninput = e => { itemQuery = e.target.value; clearTimeout(showItems.t); showItems.t = setTimeout(() => { showItems().then(() => { const i = $('#isearch'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }); }, 250); };
}
// ---- подсказка с характеристиками: появляется после 0,5 с наведения
let tipTimer = null, tipEl = null;
function hideTip() { clearTimeout(tipTimer); if (tipEl) { tipEl.remove(); tipEl = null; } }
function showTip(el) {
  const id = el.dataset.item, x = itemInfo[id]; if (!x) return;
  const col = SLOT[x.slot] || '#777', slotName = { weapon: 'Оружие', spirit: 'Дух', vitality: 'Живучесть' }[x.slot] || '', u = itemUses[id];
  hideTip();
  tipEl = document.createElement('div'); tipEl.className = 'tip'; tipEl.style.setProperty('--c', col);
  tipEl.innerHTML = `<div class="tiph">${img(x.img, 'gi', col)}<div><b>${x.name}</b><small>${[slotName, x.tier ? 'уровень ' + x.tier : '', x.cost ? x.cost + ' душ' : ''].filter(Boolean).join(' · ')}${x.active ? ' · активный' : ''}</small></div></div>`
    + (x.props && x.props.length ? `<ul>${x.props.map(p => `<li>${p}</li>`).join('')}</ul>` : '')
    + (x.desc ? `<p>${x.desc.replace(/\n/g, '<br>')}</p>` : '')
    + (!x.props?.length && !x.desc ? '<p class="mu">Описание недоступно.</p>' : '')
    + (u ? `<div class="tipu">У тебя: ${u.matches} матчей · куплен ${u.buys} раз · винрейт ${u.winPct} %</div>` : '');
  document.body.appendChild(tipEl);
  const r = el.getBoundingClientRect(), t = tipEl.getBoundingClientRect();
  let left = r.right + 10, top = r.top;
  if (left + t.width > innerWidth - 8) left = Math.max(8, r.left - t.width - 10);
  if (top + t.height > innerHeight - 8) top = Math.max(8, innerHeight - t.height - 8);
  tipEl.style.left = left + 'px'; tipEl.style.top = top + 'px';
}
document.addEventListener('mouseover', e => { const el = e.target.closest && e.target.closest('[data-item]'); if (!el) return; clearTimeout(tipTimer); tipTimer = setTimeout(() => showTip(el), 500); });
document.addEventListener('mouseout', e => { const el = e.target.closest && e.target.closest('[data-item]'); if (el && !el.contains(e.relatedTarget)) hideTip(); });
document.addEventListener('scroll', hideTip, true);
function wireMore() {
  wireMatches();
  const bi = $('#moreItems'), bm = $('#moreMatches');
  if (bi) expander(bi, [...document.querySelectorAll('[data-x="i"]')], `Показать все предметы (${document.querySelectorAll('[data-x="i"]').length + 10})`);
  if (bm) expander(bm, [...document.querySelectorAll('[data-x="m"]')], `Показать все матчи (${document.querySelectorAll('[data-x="m"]').length + 10})`);
}
const axes = () => ({ x: { grid: { display: false }, ticks: { color: css('--mu'), maxTicksLimit: 8 } }, y: { grid: { color: 'rgba(255,255,255,.06)' }, ticks: { color: css('--mu'), callback: v => Math.round(v * 100) / 100 } } });
const opts = title => ({ maintainAspectRatio: false, plugins: { legend: { labels: { color: css('--tx'), boxWidth: 12 } }, title: { display: !!title, text: title, color: css('--tx') } }, scales: axes() });
const mean = a => { const v = a.filter(x => x != null); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
function formChart(d) {
  const sc = d.series.map(s => s.score);
  const ma = sc.map((_, i) => { const sl = sc.slice(Math.max(0, i - 4), i + 1); return Math.round(sl.reduce((a, b) => a + b, 0) / sl.length); });
  const o = opts(); o.scales.y.min = 0; o.scales.y.max = 100;
  charts.push(new Chart($('#fc'), { data: { labels: d.series.map(s => date(s.t)), datasets: [
    { type: 'bar', label: 'Оценка матча', data: sc, backgroundColor: d.series.map(s => s.win ? css('--gr') : css('--rd')), barPercentage: .85, categoryPercentage: .92, order: 2 },
    { type: 'line', label: 'Среднее за 5 матчей', data: ma, borderColor: css('--or'), borderWidth: 3, pointRadius: 0, tension: .35, order: 1 },
    { type: 'line', label: 'Ø50 — твоё среднее', data: sc.map(() => 50), borderColor: '#fff', borderDash: [5, 4], borderWidth: 1.5, pointRadius: 0, order: 0 }] }, options: o }));
}
function lineCfg(d, key, name) {
  const vals = d.series.map(s => s[key]), m = mean(vals);
  return { type: 'line', data: { labels: d.series.map(s => date(s.t)), datasets: [
    { label: name, data: vals, borderColor: css('--or'), tension: .25, pointBackgroundColor: d.series.map(s => s.win ? css('--lg') : css('--lr')) },
    { label: 'Среднее', data: vals.map(() => m), borderColor: css('--mu'), borderDash: [6, 4], pointRadius: 0 }] }, options: opts(name) };
}
function oneChart(d, key) {
  $('#cc').hidden = false; $('#cb').hidden = false; $('#grid').innerHTML = '';
  charts.filter(c => c.canvas.id === 'cv').forEach(c => { c.destroy(); charts = charts.filter(x => x !== c); });
  charts.push(new Chart($('#cv'), lineCfg(d, key, d.metricsList.find(m => m.key === key).name)));
  $('#cc').scrollIntoView({ behavior: 'smooth' });
}
function allCharts(d) {
  charts.filter(c => c.canvas.id === 'cv').forEach(c => { c.destroy(); charts = charts.filter(x => x !== c); });
  $('#cc').hidden = false; $('#cb').hidden = true;
  const g = $('#grid'); g.innerHTML = '';
  const add = cfg => { const box = document.createElement('div'); box.className = 'mini'; const cv = document.createElement('canvas'); box.appendChild(cv); g.appendChild(box); charts.push(new Chart(cv, cfg)); };
  d.metricsList.forEach(m => add(lineCfg(d, m.key, m.name)));
  const w = d.series.map((s, i) => { const sl = d.series.slice(Math.max(0, i - 9), i + 1); return Math.round(100 * sl.filter(x => x.win).length / sl.length); });
  const o = opts('Винрейт, % (скользящее по 10)'); o.scales.y.min = 0; o.scales.y.max = 100;
  add({ type: 'line', data: { labels: d.series.map(s => date(s.t)), datasets: [{ label: 'Винрейт', data: w, borderColor: css('--lg'), tension: .25 }] }, options: o });
  const top = d.items.rows.slice(0, 8);
  if (top.length) add({ type: 'bar', data: { labels: top.map(r => r.name), datasets: [
    { label: 'Последние', data: top.map(r => r.recent ? r.recent.buys : 0), backgroundColor: css('--or') },
    { label: 'Предыдущие', data: top.map(r => r.prior ? r.prior.buys : 0), backgroundColor: '#5b5650' }] }, options: opts('Покупки предметов') });
  $('#cc').scrollIntoView({ behavior: 'smooth' });
}
$('#save').onclick = async () => { try { status.textContent = 'Ищу аккаунт…'; await api.setAccount($('#acc').value); status.textContent = 'ID сохранён, нажми «Обновить»'; showList(); } catch (e) { status.textContent = e.message; } };
$('#refresh').onclick = doRefresh;
init();
