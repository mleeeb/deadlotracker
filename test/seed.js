const fs = require('fs');
const svg = c => 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="60" height="60"><rect width="60" height="60" fill="${c}"/><circle cx="30" cy="24" r="12" fill="rgba(0,0,0,.35)"/><rect x="12" y="40" width="36" height="20" rx="8" fill="rgba(0,0,0,.35)"/></svg>`);
const cols = ['#d9a441', '#5ec27f', '#6aa0ff', '#c46fd0', '#e5645a', '#58c4c4', '#b3b35b', '#8c8c8c', '#e08a3c'];
const S = { accountId: 7, history: {}, meta: {}, noMeta: {}, manual: { 900: true, 901: true }, salts: {}, metaVer: 3, assetsVer: 4, names: { 7: 'aminigi', 100: 'CloudHam', 101: 'my block', 102: 'Боюсь Спермы', 103: 'помочился', 104: 'SVYATOSLAV', 105: 'angel', 106: 'Vавальный', 107: 'Zавальный', 108: 'IMU SAMA', 109: '?*', 110: 'americaflip' }, heroSmall: {}, lastUpdate: Date.now(),
  heroes: {}, heroImg: {}, items: { 10: 'Усиленный магазин', 11: 'Быстрая пуля', 12: 'Стальной щит', 13: 'Живительный выстрел', 14: 'Спиритический удар', 999: 'Мощное рассечение' },
  itemImg: {}, itemSlot: { 10: 'weapon', 11: 'spirit', 12: 'vitality', 13: 'weapon', 14: 'spirit' }, itemType: { 10: 'upgrade', 11: 'upgrade', 12: 'upgrade', 13: 'upgrade', 14: 'upgrade', 999: 'ability' }, itemClass: {},
  rank: { badge: 55, rank: 5, subrank: 5 }, rankInfo: { 5: { name: 'Mystic', img: svg('#9aa7c0') } }, profile: { name: 'aminigi', avatar: svg('#5ec27f') } };
const names = ['Ямато', 'Калико', 'Мина', 'Бибоп', 'Абрамс', 'Хейз', 'Вайпер', 'Гейст', 'Инфернус'];
names.forEach((n, i) => { S.heroes[i + 1] = n; S.heroImg[i + 1] = svg(cols[i]); S.heroSmall[i + 1] = svg(cols[i]); });
[10, 11, 12, 13, 14].forEach((id, i) => S.itemImg[id] = svg(['#6aa0ff', '#c46fd0', '#7fc21d', '#f0a030', '#b57cf5'][i]));
const players = (team, hero) => { const a = [{ account_id: 7, team, hero_id: hero, net_worth: 26000 }]; for (let k = 0; k < 11; k++) a.push({ account_id: 100 + k, team: k < 5 ? team : 1 - team, hero_id: 2 + (k % 8), net_worth: 12000 + k * 2300, level: 25 + (k % 8), kills: 1 + k * 2 % 9, deaths: 3 + k % 5, assists: 4 + k, stats: [{ player_damage: 15000 + k * 2100, boss_damage: 1500 + k * 900, player_healing: 2000 + k * 1100 }], items: [10, 11, 12, 13, 14].slice(0, 3 + k % 3).map((id, n) => ({ item_id: id, game_time_s: 300 + n * 200, sold_time_s: 0 })) }); return a; };
const meta = (i, hero, win, bad, extra = []) => ({ match_id: i, duration_s: 1900, winning_team: win ? 0 : 1, game_mode: 1, match_mode: 1, start_time: 1700000000 + i * 86400,
  players: players(0, hero).map((p, k) => k ? p : { ...p, kills: 6, deaths: bad ? 9 : 5, assists: 8, last_hits: bad ? 120 : 190, denies: 10, net_worth: bad ? 18000 : 26000,
    level: 30, stats: [{ player_damage: bad ? 24000 : 36000, boss_damage: bad ? 5000 : 9000, player_healing: 6800 }],
    items: [{ item_id: 10, game_time_s: 200 + i * 3, sold_time_s: 0 }, { item_id: bad ? 12 : 11, game_time_s: 600 + i * 5, sold_time_s: 0 }, { item_id: 13, game_time_s: 400 + i, sold_time_s: i % 3 ? 1500 : 0 }, { item_id: 14, game_time_s: 900, sold_time_s: 0 }, { item_id: 999, game_time_s: 300, sold_time_s: 0 }, ...extra] }) });
for (let i = 1; i <= 30; i++) {
  const bad = i > 20, win = i % 2 === 0;
  S.history[i] = { match_id: i, hero_id: 1, start_time: 1700000000 + i * 86400, game_mode: 1, match_mode: 1, player_match_outcome: win ? 1 : 2, player_kills: 6, player_deaths: bad ? 9 : 5, player_assists: 8, last_hits: bad ? 120 : 190, denies: 10, net_worth: bad ? 18000 : 26000, match_duration_s: 1900 };
  S.meta[i] = meta(i, 1, win, bad);
}
for (let i = 31; i <= 35; i++) S.history[i] = { ...S.history[1], match_id: i, hero_id: 2, start_time: 1700000000 + i * 86400 };
for (let i = 41; i <= 66; i++) { const win = i % 5 !== 0; S.history[i] = { ...S.history[1], match_id: i, hero_id: 3, start_time: 1700000000 + i * 86400, player_match_outcome: win ? 1 : 2, net_worth: 20000 + (i % 7) * 1500, player_deaths: 4 + (i % 4) }; S.meta[i] = meta(i, 3, win, false); }
S.meta[900] = { ...meta(900, 3, true, false), start_time: 1700000000 + 70 * 86400 };   // добавлен вручную, есть в API
const slots = ['weapon', 'spirit', 'vitality'], iname = ['Усиленный магазин', 'Быстрая пуля', 'Стальной щит', 'Живительный выстрел', 'Спиритический удар'];
S.itemInfo = {};
for (let n = 0; n < 33; n++) {
  const id = n < 5 ? 10 + n : 20 + n, slot = n < 5 ? ['weapon', 'spirit', 'vitality', 'weapon', 'spirit'][n] : slots[n % 3], tier = 1 + Math.floor((n % 12) / 3);
  const name = n < 5 ? iname[n] : `Предмет ${n}`; S.items[id] = name; S.itemSlot[id] = slot; S.itemType[id] = 'upgrade';
  S.itemImg[id] = svg({ weapon: '#f0a030', spirit: '#b57cf5', vitality: '#7fc21d' }[slot]);
  S.itemInfo[id] = { name, img: S.itemImg[id], slot, tier, cost: [800, 1600, 3200, 6400][tier - 1], shopable: true, disabled: false, active: n % 4 === 0,
    desc: n % 2 ? 'Пассивно: каждые 6 секунд следующая атака наносит дополнительный урон и замедляет цель.' : 'Усиливает героя на протяжении всего боя.',
    props: ['+' + (10 + n) + '% Урон от оружия', '+' + (n + 2) + '% Скорость стрельбы', '+' + (50 + n * 5) + ' Здоровье'] };
}
console.log(JSON.stringify(Object.keys(S.meta).length));
fs.mkdirSync('/tmp/ud', { recursive: true }); fs.writeFileSync('/tmp/ud/store.json', JSON.stringify(S));
