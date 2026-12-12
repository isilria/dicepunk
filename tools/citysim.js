// 도시별 시뮬: node tools/citysim.js [판수]
const path = require('path'); const base = path.join(__dirname, '..', 'web', 'js');
globalThis.window = globalThis; require(path.join(base, 'mapdefs.js')); require(path.join(base, 'data.js')); require(path.join(base, 'rules.js')); require(path.join(base, 'ai.js'));
const D = globalThis.DATA, R = globalThis.Rules, AI = globalThis.AI; const N = +process.argv[2] || 1500;
for (const city of (process.argv[3] ? process.argv[3].split(',') : ['seoul', 'singapore', 'tokyo', 'newyork', 'prague'])) {
  D.useMap(city);
  for (const NP of [2, 4]) {
    const rm = R.mulberry32(777), seat = Array(NP).fill(0), lens = []; let draws = 0, bad = 0, tm = { morning: 0, dusk: 0, night: 0 };
    for (let g = 0; g < N; g++) {
      const ps = []; for (let i = 0; i < NP; i++) ps.push(AI.randomParty(rm));
      const S = R.createGame(ps[0], ps[1], 5000 + g, [true, true], ps.slice(2).map(p => ({ party: p, ai: true })));
      let guard = 0; while (S.winner === null && guard++ < 3000) R.takeTurn(S);
      lens.push(S.turnCount); if (S.winner === null || S.winner < 0) { draws++; continue; } seat[S.winner]++;
    }
    const done = N - draws; lens.sort((a, b) => a - b);
    console.log(city.padEnd(9), NP + 'p', '칸', D.MAP.length, 'goal', D.GOAL, '| 평균', (lens.reduce((a, b) => a + b, 0) / N).toFixed(0) + '턴', '중앙', lens[N >> 1], '90%', lens[Math.floor(N * .9)], '| 무승부', (100 * draws / N).toFixed(1) + '%', '| 자리별 승률', seat.map(w => (100 * w / done).toFixed(1)).join('/'));
  }
}
