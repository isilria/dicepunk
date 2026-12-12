// 길이/전투 통계: node tools/lenstat.js [판수] [도시] ; env PASS=0 이면 지나가다 전투 끔
const path = require('path'); const base = path.join(__dirname, '..', 'web', 'js');
globalThis.window = globalThis; require(path.join(base, 'mapdefs.js')); require(path.join(base, 'data.js')); require(path.join(base, 'rules.js')); require(path.join(base, 'ai.js'));
const D = globalThis.DATA, R = globalThis.Rules, AI = globalThis.AI; const N = +process.argv[2] || 300, city = process.argv[3] || 'seoul';
if (process.env.PASS === '0') D.CFG.PASS_FIGHT = false;
D.useMap(city);
const rm = R.mulberry32(777); let turns = 0, fights = 0, pass = 0, pushSum = 0, pushN = 0, moves = 0, moveSum = 0, dbl = 0, draws = 0;
for (let g = 0; g < N; g++) {
  const ps = [AI.randomParty(rm), AI.randomParty(rm)];
  const S = R.createGame(ps[0], ps[1], 5000 + g, [true, true], []);
  let guard = 0;
  while (S.winner === null && guard++ < 3000) {
    const ev = R.takeTurn(S);
    ev.forEach(e => { if (e.t === 'fight') fights++; if (e.t === 'passFight') pass++; if (e.t === 'push' && e.reason === 'fight') { pushN++; pushSum += Math.abs(e.from - e.to); } if (e.t === 'roll') { moves++; moveSum += e.total; if (e.dbl) dbl++; } });
  }
  if (S.winner === null || S.winner < 0) draws++; turns += S.turnCount;
}
console.log(city, 'PASS_FIGHT', D.CFG.PASS_FIGHT, '| 평균 턴(양쪽합)', (turns / N).toFixed(0), '| 판당 전투', (fights / N).toFixed(1), '(지나가다', (pass / N).toFixed(1) + ')', '| 패배 후퇴 평균', (pushSum / Math.max(1, pushN)).toFixed(1) + '칸', '| 이동 평균', (moveSum / moves).toFixed(2), '같은눈', (100 * dbl / moves).toFixed(1) + '%', '| 무승부', draws);
