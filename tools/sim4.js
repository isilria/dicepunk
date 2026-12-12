// 4인전 시뮬: node tools/sim4.js [판수] [인원2~4]
const path = require('path'); const base = path.join(__dirname, '..', 'web', 'js');
globalThis.window = globalThis; require(path.join(base, 'mapdefs.js')); require(path.join(base, 'data.js')); require(path.join(base, 'rules.js')); require(path.join(base, 'ai.js'));
const D = globalThis.DATA, R = globalThis.Rules, AI = globalThis.AI;
const N = +process.argv[2] || 300, NP = +process.argv[3] || 4, rm = R.mulberry32(777);
const wins = Array(NP).fill(0); let draws = 0, turns = 0, bad = 0, fights = 0, evKinds = {};
for (let g = 0; g < N; g++) {
  const ps = []; for (let i = 0; i < NP; i++) ps.push(AI.randomParty(rm));
  const S = R.createGame(ps[0], ps[1], 5000 + g, [true, true], ps.slice(2).map(p => ({ party: p, ai: true })));
  let guard = 0;
  while (S.winner === null && guard++ < 3000) {
    const ev = R.takeTurn(S); ev.forEach(e => { evKinds[e.t] = (evKinds[e.t] || 0) + 1; });
    S.players.forEach(p => p.stacks.forEach(st => { if (isNaN(st.pos) || st.pos < 0) bad++; }));
  }
  if (S.winner === -1 || S.winner === null) draws++; else wins[S.winner]++;
  turns += S.turnCount;
}
console.log('players', NP, 'games', N, 'wins', wins.map(w => (100 * w / N).toFixed(1) + '%').join(' '), 'draws', draws, 'avgTurns', (turns / N).toFixed(0), 'bad', bad);
console.log('pvp fights', evKinds.fight, 'passFight', evKinds.passFight, 'turret', evKinds.turret || 0, 'trapHit', evKinds.trapHit || 0);
