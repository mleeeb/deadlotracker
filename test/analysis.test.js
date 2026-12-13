const assert = require('assert'), A = require('../src/analysis');
const mk = (i, win, souls, deaths) => A.buildMatch({ match_id: i, hero_id: 1, start_time: i, game_mode: 1, match_mode: 4, player_match_outcome: win ? 1 : 2,
  player_kills: 5, player_deaths: deaths, player_assists: 5, last_hits: 100, denies: 10, net_worth: souls, match_duration_s: 1800 },
  { match_info: { players: [{ account_id: 7, stats: [{ player_damage: 30000 }], items: [{ item_id: 5, game_time_s: 300, sold_time_s: 0 }] }] } }, 7);
// 15 хороших ранних матчей, 10 последних со сниженными душами
const ms = []; for (let i = 1; i <= 25; i++) ms.push(mk(i, i % 2, i > 15 ? 12000 : 20000, 5));
assert.strictEqual(A.analyzeHero(ms.slice(0, 19)).enough, false);
const r = A.analyzeHero(ms);
assert.ok(r.enough && r.worst[0].key === 'spm', 'душ/мин должны быть худшими');
assert.ok(!r.strong.includes('Души/мин'));
const it = A.analyzeItems(ms, id => 'Тест' + id);
assert.strictEqual(it.rows[0].recent.buys, 10);
assert.strictEqual(A.modeOf({ game_mode: 4, match_mode: 1 }), 'street');
const mf = A.buildFromMeta({ match_id: 5, duration_s: 1800, winning_team: 1, game_mode: 1, match_mode: 1, start_time: 1, players: [{ account_id: 7, team: 1, hero_id: 3, kills: 1, deaths: 2, assists: 3, last_hits: 10, denies: 1, net_worth: 9000, stats: [{ player_damage: 100, boss_damage: 50 }], items: [] }, { account_id: 8, team: 0, hero_id: 4, net_worth: 1 }] }, 7, 5);
assert.ok(mf.win && mf.bossDamage === 50 && mf.mode === 'normal' && mf.place === 1);
console.log('Тесты пройдены:', r.worst.map(w => w.name + ' ' + w.score.toFixed(0) + '%').join(', '));
