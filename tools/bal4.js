// 4인전 밸런스: node tools/bal4.js [판수] [인원]
const path = require('path'); const base = path.join(__dirname, '..', 'web', 'js');
globalThis.window = globalThis; require(path.join(base, 'mapdefs.js')); require(path.join(base, 'data.js')); require(path.join(base, 'rules.js')); require(path.join(base, 'ai.js'));
const D = globalThis.DATA, R = globalThis.Rules, AI = globalThis.AI;
const N = +process.argv[2] || 4000, NP = +process.argv[3] || 4, rm = R.mulberry32(4242);
const seat = Array(NP).fill(0), hw = {}, hn = {}, lens = []; let draws = 0, trailWin = 0, firstLead = 0;
const cardW = {}, cardN = {};
for (let g = 0; g < N; g++) {
  const ps = []; for (let i = 0; i < NP; i++) ps.push(AI.randomParty(rm));
  const S = R.createGame(ps[0], ps[1], 9000 + g, [true, true], ps.slice(2).map(p => ({ party: p, ai: true })));
  const gotCard = Array(NP).fill(0); let guard = 0;
  while (S.winner === null && guard++ < 3000) { const ev = R.takeTurn(S); ev.forEach(e => { if (e.t === 'card' && e.who != null) gotCard[e.who]++; }); }
  lens.push(S.turnCount);
  if (S.winner < 0 || S.winner === null) { draws++; continue; }
  seat[S.winner]++;
  ps.forEach((p, i) => ['atk', 'int', 'def'].forEach(r => { const h = p[r]; hn[h] = (hn[h] || 0) + 1; if (i === S.winner) hw[h] = (hw[h] || 0) + 1; }));
}
const done = N - draws;
console.log('players', NP, 'games', N, 'draws', draws, 'avgTurns', (lens.reduce((a, b) => a + b, 0) / N).toFixed(0));
console.log('seat win%', seat.map(w => (100 * w / done).toFixed(1)).join(' '), '(균등 ' + (100 / NP).toFixed(1) + ')');
const rows = Object.keys(hn).map(h => ({ h, n: hn[h], w: 100 * (hw[h] || 0) / hn[h] * 1 })).filter(r => r.n >= 60).sort((a, b) => b.w - a.w);
const base0 = 100 / NP * 3 / 3; // 한 영웅이 승리 파티에 속할 확률 = 승률
console.log('hero win% (그 영웅이 든 파티의 승률, 기대 ' + (100 / NP).toFixed(1) + ')');
console.log('top', rows.slice(0, 6).map(r => D.HERO_BY_ID[r.h].name + ' ' + r.w.toFixed(1)).join(', '));
console.log('bottom', rows.slice(-6).map(r => D.HERO_BY_ID[r.h].name + ' ' + r.w.toFixed(1)).join(', '));
const m = rows.reduce((a, r) => a + r.w, 0) / rows.length, sd = Math.sqrt(rows.reduce((a, r) => a + (r.w - m) ** 2, 0) / rows.length);
console.log('hero spread: mean', m.toFixed(1), 'std', sd.toFixed(2));
