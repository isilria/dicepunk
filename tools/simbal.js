// 밸런스 시뮬: node tools/simbal.js cards [판수] | skills [판수]
//  cards : 한 쪽이 시작할 때부터 카드 1장을 들고 있을 때의 승률 변화(좌우를 번갈아 바꿔 선후공 영향 제거)
//  skills: 영웅 한 명을 억지로 파티에 넣고, 그 영웅의 기술을 쓰게 한 판과 못 쓰게 한 판의 승률 차이
const path = require('path'), { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const base = path.join(__dirname, '..', 'web', 'js');
function load() {
  globalThis.window = globalThis;
  ['mapdefs', 'data', 'rules', 'ai'].forEach(f => require(path.join(base, f + '.js')));
  return [globalThis.DATA, globalThis.Rules, globalThis.AI];
}
function supScore(h, D) { return h.stats.int + (h.fac === '넷러너' ? D.CFG.NET_ATK_SUP : h.fac === '덱커' ? D.CFG.DECK_SUP * 2 : 0); }
function mkParty(hs, D) {
  const pick = hs.slice();
  pick.sort((x, y) => supScore(y, D) - supScore(x, D));
  const int = pick.shift();
  pick.sort((x, y) => y.stats.atk - x.stats.atk);
  const atk = pick.shift(), def = pick.shift();
  return { atk: atk.id, def: def.id, int: int.id };
}
function play(R, S) { let g = 0; while (S.winner === null && g++ < 2000) R.takeTurn(S); return S.winner; }

function job(w) {
  const [D, R, AI] = load();
  const rng = R.mulberry32(w.seed), out = {};
  if (w.mode === 'cards') {
    const stat = { used: 0, win: 0, n: 0 };
    for (let g = 0; g < w.n; g++) {
      const pa = AI.randomParty(rng), pb = AI.randomParty(rng), owner = g % 2;
      const S = R.createGame(pa, pb, 5000 + g + w.seed, [true, true]);
      let used = 0;
      if (w.card) S.players[owner].cards = [w.card];
      // 사용 횟수 세기
      const origTake = R.takeTurn;
      let wn = null, guard = 0;
      while (S.winner === null && guard++ < 2000) {
        const ev = origTake(S);
        for (const e of ev) if ((e.t === 'card' && e.who === owner && e.card === w.card) || ((e.t === 'blastUse' || e.t === 'rerollUse') && e.who === owner)) used++;
      }
      if (S.winner === -1 || S.winner === null) continue;
      stat.n++; if (S.winner === owner) stat.win++; stat.used += used ? 1 : 0;
    }
    return stat;
  } else {
    const stat = { on: { n: 0, win: 0 }, off: { n: 0, win: 0 } };
    const h = D.HERO_BY_ID[w.hero];
    for (let g = 0; g < w.n; g++) {
      const others = D.HEROES.filter(x => x.id !== h.id);
      const pick = [others[Math.floor(rng() * others.length)], others[Math.floor(rng() * others.length)]];
      if (pick[0].id === pick[1].id) pick[1] = others[(others.indexOf(pick[0]) + 1) % others.length];
      const pa = mkParty([h, pick[0], pick[1]], D), pb = AI.randomParty(rng), owner = g % 2;
      for (const cond of ['on', 'off']) {
        const A = owner === 0 ? pa : pb, B = owner === 0 ? pb : pa;
        const S = R.createGame(A, B, 9000 + g + w.seed, [true, true]);
        if (cond === 'off') S.players[owner].cd[h.id] = 1e9;
        const win = play(R, S);
        if (win === -1 || win === null) continue;
        stat[cond].n++; if (win === owner) stat[cond].win++;
      }
    }
    return stat;
  }
}
if (!isMainThread) { parentPort.postMessage(job(workerData)); }
else {
  const mode = process.argv[2] || 'cards', N = parseInt(process.argv[3] || '4000', 10);
  const [D] = load();
  const CPU = require('os').cpus().length;
  const jobs = mode === 'cards' ? [null].concat(D.CARD_IDS).map(c => ({ mode, card: c, n: N })) : D.HEROES.filter(h => h.id !== 'yongyeok' && D.ABILITIES[h.id] && (!process.env.ONLY || process.env.ONLY.split(',').includes(h.id))).map(h => ({ mode, hero: h.id, n: N }));
  const res = {}; let idx = 0, active = 0;
  function next() {
    while (active < CPU && idx < jobs.length) {
      const j = Object.assign({ seed: 777 + idx * 13 }, jobs[idx++]); active++;
      const w = new Worker(__filename, { workerData: j });
      w.on('message', m => { res[j.card === undefined ? j.hero : (j.card || '대조군')] = m; });
      w.on('exit', () => { active--; if (idx >= jobs.length && active === 0) done(); else next(); });
    }
  }
  function done() {
    if (mode === 'cards') {
      const c = res['대조군']; const base = 100 * c.win / c.n;
      console.log('대조군(카드 없음) 승률 %', base.toFixed(1), 'n', c.n);
      Object.keys(res).filter(k => k !== '대조군').forEach(k => { const s = res[k]; console.log(k.padEnd(13), D.CARDS[k].name.padEnd(8), '승률', (100 * s.win / s.n).toFixed(1), '변화', (100 * s.win / s.n - base).toFixed(1), '사용률', (100 * s.used / s.n).toFixed(0) + '%'); });
    } else {
      const rows = Object.keys(res).map(k => { const s = res[k], on = 100 * s.on.win / s.on.n, off = 100 * s.off.win / s.off.n; return { k, name: D.HERO_BY_ID[k].name, kind: D.ABILITIES[k].fx.k, on, off, d: on - off }; });
      rows.sort((a, b) => b.d - a.d);
      rows.forEach(r => console.log(r.k.padEnd(11), r.name.padEnd(8), r.kind.padEnd(9), '기술 사용', r.on.toFixed(1), '못 씀', r.off.toFixed(1), '기술 가치', r.d.toFixed(1)));
    }
  }
  next();
}
