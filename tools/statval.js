// 능력치 1점의 가치: node tools/statval.js [판수] [인원]
// A 파티의 해당 슬롯 영웅 능력치를 +1(또는 -1) 한 복제 영웅으로 바꿔 승률 변화를 잰다.
const path = require('path'); const base = path.join(__dirname, '..', 'web', 'js');
globalThis.window = globalThis; require(path.join(base, 'mapdefs.js')); require(path.join(base, 'data.js')); require(path.join(base, 'rules.js')); require(path.join(base, 'ai.js'));
const D = globalThis.DATA, R = globalThis.Rules, AI = globalThis.AI;
const N = +process.argv[2] || 12000, NP = +process.argv[3] || 2;
function clone(id, tag, mod) {
  const h = D.HERO_BY_ID[id], nid = id + '~' + tag, c = Object.assign({}, h, { id: nid, stats: Object.assign({}, h.stats, mod(h.stats)) });
  D.HERO_BY_ID[nid] = c; D.ABILITIES[nid] = D.ABILITIES[id]; return nid;
}
function play(parties, seed) {
  const S = R.createGame(parties[0], parties[1], seed, [true, true], parties.slice(2).map(p => ({ party: p, ai: true })));
  let g = 0; while (S.winner === null && g++ < 3000) R.takeTurn(S); return S.winner;
}
const variants = {
  '공격+1': (p) => ({ ...p, atk: clone(p.atk, 'a', s => ({ atk: s.atk + 1 })) }),
  '방어+1': (p) => ({ ...p, def: clone(p.def, 'd', s => ({ def: s.def + 1 })) }),
  '지원+1': (p) => ({ ...p, int: clone(p.int, 'i', s => ({ int: s.int + 1 })) }),
  '이동 6면→4면x2': (p) => ({ ...p, atk: clone(p.atk, 'm', s => ({ move: 2 })) }),
};
const rm = R.mulberry32(31337);
const res = {}; for (const k in variants) res[k] = { w: 0, n: 0 }; const baseW = { w: 0, n: 0 };
for (let g = 0; g < N; g++) {
  const ps = []; for (let i = 0; i < NP; i++) ps.push(AI.randomParty(rm));
  const seed = 70000 + g;
  const wb = play(ps, seed); if (wb >= 0) { baseW.n++; if (wb === 0) baseW.w++; }
  for (const k in variants) {
    const mod = ps.slice(); mod[0] = variants[k](ps[0]);
    const w = play(mod, seed); if (w >= 0) { res[k].n++; if (w === 0) res[k].w++; }
  }
}
console.log('players', NP, 'games', N, '기준(A) 승률', (100 * baseW.w / baseW.n).toFixed(1));
for (const k in res) console.log(k.padEnd(14), (100 * res[k].w / res[k].n).toFixed(1), '변화', (100 * res[k].w / res[k].n - 100 * baseW.w / baseW.n).toFixed(1) + '%p');
