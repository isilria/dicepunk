// 시간대 보정 값 조합 시험: node tools/timegrid.js [판수]
const path = require('path'); const base = path.join(__dirname, '..', 'web', 'js');
globalThis.window = globalThis; ['mapdefs', 'data', 'rules', 'ai'].forEach(f => require(path.join(base, f + '.js')));
const D = globalThis.DATA, R = globalThis.Rules, AI = globalThis.AI, C = D.CFG;
const N = +process.argv[2] || 4000;
function run(np, over) {
  Object.assign(C, over);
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
const sets = JSON.parse(process.argv[3] || '[{"TB_MOVE":2,"TB_ATK":2,"TB_INT":2,"TB_DEF":2}]');
sets.forEach(s => { const a = run(2, s), b = run(4, s); const f = o => ['pung', 'mu', 'chaek', 'seong', 'none'].map(k => o[k].toFixed(3)).join(' ');
  const sp = o => { const v = ['pung', 'mu', 'chaek', 'seong'].map(k => o[k]); return (Math.max(...v) - Math.min(...v)).toFixed(3); };
  console.log(JSON.stringify(s), '\n   2p', f(a), 'spread', sp(a), '\n   4p', f(b), 'spread', sp(b)); });
console.log('(순서: 아침 노을 달 별 일반)');
