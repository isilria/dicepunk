// 영웅별 승률(2인·4인) 한 번에: node tools/herobal.js [2인판수] [4인판수]
const path = require('path'); const base = path.join(__dirname, '..', 'web', 'js');
globalThis.window = globalThis; ['mapdefs', 'data', 'rules', 'ai'].forEach(f => require(path.join(base, f + '.js')));
const D = globalThis.DATA, R = globalThis.Rules, AI = globalThis.AI;
function run(NP, N, seed) {
  const rm = R.mulberry32(seed), w = {}, n = {}, slot = {};
  for (let g = 0; g < N; g++) {
    const ps = []; for (let i = 0; i < NP; i++) ps.push(AI.randomParty(rm));
    const S = R.createGame(ps[0], ps[1], seed + g, [true, true], ps.slice(2).map(p => ({ party: p, ai: true })));
    let gd = 0; while (S.winner === null && gd++ < 3000) R.takeTurn(S);
    if (S.winner < 0 || S.winner === null) continue;
    ps.forEach((p, i) => ['atk', 'int', 'def'].forEach(r => { const h = p[r]; n[h] = (n[h] || 0) + 1; if (i === S.winner) w[h] = (w[h] || 0) + 1; }));
  }
  const o = {}; for (const h in n) o[h] = { p: 100 * (w[h] || 0) / n[h], n: n[h] }; return o;
}
const a = run(2, +process.argv[2] || 6000, 100), b = run(4, +process.argv[3] || 4000, 200);
const rows = D.HEROES.map(h => ({ h, id: h.id, a: a[h.id] ? a[h.id].p : 0, b: b[h.id] ? b[h.id].p : 0, rel: ((a[h.id] ? a[h.id].p : 0) / 50 + (b[h.id] ? b[h.id].p : 0) / 25) / 2 }));
rows.sort((x, y) => y.rel - x.rel);
rows.forEach(r => console.log(r.h.name.padEnd(8), r.h.fac.padEnd(4), 'c' + r.h.cost, [r.h.stats.move, r.h.stats.atk, r.h.stats.def, r.h.stats.int].join('/'), '2p', r.a.toFixed(1), '4p', r.b.toFixed(1), 'rel', r.rel.toFixed(2)));
const m = rows.reduce((s, r) => s + r.rel, 0) / rows.length; console.log('rel mean', m.toFixed(3), 'std', Math.sqrt(rows.reduce((s, r) => s + (r.rel - m) ** 2, 0) / rows.length).toFixed(3));
const fac = {}; rows.forEach(r => { (fac[r.h.fac] = fac[r.h.fac] || []).push(r.rel); }); for (const f in fac) console.log(f, (fac[f].reduce((x, y) => x + y, 0) / fac[f].length).toFixed(3));
