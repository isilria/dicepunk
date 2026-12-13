// 시간대 보정 효과: node tools/timeattr.js [판수]  — 속성별 승률을 보정 켬/끔으로 비교
const path = require('path'); const base = path.join(__dirname, '..', 'web', 'js');
globalThis.window = globalThis; ['mapdefs', 'data', 'rules', 'ai'].forEach(f => require(path.join(base, f + '.js')));
const D = globalThis.DATA, R = globalThis.Rules, AI = globalThis.AI, C = D.CFG;
const N = +process.argv[2] || 8000;
function run(on, np, over) {
  Object.assign(C, over || {}); C.TIME_ATTR = on;
  const rm = R.mulberry32(777), w = {}, n = {};
  for (let g = 0; g < N; g++) {
    const ps = []; for (let i = 0; i < np; i++) ps.push(AI.randomParty(rm));
    const S = R.createGame(ps[0], ps[1], 5000 + g, [true, true], ps.slice(2).map(p => ({ party: p, ai: true })));
    let gd = 0; while (S.winner === null && gd++ < 3000) R.takeTurn(S);
    if (S.winner === null || S.winner < 0) continue;
    ps.forEach((p, i) => { const cnt = {}; ['atk', 'int', 'def'].forEach(r => { const a = D.HERO_BY_ID[p[r]].attr; cnt[a] = (cnt[a] || 0) + 1; });
      for (const a in cnt) { n[a] = (n[a] || 0) + cnt[a]; if (i === S.winner) w[a] = (w[a] || 0) + cnt[a]; } });
  }
  const o = {}; for (const a in n) o[a] = 100 * (w[a] || 0) / n[a] / (100 / np); return o;
}
for (const np of [2, 4]) {
  const off = run(false, np), on = run(true, np);
  console.log(np + '인  (상대 승률, 1.00=평균)  보정끔→켬');
  for (const a of ['pung', 'mu', 'chaek', 'seong', 'none']) console.log('  ', a.padEnd(6), D.ATTRS[a].name.padEnd(3), off[a].toFixed(3), '→', on[a].toFixed(3), '(' + (on[a] - off[a] >= 0 ? '+' : '') + (on[a] - off[a]).toFixed(3) + ')');
}
