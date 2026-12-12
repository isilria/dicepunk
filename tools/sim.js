// 규칙 검증용 자동 시뮬레이션: node tools/sim.js [판수]
// 화면 없이 규칙 모듈만 불러서 무작위 파티끼리 수천 판을 돌린다.
const path = require('path');
const base = path.join(__dirname, '..', 'web', 'js');
globalThis.window = globalThis; require(path.join(base, 'mapdefs.js'));
require(path.join(base, 'data.js'));
require(path.join(base, 'rules.js'));
require(path.join(base, 'ai.js'));
const D = globalThis.DATA, R = globalThis.Rules, AI = globalThis.AI;
if (process.env.AIW) Object.assign(R.AIW, JSON.parse(process.env.AIW));
if (process.env.CFG) Object.assign(D.CFG, JSON.parse(process.env.CFG));

const N = parseInt(process.argv[2] || '5000', 10);
const rngMeta = R.mulberry32(12345);
let first = 0, second = 0, draws = 0, turnsSum = 0, deaths = 0, bossKills = 0, fights = 0;
const heroWin = {}, heroUse = {};
const lens = [];
const abil = {}, cardUse = {}; let cardGet = 0;
let routs = 0, lowHp = 0, hpLossSum = 0, splits = 0, merges = 0, vsN = 0, vsSmart = 0;
let bad = 0, secretIn = 0, secretOut = 0, treasures = 0;

for (let g = 0; g < N; g++) {
  const pa = AI.randomParty(rngMeta), pb = AI.randomParty(rngMeta);
  const S = R.createGame(pa, pb, 1000 + g, [true, true]);
  if (process.argv[3] === 'split') S.splitBot = true;       // 무작위 분리/합류 테스트
  if (process.argv[3] === 'vs') {                           // 똑똑한 AI(smart) 대 한 덩어리 AI(solid): 같은 파티, 선후공 번갈아
    S.players[1].party = S.players[0].party = pa; S.players[0].cd = S.players[1].cd = null;
    const mk = (pp) => { const cd = {}; ['atk', 'def', 'int'].forEach(r => cd[pp[r]] = 0); return cd; };
    S.players[0].cd = mk(pa); S.players[1].cd = mk(pa);
    const sm = g % 2; S.players[sm].mode = 'smart'; S.players[1 - sm].mode = 'solid'; S.smartIdx = sm;
  }
  let guard = 0;
  while (S.winner === null && guard++ < 2000) {
    const ev = R.takeTurn(S);
    for (const e of ev) {
      if (e.t === 'respawn') deaths++;
      if (e.t === 'push' && e.reason === 'rout') routs++;
      if (e.t === 'hp' && e.delta < 0) hpLossSum -= e.delta;
      if (e.t === 'warp' && e.secret) secretIn++;
      if (e.t === 'warp' && e.back) secretOut++;
      if (e.t === 'treasure') treasures++;
      if (e.t === 'ability') abil[e.hero] = (abil[e.hero] || 0) + 1;
      if (e.t === 'card') cardUse[e.card] = (cardUse[e.card] || 0) + 1;
      if (e.t === 'cardget') cardGet++;
      if (e.t === 'mobdown' && S.mobs[e.tile] && S.mobs[e.tile].boss) bossKills++;
      if (e.t === 'fight') fights++;
      if (e.t === 'split') splits++;
      if (e.t === 'merge') merges++;
    }
    for (const p of S.players) {
      const ids = [].concat(...p.stacks.map(x => x.heroes));
      const okStacks = ids.length === 3 && new Set(ids).size === 3 && p.stacks.every(x => x.heroes.length > 0 && x.pos >= 0 && x.pos < D.MAP.length);
      if (!okStacks || !(p.hp > 0 && p.hp <= D.CFG.HP_MAX)) { bad++; }
    }
  }
  if (S.winner === null) { bad++; continue; }
  if (S.winner === -1) { draws++; continue; }
  if (S.winner === 0) first++; else second++;
  if (S.smartIdx !== undefined) { vsN++; if (S.winner === S.smartIdx) vsSmart++; }
  const turns = Math.ceil(S.turnCount / 2);
  turnsSum += turns; lens.push(turns);
  const win = S.winner === 0 ? pa : pb, lose = S.winner === 0 ? pb : pa;
  for (const p of [win, lose]) for (const r of ['atk', 'def', 'int']) {
    heroUse[p[r]] = (heroUse[p[r]] || 0) + 1;
  }
  for (const r of ['atk', 'def', 'int']) heroWin[win[r]] = (heroWin[win[r]] || 0) + 1;
}
lens.sort((a, b) => a - b);
const done = first + second;
console.log('games', N, 'finished', done, 'draws', draws, 'invalid-state', bad);
console.log('first-player win %', (100 * first / done).toFixed(1));
console.log('avg turns per player', (turnsSum / done).toFixed(1), 'median', lens[lens.length >> 1], 'p10', lens[Math.floor(lens.length * 0.1)], 'p90', lens[Math.floor(lens.length * 0.9)]);
console.log('deaths/game', (deaths / done).toFixed(2), 'boss kills/game', (bossKills / done).toFixed(2), 'fights/game', (fights / done).toFixed(1));
console.log('비밀구역 진입/게임', (secretIn / done).toFixed(2), '복귀', (secretOut / done).toFixed(2), '보물', (treasures / done).toFixed(2));
for (const h of D.HEROES) console.log(h.name, 'win% when in party', (100 * (heroWin[h.id] || 0) / heroUse[h.id]).toFixed(1));

console.log('능력 사용/판', Object.keys(abil).map(k => k + ' ' + (abil[k] / N).toFixed(2)).join(', '));
console.log('카드 획득/판', (cardGet / N).toFixed(2), '사용/판', Object.keys(cardUse).map(k => k + ' ' + (cardUse[k] / N).toFixed(2)).join(', '));
console.log('분리/합류 /판', (splits / N).toFixed(2), (merges / N).toFixed(2));

if (vsN) console.log('smart AI 승률 % (한 덩어리 AI 상대)', (100 * vsSmart / vsN).toFixed(1), 'of', vsN);
console.log('귀환(7이상)/판', (routs / N).toFixed(2), 'HP 손실 합/판', (hpLossSum / N).toFixed(1));
