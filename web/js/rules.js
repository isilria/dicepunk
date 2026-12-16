/* 규칙 모듈: 화면을 전혀 모르는 순수 로직.
   takeTurn()이 상태를 갱신하고, 연출용 이벤트 배열을 돌려준다.
   나중에 멀티를 붙이면 이 파일이 그대로 서버로 간다. */
(function (G) {
  'use strict';
  var D = G.DATA, C = D.CFG;

  function mulberry32(a) {
    var f = function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
    f.get = function () { return a; }; f.set = function (v) { a = v; };     // 거위발: 되감기용 상태 저장
    return f;
  }
  // ───────── 되감기(스냅샷): 거위발처럼 "전투 직전에 쓸지 묻는" 선택을 위해, 한 턴을 같은 주사위로 다시 계산한다 ─────────
  function snapshot(S) {
    return JSON.stringify({ s: S, rs: S.rng.get() }, function (k, v) { return (k === 'rng' || k === 'decisions') ? undefined : v; });
  }
  function deepSet(t, s) {
    var k, i;
    if (Array.isArray(s)) {
      t.length = s.length;
      for (i = 0; i < s.length; i++) { if (t[i] && s[i] && typeof t[i] === 'object' && typeof s[i] === 'object' && Array.isArray(t[i]) === Array.isArray(s[i])) deepSet(t[i], s[i]); else t[i] = s[i]; }
      return;
    }
    for (k in t) if (!(k in s)) delete t[k];
    for (k in s) { if (t[k] && s[k] && typeof t[k] === 'object' && typeof s[k] === 'object' && Array.isArray(t[k]) === Array.isArray(s[k])) deepSet(t[k], s[k]); else t[k] = s[k]; }
  }
  function restore(S, snap) {
    var o = JSON.parse(snap), rng = S.rng;
    deepSet(S, o.s); S.rng = rng; rng.set(o.rs);
  }
  function roll(rng, n) { var a = []; for (var i = 0; i < n; i++) a.push(1 + Math.floor(rng() * 6)); return a; }
  function sum(a) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i]; return s; }
  function H(id) { return D.HERO_BY_ID[id]; }

  // party = { atk: heroId, def: heroId, int: heroId }
  function partyHeroes(p) { return [H(p.atk), H(p.def), H(p.int)]; }

  // 맵 속성이 영웅 능력에 주는 보정 (원작: 검-컵, 완드-디스크가 대립)
  function attrBonus(mapAttr, hero, kind) {
    if (!mapAttr) return 0;
    var a = hero.attr, B = C.ATTR_BONUS;
    if (C.TIME_ATTR) {                                                                   // 시간대 속성: 자기 시간대에 자기 역할 +B (상쇄 없음)
      if (mapAttr === 'morning') return (kind === 'move' && a === 'pung') ? C.TB_MOVE : 0;
      if (mapAttr === 'dusk')    return (kind === 'atk' && a === 'mu') ? C.TB_ATK : 0;
      if (mapAttr === 'night')   return ((kind === 'int' && a === 'chaek') ? C.TB_INT : 0) + ((kind === 'def' && a === 'seong') ? C.TB_DEF : 0);
      return 0;
    }
    if (kind === 'atk'  && a === 'mu')    { if (mapAttr === 'mu') return B;    if (mapAttr === 'chaek') return -B; }
    if (kind === 'int'  && a === 'chaek') { if (mapAttr === 'chaek') return B; if (mapAttr === 'mu') return -B; }
    if (kind === 'def'  && a === 'seong') { if (mapAttr === 'seong') return B; if (mapAttr === 'pung') return -B; }
    if (kind === 'move' && a === 'pung')  { if (mapAttr === 'pung') return B;  if (mapAttr === 'seong') return -B; }
    return 0;
  }

  // ───────── 말(스택) 모델 ─────────
  // 한 플레이어는 영웅 3명을 말(stack)로 굴린다. 말 하나 = 같은 칸에 모인 영웅들의 순서 있는 묶음.
  // 묶음 순서가 곧 역할: 1번=공격 담당, 2번=지력(보조), 3번=방어 담당. 2명 묶음은 1번이 방어도 맡고 2번이 지력, 혼자면 전부 혼자 한다.
  function atkHero(st) { return H(st.heroes[0]); }
  function supHero(st) { return st.heroes.length >= 2 ? H(st.heroes[1]) : null; }
  function defHero(st) { return H(st.heroes.length >= 3 ? st.heroes[2] : st.heroes[0]); }
  function findStack(p, sid) { for (var i = 0; i < p.stacks.length; i++) if (p.stacks[i].id === sid) return p.stacks[i]; return null; }
  function usableStacks(p) { return p.stacks.filter(function (s) { return s.skip === 0; }); }
  function stackInfo(st, kind) {           // 전투 연출/표시용 정보
    var roller = kind === 'def' ? defHero(st) : atkHero(st), sup = supHero(st);
    return { sid: st.id, heroes: st.heroes.slice(), roller: roller.id, sup: sup ? sup.id : null };
  }

  // 이동 주사위: 영웅의 이동값이 1이면 6면체 1개, 2이면 4면체 2개. 묶음에서 한 명이라도 다르면 1(6면체 1개)로 취급.
  function moveDiceKind(st) {
    var first = H(st.heroes[0]).stats.move, same = st.heroes.every(function (id) { return H(id).stats.move === first; });
    return same ? first : 1;
  }
  // bias: 'hi'면 주사위의 높은 절반(6면체 4~6, 4면체 3~4), 'lo'면 낮은 절반(6면체 1~3, 4면체 1~2)만 나온다(클로버/스페이드 칸). 난수 소비 횟수는 같다.
  function dieB(rng, faces, bias) {
    var x = rng(); if (!bias) return 1 + Math.floor(x * faces);
    var h = faces / 2, v = 1 + Math.floor(x * h); return bias === 'hi' ? v + h : v;
  }
  function rollMove(rng, kind, bias) {
    if (kind === 2) return [dieB(rng, 4, bias), dieB(rng, 4, bias)];
    return [dieB(rng, 6, bias)];
  }
  function moveBonus(S, st) {
    var b = 0;
    st.heroes.forEach(function (id) { b += attrBonus(S.mapAttr, H(id), 'move'); });
    return b;
  }

  // 지원(2번) 보조값: 지력 + 속성 보정 + 타입 보너스(넷러너=공격 보조 +2, 덱커=공격·방어 +1)
  function supportOf(S, h, kind) {
    if (!h) return 0;
    var v = Math.floor(h.stats.int * C.INT_MUL + 0.5) + attrBonus(S.mapAttr, h, 'int');
    return Math.max(0, v);
  }

  // 공격(atk) 또는 방어(def) 판정: 담당 영웅의 주사위 + 지력(2번) 보조 + 속성 보정 + 북 버프
  function sideRoll(S, player, st, kind, rng) {
    var main = kind === 'atk' ? atkHero(st) : defHero(st), intH = supHero(st);
    var fx = player.fx;
    var hv = durOn(player, 'arma') ? 0.5 : 1;       // 아마게돈: 지력 외 능력치 반감(내림)
    var n = (kind === 'atk' ? Math.floor(main.stats.atk * hv) + fx.atkDie + durN(player, 'dieA') : Math.floor(main.stats.def * hv) + fx.defDie + durN(player, 'dieD')) + (fx.twin || 0);
    if (player.tpen && player.tpen[main.id]) n = Math.max(1, n - 1);       // 순간이동 후유증: 쓴 말은 공/방 주사위 1개 감소(게임 끝까지)
    var dice = roll(rng, n), advUsed = false;
    if (fx.adv) { var d2 = roll(rng, n); advUsed = true; if (sum(d2) > sum(dice)) dice = d2; }       // 학익진: 두 번 굴려 높은 쪽
    var extra = fx.nextBonus + fx.fightPlus, extraDie = kind === 'atk' ? fx.atkDie : 0;
    if (kind === 'atk') fx.atkDie = 0; else fx.defDie = 0;
    fx.nextBonus = 0; fx.fightPlus = 0; fx.adv = false; fx.twin = 0;
    var gsOn = durOn(player, 'gs'), fixOn = durOn(player, kind === 'atk' ? 'fixA' : 'fixD');
    if (fixOn) dice = [C.FIX_VAL];                                                  // Destroy/Block: 판정 눈 합 고정
    else if (gsOn) { var gsv = kind === 'atk' ? C.GS_ATK : C.GS_DEF; if (sum(dice) < gsv) dice = [gsv]; }       // GS: 최소 눈 합 보장
    var cursed = false;
    if (player.curse && player.curse.t > 0 && sum(dice) % 2 === player.curse.par) { dice = dice.slice(0, -1); cursed = true; }     // 바이러스: 눈 합의 홀짝이 맞으면 주사위 3개 무효
    var support = supportOf(S, intH, kind) + durN(player, 'int');
    var mod = attrBonus(S.mapAttr, main, kind);
    var buff = (player.buff || 0) + (player.ringN || 0) + durN(player, kind === 'atk' ? 'atk' : 'def') + (kind === 'atk' && durOn(player, 'charge') ? C.CHARGE_ATK : 0);
    if (kind === 'atk' && phaseOf(S) === 'dusk') buff += C.DUSK_ATK;
    return { cursed: cursed, dice: dice, support: support, mod: mod, buff: buff, extra: extra, adv: advUsed, extraDie: extraDie,
             total: sum(dice) + support + mod + buff + extra, hero: main.name };
  }

  function durN(p, k) { var d = p.dur && p.dur[k]; return d && d.t > 0 ? d.n : 0; }
  function durOn(p, k) { var d = p.dur && p.dur[k]; return !!(d && d.t > 0); }
  function newFx() { return { bias: 0, moveBonus: 0, moveAdv: false, atkDie: 0, nextBonus: 0, adv: false, fightPlus: 0, foeMinus: 0, guard: 0, defDie: 0, tele: 0, trap: 0, twin: 0, jet: 0, swap: false }; }
  function newPlayer(name, party, ai) {
    var cd = {}; ['atk', 'def', 'int'].forEach(function (r) { cd[party[r]] = 0; });
    // 처음에는 한 말로 출발한다 (순서: 공격 → 지력 → 방어)
    var stacks = C.START_SPLIT
      ? [{ id: 1, heroes: [party.atk], pos: 0, skip: 0 }, { id: 2, heroes: [party.int], pos: 0, skip: 0 }, { id: 3, heroes: [party.def], pos: 0, skip: 0 }]
      : [{ id: 1, heroes: [party.atk, party.int, party.def], pos: 0, skip: 0 }];
    return { name: name, party: party, stacks: stacks, nextId: stacks.length + 1,
             hp: C.HP_MAX, buff: 0, dur: {}, ringN: 0, curse: null, cards: [], cd: cd, fx: newFx(), ai: !!ai, credits: 0, gang: null, trap: null };
  }
  // 손패/쿨다운 표시용 스냅샷 이벤트
  // 시간대: 두 플레이어가 한 번씩 움직이면 1라운드. 7라운드 주기로 아침(2) → 노을(2) → 밤(3)
  function phaseOf(S) {
    if (!C.TIME_ON) return 'none';
    var rd = Math.floor(Math.max(0, S.turnCount - 1) / nP(S));
    var per = Math.max(1, Math.round(C.TIME_TURNS / nP(S)));   // 한 시간대 = 약 14턴(라운드 수는 인원에 맞춤: 2인 7, 3인 5, 4인 4)
    return C.TIME_PHASES[Math.floor(rd / per) % C.TIME_PERIOD];
  }
  function handEv(S, who, ev) {
    var p = S.players[who];
    ev.push({ t: 'hand', who: who, cards: p.cards.slice(), cd: JSON.parse(JSON.stringify(p.cd)), fx: JSON.parse(JSON.stringify(p.fx)), dur: JSON.parse(JSON.stringify(p.dur || {})), curse: p.curse ? { par: p.curse.par, t: p.curse.t } : null, truce: S.truce || 0, ring: p.ringN || 0, trap: p.trap ? { pos: p.trap.pos, turns: p.trap.turns } : null, credits: p.credits, gang: p.gang ? { k: p.gang.k, turns: p.gang.turns, pos: p.gang.pos } : null });
  }
  function giveCard(S, who, ev) {
    var p = S.players[who];
    if (p.cards.length >= C.HAND_MAX) { ev.push({ t: 'cardfull', who: who }); return; }
    var id = D.CARD_IDS[Math.floor(S.rng() * D.CARD_IDS.length)];
    p.cards.push(id);
    ev.push({ t: 'cardget', who: who, card: id });
    handEv(S, who, ev);
  }

  // more: 3·4번째 플레이어 [{party, ai}], names: 표시 이름 배열(선택)
  function createGame(partyP, partyA, seed, ai, more, names) {
    ai = ai || [false, true]; more = more || []; names = names || [];
    if (D.MAPID) D.useMap(D.MAPID, seed || 1);        // 판마다 칸 배치가 달라진다(같은 시드 = 같은 배치, 온라인·되감기 호환)
    var mobs = {};
    D.MAP.forEach(function (t) {
      if (t.type === 'mob') { var m = D.MOB_TYPES[t.mob]; mobs[t.i] = { alive: true, name: m.name, grade: m.grade, dice: m.dice, bonus: m.bonus, hpLoss: m.hpLoss, wear: 0 }; }
      if (t.type === 'boss') { var b = D.MOB_TYPES.BOSS; mobs[t.i] = { alive: true, name: b.name, grade: b.grade, dice: b.dice, bonus: b.bonus, hpLoss: b.hpLoss, boss: true, wear: 0 }; }
    });
    var G0 = {
      players: [ newPlayer(names[0] || '아군', partyP, ai[0]), newPlayer(names[1] || D.HERO_BY_ID[partyA.atk].name, partyA, ai[1]) ].concat(more.map(function (m, i) { return newPlayer(names[i + 2] || D.HERO_BY_ID[m.party.atk].name, m.party, m.ai !== false); })),
      turn: 0, turnCount: 0, mapAttr: null, mobs: mobs, taken: {}, winner: null, vehicle: null,
      rng: mulberry32(seed || 1)
    };
    // 시작 손패: 모두 무작위 아이템 카드를 START_CARDS 장 들고 시작한다 (초반 전투가 잦아도 손에 쥔 게 있도록)
    for (var sc = 0; sc < (C.START_CARDS || 0); sc++) G0.players.forEach(function (pl) { if (pl.cards.length < C.HAND_MAX) pl.cards.push(D.CARD_IDS[Math.floor(G0.rng() * D.CARD_IDS.length)]); });
    // 숨겨진 탈것: 보통 칸 한 곳에 매 판 무작위로 숨겨 둔다. 처음 멈춰 선 쪽이 3턴 동안 이동 주사위 +1
    if (C.VEHICLE_ON) {
      var gp = D.PROG[D.GOAL], pool = D.MAP.filter(function (t) { return t.type === 'base' && t.blk < 0 && D.PROG[t.i] >= gp * 0.12 && D.PROG[t.i] <= gp * 0.85; });
      if (pool.length) G0.vehicle = { pos: pool[Math.floor(G0.rng() * pool.length)].i };
    }
    return G0;
  }

  // 말 하나가 HP 0으로 쓰러지면 그 말만 시작점으로 돌아간다. HP는 플레이어 공용.
  function damage(S, who, st, n, ev) {
    if (!C.HP_ON) return;
    var p = S.players[who];
    p.hp = Math.max(0, p.hp - n);
    ev.push({ t: 'hp', who: who, hp: p.hp, delta: -n });
    if (p.hp <= 0) {
      var from = st.pos;
      st.pos = 0; p.hp = C.HP_RESPAWN; p.buff = 0;
      ev.push({ t: 'respawn', who: who, sid: st.id, from: from, hp: p.hp });
    }
  }
  function heal(S, who, n, ev) {
    if (!C.HP_ON) return;
    var p = S.players[who];
    var before = p.hp;
    p.hp = Math.min(C.HP_MAX, p.hp + n);
    ev.push({ t: 'hp', who: who, hp: p.hp, delta: p.hp - before });
  }
  // 뒤로 n칸. 갈래 위에서는 갈래 첫 칸까지만 물러난다(본선 번호와 섞이지 않게)
  function backPos(pos, n) { var t = D.MAP[pos]; return Math.max(t.blk >= 0 ? t.blk : 0, pos - n); }
  // 앞으로 k칸(AI 계산용, 갈림길은 본선 쪽으로 본다)
  function walk(pos, k) { for (var i = 0; i < k && pos !== D.GOAL; i++) pos = D.MAP[pos].nx; return pos; }
  // 갈림길에서 어느 쪽으로 갈지: 사람은 화면에서 고른 답(decisions)을, 모르면 본선. AI는 가치를 계산해서 고른다.
  function pickRoute(S, who, st, tile, ev) {
    var key = 'f' + (++S.askNo), dd = (S.decisions || {})[key], alt = false;
    if (S.players[who].ai) alt = routeScore(S, who, st, tile) > 0;
    else if (dd === 'alt') alt = true;
    else if (dd !== 'main') ev.push({ t: 'forkAsk', who: who, sid: st.id, tile: tile.i, to: [tile.nx, tile.fk], n: key });
    ev.push({ t: 'route', who: who, sid: st.id, tile: tile.i, alt: alt });
    return alt ? tile.fk : tile.nx;
  }
  // 갈래가 본선보다 이로운가(양수면 갈래). 줄어드는 칸수 + 보상 − 위험(살아 있는 몹·매복·ICE).
  function routeScore(S, who, st, tile) {
    var fk = null, i;
    for (i = 0; i < D.FORKS.length; i++) if (D.FORKS[i].f === tile.i) fk = D.FORKS[i];
    if (!fk) return 0;
    function val(path) {
      var v = 0, p = S.players[who];
      path.forEach(function (q) {
        var t = D.MAP[q], m = S.mobs[q];
        if (m && m.alive) { var pw = mobWin(S, p, st, m); v -= (1 - pw) * (AIW.push + 2) + 0.6; }
        else v += tileValue(S, who, q, st);
      });
      return v;
    }
    var main = [], alt = [], q = tile.nx;
    while (q !== fk.r) { main.push(q); q = D.MAP[q].nx; }
    for (i = 0; i < fk.m; i++) alt.push(fk.start + i);
    return (main.length - alt.length) * 1.0 + val(alt) - val(main) - 0.3;
  }
  // 원작 규칙: 진 쪽은 차이만큼 후퇴, 차이가 ROUT_DIFF 이상이면 시작점으로 귀환
  function pushBack(S, who, st, diff, ev, reason) {
    var from = st.pos;
    if (diff >= C.ROUT_DIFF && !reason) {
      st.pos = 0;
      ev.push({ t: 'push', who: who, sid: st.id, from: from, to: 0, reason: 'rout' });
      return;
    }
    var n = Math.max(1, Math.min(C.PUSH_CAP, diff));
    st.pos = backPos(st.pos, n);   // 갈래 위에서는 갈래 입구까지만 밀림
    ev.push({ t: 'push', who: who, sid: st.id, from: from, to: st.pos, reason: reason || 'fight' });
  }

  // 거위발: 전투가 시작될 때(주사위를 굴리기 전) 쓸지 정한다. 쓰면 이번 전투 주사위를 두 번 굴려 높은 쪽을 쓴다.
  // 사람은 결정이 없으면 'rerollAsk' 이벤트로 물어본다(화면에서 답하면 같은 주사위로 되감아 다시 계산). AI는 갖고 있으면 쓴다.
  function wantReroll(S, side, ev) {
    var p = S.players[side], i = p.cards.indexOf('reroll');
    if (i < 0) return false;
    S.fightNo = (S.fightNo || 0) + 1;
    var n = S.fightNo, dec = p.ai ? true : (S.decisions || {})[n];
    if (dec === true) { p.cards.splice(i, 1); ev.push({ t: 'rerollUse', who: side, n: n }); handEv(S, side, ev); return true; }
    if (dec === false) { ev.push({ t: 'rerollNo', who: side, n: n }); return false; }
    ev.push({ t: 'rerollAsk', who: side, n: n }); return false;
  }
  // 자폭 프로토콜: 말끼리 전투가 시작될 때 쓸지 정한다 (사람은 묻고, AI는 지고 있고 상대가 앞서갈 때)
  function wantBlast(S, side, st, oppSt, ev, foe) {
    var p = S.players[side], i = p.cards.indexOf('selfdestruct');
    if (i < 0) return false;
    var key = 'b' + (S.fightNo || 0), dec;
    if (p.ai) {
      var meA = S.turn === side, oi = meA ? foe : S.turn, o = S.players[oi], di = meA ? foe : side;
      var ea = estSide(S, S.players[S.turn], S.turn === side ? st : oppSt, 'atk'), ed = estSide(S, S.players[di], S.turn === side ? oppSt : st, 'def');
      var pa = pWin(ea.mu, ea.v, ed.mu, ed.v), mine = meA ? pa : 1 - pa;
      dec = mine < 0.35 && leadProg(o) >= leadProg(p) - 2;
    } else dec = (S.decisions || {})[key];
    if (dec === true) { p.cards.splice(i, 1); ev.push({ t: 'blastUse', who: side }); handEv(S, side, ev); return true; }
    if (dec === false) return false;
    ev.push({ t: 'blastAsk', who: side, n: key }); return false;
  }
  // ───────── 도시 특수칸 ─────────
  function stuckOf(st) { return st.tide != null && st.tideAt === st.pos; }
  function manholesOf(tile) { return D.MAP.filter(function (t) { return t.type === 'special' && t.sk === 'manhole' && t.i !== tile.i && Math.abs(t.i - tile.i) <= 12; }); }
  function specialLand(S, who, st, tile, ev) {
    var p = S.players[who], k = tile.sk;
    if (k === 'stall') {
      if (S.taken[tile.i]) return;
      S.taken[tile.i] = true; ev.push({ t: 'stall', who: who, tile: tile.i });
      if (p.cards.length >= C.HAND_MAX) { p.credits += C.STALL_CREDIT; ev.push({ t: 'stallCredit', who: who, v: C.STALL_CREDIT, credits: p.credits }); handEv(S, who, ev); }
      else giveCard(S, who, ev);
    } else if (k === 'clock') {
      if (C.TIME_ATTR) return; var order = ['mu', 'seong', 'pung', 'chaek'], na = order[(order.indexOf(S.mapAttr) + 1) % 4];
      S.mapAttr = na; ev.push({ t: 'attr', who: who, attr: na, tile: tile.i });
    } else if (k === 'tide') {
      st.tide = 0; st.tideAt = tile.i; ev.push({ t: 'tideStuck', who: who, sid: st.id, tile: tile.i });
    } else if (k === 'transfer' || k === 'manhole') {
      var cand = k === 'transfer' ? (tile.pair != null && D.PROG[tile.pair] > D.PROG[tile.i] ? [D.MAP[tile.pair]] : []) : manholesOf(tile);
      if (!cand.length) return;
      var go;
      if (p.ai) {
        var avg = 0; cand.forEach(function (c) { avg += D.PROG[c.i]; }); avg /= cand.length;
        go = avg - D.PROG[tile.i] > (k === 'transfer' ? 0 : 0.5);
      } else {
        var key = 't' + (++S.askNo), dd = (S.decisions || {})[key];
        if (dd === undefined) { ev.push({ t: 'specialAsk', who: who, sid: st.id, kind: k, tile: tile.i, to: k === 'transfer' ? cand[0].i : null, n: key }); return; }
        go = dd === true;
      }
      if (!go) return;
      var dest = k === 'transfer' ? cand[0] : cand[Math.floor(S.rng() * cand.length)];
      ev.push({ t: 'warp', who: who, sid: st.id, from: tile.i, to: dest.i, secret: false, back: false, kind: k });
      st.pos = dest.i;
    }
  }

  // ───────── 갱단 ─────────
  function oppGang(S, who, k) { var j = foeGangAt(S, who, k); return j >= 0 ? S.players[j].gang : null; }
  function sellValue(p) { var v = 0; p.cards.forEach(function (c) { v += D.SELL[c] || 0; }); return v; }
  function sellCard(S, who, idx, ev) {
    var p = S.players[who], id = p.cards.splice(idx, 1)[0], v = D.SELL[id] || 0;
    p.credits += v; ev.push({ t: 'cardSell', who: who, card: id, v: v, credits: p.credits });
  }
  // 거점 칸에 멈췄을 때. 사람은 화면에서 답(decisions)을, AI는 계산으로 정한다.
  function gangVisit(S, who, st, tile, ev) {
    var p = S.players[who], k = tile.gk, g = D.GANGS[k], price = g.price;
    if (p.gang) { ev.push({ t: 'gangBusy', who: who, k: k, have: p.gang.k }); return; }
    if (p.credits + sellValue(p) < price) { ev.push({ t: 'gangPoor', who: who, k: k, price: price, credits: p.credits, sell: sellValue(p) }); return; }
    var dec = null;
    if (p.ai) dec = aiGangPlan(S, who, st, tile);
    else {
      var key = 'g' + (++S.askNo); dec = (S.decisions || {})[key];
      if (dec === undefined) { ev.push({ t: 'gangAsk', who: who, sid: st.id, k: k, price: price, tile: tile.i, n: key }); return; }
    }
    if (!dec || !dec.hire) { if (dec && dec.sell) sellList(S, who, dec.sell, ev); return; }
    if (dec.sell) sellList(S, who, dec.sell, ev);
    if (p.credits < price) return;
    p.credits -= price;
    p.gang = { k: k, turns: C.GANG_TURNS, pos: tile.i };
    ev.push({ t: 'gangHire', who: who, k: k, pos: tile.i, price: price, credits: p.credits, turns: C.GANG_TURNS });
    handEv(S, who, ev);
  }
  function sellList(S, who, list, ev) {
    list.slice().sort(function (a, b) { return b - a; }).forEach(function (i) { if (i >= 0 && i < S.players[who].cards.length) sellCard(S, who, i, ev); });
    handEv(S, who, ev);
  }
  // ───────── 다인전(최대 4인) 도우미 ─────────
  function nP(S) { return S.players.length; }
  function foeIdx(S, who) {                                   // 가장 앞선 상대(동률이면 다음 순서). 카드·AI가 노리는 상대
    var n = nP(S), best = -1, bv = -1;
    for (var k = 1; k < n; k++) { var j = (who + k) % n, v = leadProg(S.players[j]); if (v > bv) { bv = v; best = j; } }
    return best;
  }
  function foeStackAt(S, who, pos) {                          // 그 칸에 서 있는 다른 플레이어의 말 → {st, j}
    var n = nP(S);
    for (var k = 1; k < n; k++) { var j = (who + k) % n, ss = S.players[j].stacks; for (var q = 0; q < ss.length; q++) if (ss[q].pos === pos) return { st: ss[q], j: j }; }
    return null;
  }
  function foeGangAt(S, who, k, pos) {                        // 그 칸의 포탑 같은, 다른 플레이어의 갱단 주인 번호 (없으면 -1)
    var n = nP(S);
    for (var q = 1; q < n; q++) { var j = (who + q) % n, g = S.players[j].gang; if (g && g.k === k && (pos == null || g.pos === pos)) return j; }
    return -1;
  }
  function foeTrapAt(S, who, pos) {
    var n = nP(S);
    for (var q = 1; q < n; q++) { var j = (who + q) % n, t = S.players[j].trap; if (t && t.pos === pos) return j; }
    return -1;
  }
  function leadProg(p) { var m = 0; p.stacks.forEach(function (s) { if (D.PROG[s.pos] > m) m = D.PROG[s.pos]; }); return m; }
  // AI: 이 갱단이 지금 쓸모 있는가, 쓸모 있으면 비싼 카드부터 팔아 값을 맞춘다
  function aiGangPlan(S, who, st, tile) {
    var p = S.players[who], o = S.players[foeIdx(S, who)], k = tile.gk, price = D.GANGS[k].price, want = false, me = leadProg(p), foe = leadProg(o);
    if (k === 'yongyeok') want = true;
    else if (k === 'sniper') want = o.stacks.some(function (s) { return Math.abs(D.PROG[s.pos] - D.PROG[st.pos]) <= 14; }) || foe >= me - 4;
    else if (k === 'turret') want = o.stacks.some(function (s) { var d = tile.i - D.PROG[s.pos]; return d > 0 && d <= 26; });
    else if (k === 'assassin') want = foe >= me - 3;
    if (!want) return { hire: false };
    var need = price - p.credits, order = p.cards.map(function (c, i) { return { i: i, v: D.SELL[c] || 0 }; }).sort(function (a, b) { return b.v - a.v; }), sell = [], got = 0;
    for (var q = 0; q < order.length && got < need; q++) { sell.push(order[q].i); got += order[q].v; }
    if (got < need) return { hire: false };
    return { hire: true, sell: sell };
  }

  function fightMob(S, who, st, mob, ev) {
    var me = S.players[who];
    if (wantReroll(S, who, ev)) me.fx.atkDie += Math.floor(mob.dice / 2);       // 발키리의 창: 상대 주사위 개수의 절반을 복사
    var a = sideRoll(S, me, st, 'atk', S.rng);
    var md = roll(S.rng, mob.dice);
    var snipe = oppGang(S, who, 'sniper') ? C.GANG_SNIPE : 0; if (snipe) a.total = Math.max(0, a.total - snipe); a.snipe = snipe;
    var shield = me.fx.foeMinus; me.fx.foeMinus = 0;
    var mt = Math.max(0, sum(md) + mob.bonus - mob.wear - shield);   // 도전이 실패할 때마다 몹이 지쳐서(wear) 점점 약해진다
    if (me.fx.swap) {
      var na2 = mt, nm = a.total;
      if (a.total < mt && na2 >= nm) { a.total = na2; mt = nm; a.swapped = true; }
      me.fx.swap = false;
    }
    var win = a.total >= mt, diff = Math.abs(a.total - mt);       // 몹과는 동점이어도 쓰러뜨린다
    if (!win && durOn(me, 'rollback')) { me.dur.rollback.t = 0; ev.push({ t: 'rollback', who: who }); return fightMob(S, who, st, mob, ev); }
    var g = (me.fx.guard || 0) + Math.floor(defHero(st).stats.def * C.DEF_GUARD); me.fx.guard = 0;
    if (!win) diff = Math.max(0, diff - g);          // 방호: 지면 후퇴가 줄어든다
    ev.push({ t: 'fight', kind: 'mob', who: who, sid: st.id, tile: st.pos, mob: mob.name, boss: !!mob.boss, infos: [stackInfo(st, 'atk')],
              atk: a, def: { dice: md, bonus: mob.bonus, wear: mob.wear, shield: shield, total: mt }, win: win,
              hpLoss: C.HP_ON ? mob.hpLoss : 0, guard: g, rout: !win && diff >= C.ROUT_DIFF, push: win ? 0 : (diff > 0 ? Math.max(1, Math.min(C.PUSH_CAP, diff)) : 0) });
    me.buff = 0;
    if (win) {
      mob.alive = false;
      ev.push({ t: 'mobdown', tile: st.pos, name: mob.name, who: who });
      return true;
    }
    mob.wear++;
    if (diff > 0) pushBack(S, who, st, diff, ev);
    damage(S, who, st, mob.hpLoss, ev);
    return false;
  }

  function fightPvp(S, who, st, oppSt, ev, foe) {
    if (foe == null) { var fo = foeStackAt(S, who, oppSt.pos); foe = fo ? fo.j : foeIdx(S, who); }
    var me = S.players[who], opp = S.players[foe];
    if (wantReroll(S, who, ev)) me.fx.atkDie += Math.floor(defHero(oppSt).stats.def / 2);      // 발키리의 창: 상대 주사위 개수의 절반(내림)을 복사
    if (wantReroll(S, foe, ev)) opp.fx.defDie += Math.floor((atkHero(st).stats.atk + me.fx.atkDie) / 2);
    if (wantBlast(S, who, st, oppSt, ev, foe) || wantBlast(S, foe, st, oppSt, ev, foe)) {      // 자폭: 둘 다 시작점으로
      var bt = st.pos; st.pos = 0; oppSt.pos = 0;
      ev.push({ t: 'blast', who: who, foe: foe, sid: st.id, oid: oppSt.id, tile: bt });
      return false;
    }
    var a = sideRoll(S, me, st, 'atk', S.rng);
    var d = sideRoll(S, opp, oppSt, 'def', S.rng);
    var fmMe = me.fx.foeMinus, fmOpp = opp.fx.foeMinus; me.fx.foeMinus = 0; opp.fx.foeMinus = 0;
    d.total = Math.max(0, d.total - fmMe); d.shield = fmMe;       // 방패: 상대 합계 -2
    a.total = Math.max(0, a.total - fmOpp); a.shield = fmOpp;
    var snA = (opp.gang && opp.gang.k === 'sniper') ? C.GANG_SNIPE : 0, snD = (me.gang && me.gang.k === 'sniper') ? C.GANG_SNIPE : 0;   // 저격수: 상대 판정 -2
    if (snA) a.total = Math.max(0, a.total - snA); if (snD) d.total = Math.max(0, d.total - snD); a.snipe = snA; d.snipe = snD;
    ['swap'].forEach(function () {                       // 데이터 스왑: 지고 있을 때만 내 주사위 합과 상대 주사위 합을 맞바꾼다
      var na = d.total, nd = a.total;                    // 체인지: 양측 최종 값을 맞바꾼다
      if (me.fx.swap && !(a.total > d.total) && na > nd) { a.total = na; d.total = nd; a.swapped = true; }
      else if (opp.fx.swap && a.total > d.total && !(na > nd)) { a.total = na; d.total = nd; d.swapped = true; }
      me.fx.swap = false; opp.fx.swap = false;
    });
    var atkWins = a.total > d.total;          // 동점이면 방어 측 승리
    var rbS = atkWins ? foe : who;
    if (durOn(S.players[rbS], 'rollback')) {              // 롤백 패치: 진 전투를 무효로 하고 다시 붙는다
      S.players[rbS].dur.rollback.t = 0; ev.push({ t: 'rollback', who: rbS });
      return fightPvp(S, who, st, oppSt, ev, foe);
    }
    var diff = Math.abs(a.total - d.total);
    var gMe = me.fx.guard || 0, gOpp = opp.fx.guard || 0; me.fx.guard = 0; opp.fx.guard = 0;
    var winS = atkWins ? who : foe, loseS = atkWins ? foe : who;
    var winner = atkWins ? st : oppSt, loser = atkWins ? oppSt : st;
    var dmg = atkHero(winner).stats.atk + Math.floor(diff / 3);
    var gL = (loseS === who ? gMe : gOpp) + Math.floor(defHero(loser).stats.def * C.DEF_GUARD), pd = Math.max(0, diff - gL);
    var infos = S.players.map(function () { return null; }); infos[who] = stackInfo(st, 'atk'); infos[foe] = stackInfo(oppSt, 'def');
    ev.push({ t: 'fight', kind: 'pvp', who: who, foe: foe, sid: st.id, tile: st.pos, infos: infos, atk: a, def: d, winner: winS, diff: diff, dmg: dmg,
              rout: pd >= C.ROUT_DIFF, guard: gL, push: pd > 0 ? Math.max(1, Math.min(C.PUSH_CAP, pd)) : 0 });
    me.buff = 0; opp.buff = 0;
    if (pd > 0) pushBack(S, loseS, loser, pd, ev);
    if (durOn(S.players[loseS], 'counter') && winner.pos !== 0) { ev.push({ t: 'counter', who: loseS }); pushBack(S, winS, winner, C.COUNTER_BACK, ev, 'counter'); }
    damage(S, loseS, loser, dmg, ev);
    return atkWins;
  }

  // 한 칸씩 전진. 몹을 만나면 전투, 지면 밀려나며 이동 종료.
  function advance(S, who, st, steps, ev, depth) {
    for (var i = 0; i < steps; i++) {
      var from = st.pos, cur = D.MAP[from];
      st.pos = cur.type === 'fork' ? pickRoute(S, who, st, cur, ev) : cur.nx;
      ev.push({ t: 'step', who: who, sid: st.id, from: from, to: st.pos });
      var tgj = foeGangAt(S, who, 'turret', st.pos);
      if (tgj >= 0 && st.pos !== D.GOAL) {                 // 포탑: 지나가거나 멈추면 뒤로 밀리고 이동 끝
        ev.push({ t: 'turret', who: tgj, victim: who, sid: st.id, tile: st.pos });
        var tf = st.pos; st.pos = backPos(st.pos, C.GANG_TURRET_BACK);
        ev.push({ t: 'push', who: who, sid: st.id, from: tf, to: st.pos, reason: 'turret' });
        return;
      }
      var trj = foeTrapAt(S, who, st.pos);
      if (trj >= 0 && st.pos !== D.GOAL) {                 // 함정: 걸리면 그 자리에서 멈추고 2턴 쉰다
        ev.push({ t: 'trapHit', who: trj, victim: who, sid: st.id, tile: st.pos });
        S.players[trj].trap = null; var bf = st.pos; st.pos = 0;                  // 왕폭탄: 걸린 파티는 시작지점으로
        ev.push({ t: 'push', who: who, sid: st.id, from: bf, to: 0, reason: 'bomb' });
        return;
      }
      if (st.pos === D.GOAL) { S.winner = who; ev.push({ t: 'win', who: who }); return; }
      var mob = S.mobs[st.pos];
      if (mob && mob.alive) {
        if (!fightMob(S, who, st, mob, ev)) return;
        if (i < steps - 1 && !(C.PASS_CONT || durOn(S.players[who], 'charge'))) { land(S, who, st, ev, depth); return; }     // 몹을 이겨도 그 자리에서 이동 끝(돌격 중이면 계속)
      }
      if (i < steps - 1 && st.pos > 0 && (C.PASS_FIGHT || D.MAP[st.pos].type === 'arena')) {      // 아레나 칸은 지나가던 말도 멈춰 세워 싸우게 한다                  // 지나가다 상대 말을 만나면 그 자리에서 멈추고 전투
        var pof = foeStackAt(S, who, st.pos), po = pof && pof.st;
        if (po && !(S.truce > 0)) { ev.push({ t: 'passFight', who: who, sid: st.id, tile: st.pos }); var pw2 = fightPvp(S, who, st, po, ev, pof.j); if (!pw2 || !(C.PASS_CONT || durOn(S.players[who], 'charge'))) return; }
      }
      if (i < steps - 1 && !S.players[who].ai && C.ASK_MERGE) {       // 지나가다 내 다른 체스맨을 만나면 파티를 맺을지 묻는다
        var mate = null, ps = S.players[who].stacks;
        for (var q = 0; q < ps.length; q++) if (ps[q] !== st && ps[q].pos === st.pos) { mate = ps[q]; break; }
        if (mate) {
          var key = 'm' + (++S.askNo), dd = (S.decisions || {})[key];
          if (dd === true) { ev.push({ t: 'passYes', who: who, n: key }); st.willMerge = true; steps = i + 1; }
          else if (dd === false) ev.push({ t: 'passNo', who: who, n: key });
          else ev.push({ t: 'passAsk', who: who, sid: st.id, into: mate.id, heroes: mate.heroes.concat(st.heroes), pos: st.pos, n: key });
        }
      }
      if (D.MAP[st.pos].blk >= 0 && i < steps - 1) pickup(S, who, D.MAP[st.pos], ev);   // 갈래는 지나가면서도 줍는다
    }
    land(S, who, st, ev, depth);
  }

  // 지나가며 줍는 보상(비밀 구역 전용). 멈춰 설 때의 효과는 land()가 처리하며 taken으로 중복을 막는다.
  function pickup(S, who, tile, ev) {
    var me = S.players[who];
    if (tile.type === 'supply' && !S.taken[tile.i]) { S.taken[tile.i] = true; ev.push({ t: 'supply', who: who, tile: tile.i }); heal(S, who, C.SUPPLY_HEAL, ev); if (!C.HP_ON || S.rng() < C.SUPPLY_CARD_CHANCE) giveCard(S, who, ev); }
    else if (tile.type === 'treasure' && !S.taken[tile.i]) {
      S.taken[tile.i] = true; ev.push({ t: 'treasure', who: who, tile: tile.i });
      heal(S, who, C.TREASURE_HEAL, ev); me.buff = C.TREASURE_BUFF; ev.push({ t: 'buff', who: who, v: C.TREASURE_BUFF }); giveCard(S, who, ev);
    }
  }

  function land(S, who, st, ev, depth) {
    var me = S.players[who];
    var tile = D.MAP[st.pos], teleported = false;
    switch (tile.type) {
      case 'flag':
        if (C.TIME_ATTR) { S.turnCount += nP(S) * (C.FLAG_SKIP || 1); S.mapAttr = phaseOf(S); S.phase = S.mapAttr; ev.push({ t: 'phase', phase: S.mapAttr, tile: st.pos, who: who }); break; }   // 시간 조작 칸: 시간이 한 라운드 흐른다
        S.mapAttr = tile.attr;
        ev.push({ t: 'attr', who: who, attr: tile.attr, tile: st.pos });
        break;
      case 'supply':
        if (!S.taken[st.pos]) { S.taken[st.pos] = true; ev.push({ t: 'supply', who: who, tile: st.pos }); heal(S, who, C.SUPPLY_HEAL, ev); if (S.rng() < C.SUPPLY_CARD_CHANCE) giveCard(S, who, ev); }
        break;
      case 'treasure':
        if (!S.taken[st.pos]) {
          S.taken[st.pos] = true; ev.push({ t: 'treasure', who: who, tile: st.pos });
          heal(S, who, C.TREASURE_HEAL, ev); me.buff = C.TREASURE_BUFF;
          ev.push({ t: 'buff', who: who, v: C.TREASURE_BUFF }); giveCard(S, who, ev);
        }
        break;
      case 'drum':
        me.buff = C.DRUM_BUFF;
        ev.push({ t: 'buff', who: who, v: C.DRUM_BUFF });
        break;
      case 'parcel':
        ev.push({ t: 'parcel', who: who, tile: st.pos });
        if (depth < 3) { advance(S, who, st, C.PARCEL_STEPS, ev, depth + 1); return; }
        break;
      case 'gang':
        gangVisit(S, who, st, tile, ev);
        break;
      case 'special':
        specialLand(S, who, st, tile, ev);
        break;
      case 'clover': case 'spade':
        me.fx.bias = tile.type === 'clover' ? 'hi' : 'lo';
        ev.push({ t: 'tileBias', who: who, tile: st.pos, bias: me.fx.bias });
        break;
      case 'bless': {
        var had = me.cards.length;
        ev.push({ t: 'bless', who: who, tile: st.pos, full: had >= C.HAND_MAX });
        while (me.cards.length < C.HAND_MAX) giveCard(S, who, ev);
        break;
      }
      case 'curse':
        ev.push({ t: 'curse', who: who, tile: st.pos, lost: me.cards.length });
        me.cards = []; handEv(S, who, ev);
        break;
      case 'arena':
        ev.push({ t: 'arena', who: who, tile: st.pos });
        break;
      case 'ambush':
        st.skip = 1;
        ev.push({ t: 'ambush', who: who, sid: st.id });
        break;
      case 'cliff': {
        var from = st.pos;
        st.pos = backPos(st.pos, C.CLIFF_BACK);
        ev.push({ t: 'push', who: who, sid: st.id, from: from, to: st.pos, reason: 'cliff' });
        teleported = true;
        break;
      }
      case 'exit':
      case 'warp': {
        var f = st.pos, secret = false;
        st.pos = tile.to;
        if (tile.alt != null && S.rng() < 0.5) { st.pos = tile.alt; secret = true; }
        secret = st.pos >= D.SECRET_START;
        ev.push({ t: 'warp', who: who, sid: st.id, from: f, to: st.pos, secret: secret, back: tile.type === 'exit' });
        teleported = true;
        break;
      }
      case 'event': {
        var r = Math.floor(S.rng() * 5);
        if (!C.HP_ON) { if (r === 2) r = 4; else if (r === 3) r = 5; }     // HP 없이: 약초→카드, 습격→방호막
        if (r === 0) { ev.push({ t: 'event', who: who, kind: 'fwd' }); if (depth < 3) { advance(S, who, st, 2, ev, depth + 1); return; } }
        else if (r === 1) {
          var f2 = st.pos; st.pos = backPos(st.pos, 2);
          ev.push({ t: 'event', who: who, kind: 'back' });
          ev.push({ t: 'push', who: who, sid: st.id, from: f2, to: st.pos, reason: 'event' });
          teleported = true;
        } else if (r === 2) { ev.push({ t: 'event', who: who, kind: 'heal' }); heal(S, who, 3, ev); }
        else if (r === 4) { ev.push({ t: 'event', who: who, kind: 'card' }); giveCard(S, who, ev); }
        else if (r === 5) { ev.push({ t: 'event', who: who, kind: 'guard' }); me.fx.guard += 2; }
        else {
          ev.push({ t: 'event', who: who, kind: 'hurt' });
          var before = me.hp;
          me.hp = Math.max(1, me.hp - 2);
          ev.push({ t: 'hp', who: who, hp: me.hp, delta: me.hp - before });
        }
        break;
      }
    }
    if (S.vehicle && S.vehicle.pos === st.pos && !teleported) {
      me.vehicle = { turns: C.VEHICLE_TURNS }; ev.push({ t: 'vehicle', who: who, sid: st.id, tile: st.pos }); S.vehicle = null;
    }
    if (!teleported && st.pos > 0 && st.pos !== D.GOAL) {
      var lf = foeStackAt(S, who, st.pos);
      if (lf && !(S.truce > 0)) fightPvp(S, who, st, lf.st, ev, lf.j);
    }
  }

  // 같은 칸에 있는 내 다른 말을 만나면 합류한다. 먼저 있던 말이 앞 순서, 도착한 말이 뒤 순서.
  function doMerge(S, who, st, o, ev, front) {
    var p = S.players[who];
    o.heroes = front ? st.heroes.concat(o.heroes) : o.heroes.concat(st.heroes);       // front: 도착한 말을 앞 순서로(묶음끼리는 안의 순서를 유지)
    o.skip = Math.max(o.skip, st.skip);
    if (stuckOf(st) || stuckOf(o)) { o.tide = Math.max(stuckOf(st) ? st.tide : 0, stuckOf(o) ? o.tide : 0); o.tideAt = o.pos; }
    p.stacks.splice(p.stacks.indexOf(st), 1);
    ev.push({ t: 'merge', who: who, sid: st.id, into: o.id, heroes: o.heroes.slice(), pos: o.pos });
  }
  function mergeIfMet(S, who, st, ev) {
    var p = S.players[who];
    if (p.stacks.indexOf(st) < 0) return;
    for (var i = 0; i < p.stacks.length; i++) {
      var o = p.stacks[i];
      if (o !== st && o.pos === st.pos) {
        if (st.refuse === st.pos && o.refuse === o.pos) continue;          // 이미 따로 가기로 한 두 말
        if (p.ai || !C.ASK_MERGE) { st.willMerge = false; doMerge(S, who, st, o, ev); }
        else { var pre = !!st.willMerge; st.willMerge = false; ev.push({ t: 'mergeAsk', who: who, sid: st.id, into: o.id, heroes: o.heroes.concat(st.heroes), pos: o.pos, pre: pre, a: o.heroes.slice(), b: st.heroes.slice() }); }
        return;
      }
    }
  }
  // 내가 묻는 합류에 '예' / '아니오'
  function mergeNow(S, who, sid, intoId, front) {
    var p = S.players[who], st = findStack(p, sid), o = findStack(p, intoId), ev = [];
    if (!st || !o || st === o || st.pos !== o.pos) return ev;
    doMerge(S, who, st, o, ev, !!front); return ev;
  }
  function refuseMerge(S, who, sid, intoId) {
    var p = S.players[who], st = findStack(p, sid), o = findStack(p, intoId);
    if (st && o) { st.refuse = st.pos; o.refuse = o.pos; }
  }

  // ───────── 파티 분리 (내 차례, 이동 전) ─────────
  function splitOff(S, who, sid, heroId) {
    var p = S.players[who], st = findStack(p, sid);
    if (S.winner !== null || S.turn !== who || !st || st.heroes.length < 2 || st.heroes.indexOf(heroId) < 0) return null;
    st.heroes.splice(st.heroes.indexOf(heroId), 1);
    var ns = { id: p.nextId++, heroes: [heroId], pos: st.pos, skip: st.skip, tide: st.tide, tideAt: st.tideAt };
    p.stacks.push(ns);
    return [{ t: 'split', who: who, sid: st.id, newSid: ns.id, hero: heroId, pos: st.pos, heroes: st.heroes.slice() }];
  }

  // 지금 움직일 수 있는 말 번호들 (매복으로 쉬는 말 제외)
  function usable(S, who) { return usableStacks(S.players[who]).map(function (s) { return s.id; }); }

  // ───────── 턴 ─────────
  // 텔레포트: 혼자면 전 구간 무작위 1곳, 2명이면 2곳, 3명이면 3곳 중 가장 앞선 곳으로 간다(후보 수 = 묶음 인원)
  function doTeleport(S, who, st, ev) {
    var k = Math.max(1, Math.min(3, st.heroes.length) - (phaseOf(S) === 'night' ? C.NIGHT_TELE_MINUS : 0)), pool = D.MAP.filter(function (t) { return t.i !== 0 && t.i !== D.GOAL && t.blk < 0 && t.type !== 'fork' && t.type !== 'boss'; });
    var cands = [], i;
    for (i = 0; i < k; i++) cands.push(pool[Math.floor(S.rng() * pool.length)].i);
    var to = cands[0];
    for (i = 1; i < k; i++) if (D.PROG[cands[i]] > D.PROG[to]) to = cands[i];
    var from = st.pos; st.pos = to;
    ev.push({ t: 'teleport', who: who, sid: st.id, from: from, to: to, cands: cands });
    var mob = S.mobs[st.pos];
    if (mob && mob.alive && !fightMob(S, who, st, mob, ev)) return;
    land(S, who, st, ev, 0);
  }
  function takeTurn(S, sid, decisions) {
    var ev = [], who = S.turn, me = S.players[who];
    S.fightNo = 0; S.askNo = 0; S.decisions = decisions || {};
    S.turnCount++;
    if (S.turnCount > C.TURN_CAP) { S.winner = -1; ev.push({ t: 'draw' }); return ev; }
    ev.push({ t: 'turn', who: who });
    var ph = phaseOf(S); if (C.TIME_ON && ph !== S.phase) { S.phase = ph; ev.push({ t: 'phase', phase: ph }); }
    if (C.TIME_ATTR) S.mapAttr = ph;
    if (oppGang(S, who, 'assassin')) {                                       // 사이버 암살단: 가장 앞선 말을 쉬게 한다
      var lead = null; usableStacks(me).forEach(function (s) { if (!lead || D.PROG[s.pos] > D.PROG[lead.pos]) lead = s; });
      if (lead) { lead.skip = 1; ev.push({ t: 'gangFreeze', who: foeGangAt(S, who, 'assassin'), victim: who, sid: lead.id, tile: lead.pos }); }
    }
    var ready = usableStacks(me), resting = me.stacks.filter(function (s) { return s.skip > 0; });
    if (!ready.length) {
      resting.forEach(function (s) { s.skip--; });
      ev.push({ t: 'skip', who: who });
    } else {
      var st = sid != null ? findStack(me, sid) : null;
      if (!st || st.skip > 0) st = ready[0];
      st.refuse = null;
      if (me.ai) st = autoPlan(S, who, st, ev);
      var moved = true;
      if (stuckOf(st)) {                                                   // 만조: 내 차례에 주사위 2개가 같은 눈이어야 탈출, 3번 못 나오면 4번째 차례부터 자유
        if (st.tide >= C.TIDE_TRIES) { st.tide = null; ev.push({ t: 'tideFree', who: who, sid: st.id }); }
        else {
          var td = roll(S.rng, 2), okT = td[0] === td[1];
          if (okT) st.tide = null; else st.tide++;
          ev.push({ t: 'tideTry', who: who, sid: st.id, dice: td, ok: okT, n: st.tide });
          if (!okT) { moved = false; resting.forEach(function (s) { if (s !== st) s.skip--; }); }
        }
      }
      if (moved && me.fx.tele) {
        me.fx.tele = 0; resting.forEach(function (s) { if (s !== st) s.skip--; });
        doTeleport(S, who, st, ev);
        if (S.winner === null) mergeIfMet(S, who, st, ev);
      } else if (moved) {
      var kind = durOn(me, 'arma') ? 1 : moveDiceKind(st);
      var bias = me.fx.bias || 0; me.fx.bias = 0;
      var dice = rollMove(S.rng, kind, bias), advUsed = me.fx.moveAdv;
      if (advUsed) { var d2 = rollMove(S.rng, kind, bias); if (sum(d2) > sum(dice)) dice = d2; }    // 홍의장군: 두 번 굴려 높은 쪽
      var mdn = durN(me, 'moveDie');
      for (var mi = 0; mi < mdn; mi++) dice = dice.concat([1 + Math.floor(S.rng() * 6)]);       // 이동 주사위 추가(팀 전체)
      var bonus = moveBonus(S, st), charm = me.fx.moveBonus + durN(me, 'move');
      if (me.fx.jet) { charm += me.fx.jet - sum(dice); me.fx.jet = 0; }          // 제트 부스터: 이번 이동은 3~12칸으로 확정
      me.fx.moveAdv = false; me.fx.moveBonus = 0;
      var gm = oppGang(S, who, 'yongyeok') ? C.GANG_MOVE : 0;                              // 용역깡패: 이동 -2
      var dbl = (dice.length === 2 && dice[0] === dice[1]) ? C.DOUBLE_BONUS : 0;                // 이동 주사위 2개가 같은 눈이면 +2칸
      var veh = 0;
      if (me.vehicle && me.vehicle.turns > 0) { var vd = kind === 2 ? 1 + Math.floor(S.rng() * 4) : 1 + Math.floor(S.rng() * 6); dice = dice.concat([vd]); veh = vd; me.vehicle.turns--; if (me.vehicle.turns <= 0) { ev.push({ t: 'vehicleEnd', who: who }); me.vehicle = null; } }
      var tm = phaseOf(S) === 'morning' ? C.MORNING_MOVE : 0;
      var total = Math.max(1, sum(dice) + bonus + charm - gm + tm + dbl);
      ev.push({ t: 'roll', who: who, sid: st.id, dice: dice, kind: kind, bonus: bonus, charm: charm, gang: gm, adv: advUsed, total: total, veh: veh || 0, time: tm, dbl: dbl, bias: bias });
      if (advUsed || charm) handEv(S, who, ev);
      resting.forEach(function (s) { if (s !== st) s.skip--; });                          // 쉬던 말은 이번 턴으로 쉼이 끝난다
      advance(S, who, st, total, ev, 0);
      if (S.winner === null) mergeIfMet(S, who, st, ev);
      }
      if (me.fx.trap && S.winner === null && !me.trap && st.pos > 0 && st.pos !== D.GOAL) {
        me.trap = { pos: st.pos, turns: C.TRAP_TURNS }; me.fx.trap = 0; ev.push({ t: 'trapSet', who: who, tile: st.pos });
      }
      st.willMerge = false;
    }
    for (var dk in me.dur) if (me.dur[dk].t > 0) me.dur[dk].t--;       // 지속 효과는 내 차례가 끝날 때마다 한 턴씩 줄어든다
    if (me.curse) { me.curse.t--; if (me.curse.t <= 0) me.curse = null; }
    if (S.truce > 0) { S.truce--; if (S.truce <= 0) ev.push({ t: 'truceEnd' }); }
    for (var hid in me.cd) if (me.cd[hid] > 0) me.cd[hid]--;           // 능력 재사용 대기 감소
    var gow = (who + nP(S) - 1) % nP(S);                                     // 갱단·함정은 주인 바로 다음 순서 차례가 끝날 때마다 한 턴씩 줄어든다(한 바퀴에 한 번)
    var og = S.players[gow].gang;
    if (og && S.winner === null) { og.turns--; if (og.turns <= 0) { ev.push({ t: 'gangEnd', who: gow, k: og.k, pos: og.pos }); S.players[gow].gang = null; } }
    var ot = S.players[gow].trap;
    if (ot && S.winner === null) { ot.turns--; if (ot.turns <= 0) { ev.push({ t: 'trapEnd', who: gow, pos: ot.pos }); S.players[gow].trap = null; } }
    handEv(S, gow, ev);
    handEv(S, who, ev);
    if (S.winner === null) S.turn = (S.turn + 1) % nP(S);
    ev.push({ t: 'end', next: S.turn });
    return ev;
  }

  // ───────── 능력/카드 사용 (내 차례, 주사위를 굴리기 전) ─────────
  function canAct(S, who) { return S.winner === null && S.turn === who && usableStacks(S.players[who]).length > 0; }
  function useAbility(S, who, hid) {
    var p = S.players[who];
    if (!canAct(S, who) || p.cd[hid] === undefined || p.cd[hid] > 0) return null;
    var ev = [], fx = p.fx;
    var ab = D.ABILITIES[hid], a = ab && ab.fx;
    if (!a) return null;
    if (a.k === 'atkDie') fx.atkDie += a.n;
    else if (a.k === 'bonus') fx.nextBonus += a.n;
    else if (a.k === 'moveAdv') fx.moveAdv = true;
    else if (a.k === 'adv') fx.adv = true;
    else if (a.k === 'move') fx.moveBonus += a.n;
    else if (a.k === 'foe') fx.foeMinus += a.n;
    else if (a.k === 'guard') fx.guard += a.n;
    else if (a.k === 'defDie') fx.defDie += a.n;
    else if (a.k === 'tele') fx.tele = 1;
    else if (a.k === 'buffAtk') p.dur.atk = { n: a.n, t: a.t };
    else if (a.k === 'buffDef') p.dur.def = { n: a.n, t: a.t };
    else if (a.k === 'buffInt') p.dur.int = { n: a.n, t: a.t };
    else if (a.k === 'moveBuff') p.dur.move = { n: a.n, t: a.t };
    else if (a.k === 'charge') p.dur.charge = { n: 1, t: a.t };
    else if (a.k === 'dieA') p.dur.dieA = { n: a.n, t: a.t };
    else if (a.k === 'dieD') p.dur.dieD = { n: a.n, t: a.t };
    else if (a.k === 'moveDie') p.dur.moveDie = { n: a.n, t: a.t };
    else if (a.k === 'fixA') p.dur.fixA = { n: 1, t: a.t };
    else if (a.k === 'fixD') p.dur.fixD = { n: 1, t: a.t };
    else if (a.k === 'gs') p.dur.gs = { n: 1, t: a.t };
    else if (a.k === 'free') fx.jet = a.n;
    else if (a.k === 'peace') { if (S.truce > 0) return null; S.truce = C.PIGEON_TURNS; }
    else if (a.k === 'ring') { if ((p.ringN || 0) >= C.RING_MAX) return null; p.ringN = (p.ringN || 0) + a.n; }
    else if (a.k === 'heal' && C.HP_ON) { if (p.hp >= C.HP_MAX) return null; heal(S, who, a.n, ev); }
    else return null;
    if (a.k === 'tele') { p.tpen = p.tpen || {}; p.tpen[hid] = 1; }
    p.cd[hid] = a.k === 'tele' ? C.TELE_CD : (a.cd || C.ABILITY_CD);
    ev.push({ t: 'ability', who: who, hero: hid });
    handEv(S, who, ev);
    return ev;
  }
  // 좌표 보정기: 앞뒤 d칸(1~6)으로 확정 이동할 수 있는 칸인가
  function coordTarget(S, who, st, d, wing) {
    if (!d || (wing ? (d < 1 || d > C.WING_RANGE) : Math.abs(d) > C.COORD_RANGE)) return -1;
    var cur = D.MAP[st.pos]; if (cur.blk >= 0) return -1;
    var to = d > 0 ? walk(st.pos, d) : backPos(st.pos, -d);
    if (to === st.pos || to === 0) return -1;
    var t = D.MAP[to]; if (t.blk >= 0 || t.type === 'fork' || t.type === 'boss') return -1;
    var m = S.mobs[to]; if (m && m.alive) return -1;
    if (foeStackAt(S, who, to)) return -1;
    return to;
  }
  function anyCdP(pl) { for (var h in pl.cd) if (pl.cd[h] > 0) return true; return false; }
  function useCard(S, who, idx, arg) {
    var fj = foeIdx(S, who), p = S.players[who], opp = S.players[fj];
    if (!canAct(S, who) || idx < 0 || idx >= p.cards.length || p.cards[idx] === 'reroll' || p.cards[idx] === 'selfdestruct') return null;     // 거위발·자폭은 전투 시작 때만
    var cid = p.cards[idx];
    if (cid === 'trap' && (p.trap || p.fx.trap)) return null;
    var cst = null, cto = -1;
    if (cid === 'coord' || cid === 'jet') {
      cst = arg && arg.sid != null ? findStack(p, arg.sid) : null;
      if (!cst || stuckOf(cst)) return null;
      cto = coordTarget(S, who, cst, arg.d, cid === 'jet'); if (cto < 0) return null;
    }
    var anyCd = function (pl) { for (var h in pl.cd) if (pl.cd[h] > 0) return true; return false; };
    if ((cid === 'powder' || cid === 'ration') && !anyCd(p)) return null;
    if (cid === 'twin' && (p.ringN || 0) >= C.RING_MAX_ITEM) return null;
    var id = p.cards.splice(idx, 1)[0], ev = [], fx = p.fx;
    ev.push({ t: 'card', who: who, foe: fj, card: id });
    var adjCd = function (pl, dv) { for (var h in pl.cd) pl.cd[h] = Math.max(0, pl.cd[h] + dv); };
    var others = function (dv) { S.players.forEach(function (pl, ix) { if (ix !== who) adjCd(pl, dv); }); handEv(S, fj, ev); };
    if (id === 'charm') p.dur.moveDie = { n: 1, t: 3 };                       // 여신의 신발: 3턴간 이동 주사위 1개 추가
    else if (id === 'ration') adjCd(p, -2);                                  // 어빌리티 +50%
    else if (id === 'powder') adjCd(p, -1);                                  // 어빌리티 +25%
    else if (id === 'shield') others(1);                                     // 어빌리티 -25%
    else if (id === 'counter') others(2);                                    // 어빌리티 -50%
    else if (id === 'atkdie') fx.atkDie += 1;
    else if (id === 'defdie') fx.defDie += 1;
    else if (id === 'trap') fx.trap = 1;
    else if (id === 'twin') p.ringN = (p.ringN || 0) + 1;                    // 지혜의 반지: 게임이 끝날 때까지 판정 +1
    else if (id === 'odd' || id === 'even') opp.curse = { par: id === 'odd' ? 1 : 0, t: C.CURSE_TURNS };
    else if (id === 'rollback') p.dur.rollback = { n: 1, t: C.ROLLBACK_TURNS };
    else if (id === 'swap') fx.swap = true;
    else if (id === 'truce') S.truce = C.PIGEON_TURNS;
    else if (id === 'format') { S.players.forEach(function (pl, ix) { pl.dur.arma = { n: 1, t: ix === who ? 3 : 2 }; }); handEv(S, fj, ev); }     // 아마게돈
    else if (id === 'coord' || id === 'jet') {
      var cfrom = cst.pos; cst.pos = cto;
      ev.push({ t: 'coord', who: who, sid: cst.id, from: cfrom, to: cto });
      if (cto === D.GOAL) { S.winner = who; ev.push({ t: 'win', who: who }); }
      else { land(S, who, cst, ev, 0); if (S.winner === null) mergeIfMet(S, who, cst, ev); }
    }
    handEv(S, who, ev);
    return ev;
  }
  function allFoeStacks(S, who) { var r = []; for (var k = 1; k < nP(S); k++) { var j = (who + k) % nP(S); S.players[j].stacks.forEach(function (o) { r.push({ st: o, j: j }); }); } return r; }
  function behind0(S, who, st) { var b = false; allFoeStacks(S, who).forEach(function (f) { var d = D.PROG[st.pos] - D.PROG[f.st.pos]; if (d > 0 && d <= 14) b = true; }); return b; }
  // 몹/상대가 말 앞쪽 가까이에 있는가 (AI 판단용)
  function foeAhead(S, who, st, range) {
    var fs = allFoeStacks(S, who), k, j;
    for (k = 1; k <= range; k++) {
      var wq = walk(st.pos, k), m = S.mobs[wq];
      if (wq !== st.pos && m && m.alive) return true;
      for (j = 0; j < fs.length; j++) if (fs[j].st.pos === st.pos + k) return true;
    }
    return false;
  }
  // ───────── AI: 플레이어와 같은 방식으로 말을 쪼개고 합치고 고른다 ─────────
  // 후보(말 선택 + 선택적으로 영웅 1명 분리)마다 "이번 이동의 기대 가치"를 어림 계산해서 가장 좋은 쪽을 고른다.
  // 실제 주사위는 건드리지 않는 순수 어림셈이라 결과(rng)에 영향이 없다.
  function erf(x) {
    var sg = x < 0 ? -1 : 1; x = Math.abs(x);
    var t = 1 / (1 + 0.3275911 * x);
    var y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
    return sg * y;
  }
  function pWin(muA, vA, muD, vD) { return 0.5 * (1 + erf((muA - muD - 0.5) / (Math.sqrt(vA + vD) || 1) / Math.SQRT2)); }   // 공격 > 방어(동점은 방어 승)
  function estSide(S, p, st, kind) {
    var main = kind === 'atk' ? atkHero(st) : defHero(st), sup = supHero(st);
    var n = kind === 'atk' ? main.stats.atk + p.fx.atkDie : main.stats.def + p.fx.defDie;
    var s = supportOf(S, sup, kind) + durN(p, 'int');
    return { mu: 3.5 * n + s + attrBonus(S.mapAttr, main, kind) + (p.buff || 0) + (p.ringN || 0) + durN(p, kind) + (kind === 'atk' && durOn(p, 'charge') ? C.CHARGE_ATK : 0) + p.fx.nextBonus + p.fx.fightPlus, v: n * 35 / 12 };
  }
  function moveDist(kind) {
    var d = {}, a, b;
    if (kind === 2) { for (a = 1; a <= 4; a++) for (b = 1; b <= 4; b++) { var k2 = a + b + (a === b ? C.DOUBLE_BONUS : 0); d[k2] = (d[k2] || 0) + 1 / 16; } }
    else for (a = 1; a <= 6; a++) d[a] = 1 / 6;
    return d;
  }
  var AIW = { hp: 0.7, kill: 1.5, push: 4, merge: 15, coh: 3, splitCost: 3, threat: 2.2 };
  function tileValue(S, who, q, mover) {                      // 칸에 멈춰 섰을 때의 대략적인 가치
    var t = D.MAP[q], p = S.players[who];
    switch (t.type) {
      case 'supply': return S.taken[q] ? 0 : 2.5 + (C.HP_ON && p.hp < 8 ? 1 : 0);
      case 'treasure': return S.taken[q] ? 0 : 5;
      case 'drum': return 1;
      case 'parcel': return C.PARCEL_STEPS;
      case 'special': {
        if (t.sk === 'stall') return S.taken[q] ? 0 : 2.5;
        if (t.sk === 'tide') return -4;
        if (t.sk === 'transfer') return t.pair != null && D.PROG[t.pair] > D.PROG[q] ? D.PROG[t.pair] - D.PROG[q] : 0;
        if (t.sk === 'manhole') { var ms = manholesOf(t), av = 0; ms.forEach(function (m) { av += D.PROG[m.i]; }); return ms.length ? Math.max(0, (av / ms.length - D.PROG[q]) * 0.6) : 0; }
        return 0;
      }
      case 'gang': { var gp = S.players[who]; return !gp.gang && gp.credits + sellValue(gp) >= D.GANGS[t.gk].price ? 2 : 0; }
      case 'clover': return 1.5;
      case 'spade': return -1.5;
      case 'bless': return 2 * Math.max(0, C.HAND_MAX - p.cards.length);
      case 'curse': return -2.5 * p.cards.length;
      case 'ambush': return -4;
      case 'cliff': return -C.CLIFF_BACK;
      case 'warp': case 'exit': return t.alt != null ? 0.5 * (t.to - q) + 0.5 * 6 : (t.to - q);
      default: return 0;
    }
  }
  function mobWin(S, p, M, mob) {
    var a = estSide(S, p, M, 'atk');
    return pWin(a.mu, a.v, mob.dice * 3.5 + mob.bonus - mob.wear - p.fx.foeMinus, mob.dice * 35 / 12);
  }
  // M: 움직일 (가상) 말 {heroes,pos}, others: 그 밖의 내 말들
  function evalMove(S, who, M, others) {
    var p = S.players[who], fsAll = allFoeStacks(S, who), dist = moveDist(moveDiceKind(M)), bonus = moveBonus(S, M), val = 0, expPos = 0, t, i, k;
    for (var key in dist) {
      var T = Math.max(1, +key + bonus), pr = dist[key], v = null, q = M.pos;
      for (i = 1; i <= T; i++) {
        q = walk(M.pos, i);
        if (q === D.GOAL) { v = 100 - i; break; }
        var tgm = oppGang(S, who, 'turret');
        if (tgm && tgm.pos === q) { v = i - C.GANG_TURRET_BACK - 1; expPos += pr * (D.PROG[q] - C.GANG_TURRET_BACK); break; }      // 포탑에 걸린다
        if ((C.PASS_FIGHT || D.MAP[q].type === 'arena') && i < T && q > 0) {
          var hit = null, hitP = null; for (k = 0; k < fsAll.length; k++) if (fsAll[k].st.pos === q) { hit = fsAll[k].st; hitP = S.players[fsAll[k].j]; }
          if (hit) { var a0 = estSide(S, p, M, 'atk'), d0 = estSide(S, hitP, hit, 'def'), w0 = pWin(a0.mu, a0.v, d0.mu, d0.v); v = i + w0 * 4 - (1 - w0) * 7; expPos += pr * D.PROG[q]; break; }
        }
        var trm = foeTrapAt(S, who, q) >= 0 ? { pos: q } : null;
        if (trm && trm.pos === q) { v = i - 12; expPos += pr * (D.PROG[q] - 10); break; }      // 함정에 걸린다
        var mob = S.mobs[q];
        if (mob && mob.alive) {
          var pw = mobWin(S, p, M, mob);
          v = pw * (T + AIW.kill) + (1 - pw) * (i - AIW.push - (C.HP_ON ? mob.hpLoss * AIW.hp : 0));
          expPos += pr * (pw * D.PROG[walk(M.pos, T)] + (1 - pw) * (D.PROG[q] - 3));
          break;
        }
      }
      if (v === null) {
        q = walk(M.pos, T); v = T + tileValue(S, who, q, M);
        expPos += pr * D.PROG[q];
        for (k = 0; k < others.length; k++) if (others[k].pos === q) v += AIW.merge;           // 합류
        for (k = 0; k < fsAll.length; k++) if (fsAll[k].st.pos === q && q > 0) {         // 상대 말 위에 멈추면 대결
          var a = estSide(S, p, M, 'atk'), d = estSide(S, S.players[fsAll[k].j], fsAll[k].st, 'def'), w = pWin(a.mu, a.v, d.mu, d.v);
          v += w * 4 - (1 - w) * 7;
        }
        // 멈춘 자리 바로 앞에 몹이 있으면 다음 판 준비 상태도 점수에 반영
        for (i = 1; i <= 6; i++) { var q2 = walk(q, i), m2 = S.mobs[q2]; if (q2 !== q && q2 !== D.GOAL && m2 && m2.alive) { v -= (1 - mobWin(S, p, M, m2)) * AIW.threat; break; } }
      }
      val += pr * v;
    }
    if (others.length) {                                                      // 말들이 너무 흩어지지 않게
      var g = 0; others.forEach(function (o) { g += Math.abs(D.PROG[o.pos] - expPos); });
      val -= AIW.coh * g / others.length;
    }
    return val;
  }

  function stuckAdj(X, v) { if (!stuckOf(X)) return v; var pe = X.tide >= C.TIDE_TRIES ? 1 : 1 / 6; return v * pe - (1 - pe) * 2; }
  function chooseStack(S, who, st) {
    var p = S.players[who], best = null, bv = -1e9;
    function consider(c) { if (c.v > bv) { bv = c.v; best = c; } }
    usableStacks(p).forEach(function (X) {
      var rest = p.stacks.filter(function (o) { return o !== X; });
      consider({ v: stuckAdj(X, evalMove(S, who, X, rest)), X: X, split: null });
      if (X.heroes.length > 1) X.heroes.forEach(function (h) {
        var keep = X.heroes.filter(function (x) { return x !== h; });
        var lone = { heroes: [h], pos: X.pos }, grp = { heroes: keep, pos: X.pos };
        consider({ v: evalMove(S, who, lone, rest.concat([grp])) - AIW.splitCost, X: X, split: h, lone: true });
        consider({ v: evalMove(S, who, grp, rest.concat([lone])) - AIW.splitCost, X: X, split: h, lone: false });
      });
    });
    return best;
  }

  function autoPlan(S, who, st, ev) {
    var p = S.players[who], e, mode = p.mode || 'smart';
    if (S.splitBot) {                                                        // 테스트용: 무작위로 파티를 풀고 합친다
      if (S.rng() < 0.25 && st.heroes.length > 1) {
        var hid = st.heroes[Math.floor(S.rng() * st.heroes.length)], sp = splitOff(S, who, st.id, hid);
        if (sp) { ev.push.apply(ev, sp); if (S.rng() < 0.5) st = findStack(p, sp[0].newSid); }
      }
    } else if (mode === 'smart') {
      var c = chooseStack(S, who, st);
      if (c) {
        st = c.X;
        if (c.split) {
          var sp2 = splitOff(S, who, c.X.id, c.split);
          if (sp2) { ev.push.apply(ev, sp2); if (c.lone) st = findStack(p, sp2[0].newSid); }
        }
      }
    }
    var inZone = D.MAP[st.pos].blk >= 0, near = !inZone && foeAhead(S, who, st, 9);
    // 갱단 거점이 곧 앞에 있고 아직 고용 중이 아니면 카드를 팔 수 있게 아껴 둔다(바로 눈앞에 적이 있을 때만 쓴다)
    var hold = false;
    if (!p.gang && !inZone) for (var gq = 1; gq <= 12; gq++) { var gt = D.MAP[walk(st.pos, gq)]; if (gt.type === 'gang' && p.credits + sellValue(p) < D.GANGS[gt.gk].price + 3) { hold = true; break; } }
    if (hold && near) near = foeAhead(S, who, st, 4);
    if (p.cards.indexOf('charm') >= 0 && !inZone && !hold && (p.cards.length >= 2 || p.gang)) {
      e = useCard(S, who, p.cards.indexOf('charm')); if (e) ev.push.apply(ev, e); }
    function ai1(c, cond) { var k = p.cards.indexOf(c); if (k >= 0 && cond) { var e9 = useCard(S, who, k); if (e9) ev.push.apply(ev, e9); } }
    var fPl = S.players[foeIdx(S, who)], oppLead = leadProg(fPl), myLead = leadProg(p);
    if (p.cards.indexOf('jet') >= 0 && !inZone && !hold && !near && (p.cards.length >= 2 || p.gang)) {
      for (var wd = C.WING_RANGE; wd >= 1; wd--) if (coordTarget(S, who, st, wd, true) >= 0) { var ew = useCard(S, who, p.cards.indexOf('jet'), { sid: st.id, d: wd }); if (ew) ev.push.apply(ev, ew); break; }
    }
    if (p.cards.indexOf('coord') >= 0 && !inZone && !hold && !near && p.cards.length >= 2) {
      for (var cd2 = C.COORD_RANGE; cd2 >= 1; cd2--) if (coordTarget(S, who, st, cd2) >= 0) { var ec = useCard(S, who, p.cards.indexOf('coord'), { sid: st.id, d: cd2 }); if (ec) { ev.push.apply(ev, ec); } break; }
    }
    ai1('twin', (p.ringN || 0) < C.RING_MAX_ITEM);
    ai1('odd', near && !fPl.curse && S.rng() < 0.5);
    ai1('even', near && !fPl.curse);
    ai1('rollback', near && !durOn(p, 'rollback'));
    ai1('swap', near && !p.fx.swap);
    var fReady = false; D.ABILITIES && fPl.party && ['atk', 'def', 'int'].forEach(function (r) { if (fPl.cd[fPl.party[r]] === 0) fReady = true; });
    ai1('counter', fReady && near);
    ai1('shield', fReady && near);
    ai1('ration', anyCdP(p)); ai1('powder', anyCdP(p));
    ai1('format', oppLead > myLead + 10);
    ai1('truce', !(S.truce > 0) && oppLead > myLead + 6 && behind0(S, who, st));
    var behind = false;
    behind = behind0(S, who, st);
    if (near) { var ka = p.cards.indexOf('atkdie'); if (ka >= 0) { var ea = useCard(S, who, ka); if (ea) ev.push.apply(ev, ea); } }
    if (behind) { var kd = p.cards.indexOf('defdie'); if (kd >= 0 && p.fx.defDie < 1) { var ed = useCard(S, who, kd); if (ed) ev.push.apply(ev, ed); } }
    if (behind && !p.trap && !p.fx.trap) { var kt = p.cards.indexOf('trap'); if (kt >= 0) { var et = useCard(S, who, kt); if (et) ev.push.apply(ev, et); } }
    ['atk', 'def', 'int'].forEach(function (r) {
      var hid2 = p.party[r];
      if (p.cd[hid2] > 0) return;
      var k2 = D.ABILITIES[hid2].fx.k;
      if (k2 === 'defDie') { if (behind && p.fx.defDie < 1) { var e4 = useAbility(S, who, hid2); if (e4) ev.push.apply(ev, e4); } return; }
      if (k2 === 'ring') { if ((p.ringN || 0) < C.RING_MAX) { var e6 = useAbility(S, who, hid2); if (e6) ev.push.apply(ev, e6); } return; }
      if (k2 === 'free') { if (!inZone) { var e8 = useAbility(S, who, hid2); if (e8) ev.push.apply(ev, e8); } return; }
      if (k2 === 'peace') { if (!(S.truce > 0) && oppLead > myLead + 6 && behind0(S, who, st)) { var e9 = useAbility(S, who, hid2); if (e9) ev.push.apply(ev, e9); } return; }
      if (k2 === 'buffAtk' || k2 === 'buffDef' || k2 === 'buffInt' || k2 === 'charge' || k2 === 'moveBuff' || k2 === 'dieA' || k2 === 'dieD' || k2 === 'moveDie' || k2 === 'fixA' || k2 === 'fixD' || k2 === 'gs') {
        var dk2 = { buffAtk: 'atk', buffDef: 'def', buffInt: 'int', charge: 'charge', moveBuff: 'move', dieA: 'dieA', dieD: 'dieD', moveDie: 'moveDie', fixA: 'fixA', fixD: 'fixD', gs: 'gs' }[k2];
        if (!durOn(p, dk2) && (k2 === 'moveBuff' || k2 === 'moveDie' ? !inZone : near || behind)) { var e7 = useAbility(S, who, hid2); if (e7) ev.push.apply(ev, e7); }
        return;
      }
      if (k2 === 'tele') {
        var rear = usableStacks(p).slice().sort(function (a, b) { return D.PROG[a.pos] - D.PROG[b.pos]; })[0], kk = rear ? Math.min(3, rear.heroes.length) : 0, gp = D.PROG[D.GOAL];
        if (!rear) return;
        var okT = kk === 1 ? D.PROG[rear.pos] < gp * 0.22 : D.PROG[rear.pos] < gp * kk / (kk + 1) - 6;
        if (okT && D.MAP[rear.pos].blk < 0 && !stuckOf(rear)) { var e5 = useAbility(S, who, hid2); if (e5) { ev.push.apply(ev, e5); st = rear; } }
        return;
      }
      if (k2 === 'move' || k2 === 'moveAdv' ? !inZone : (k2 === 'heal' && C.HP_ON ? p.hp <= 7 : near)) { var e3 = useAbility(S, who, hid2); if (e3) ev.push.apply(ev, e3); }
    });
    return st;
  }

  function coordTo(S, who, sid, d, wing) { var st = findStack(S.players[who], sid); return st && canAct(S, who) && !stuckOf(st) ? coordTarget(S, who, st, d, wing) : -1; }
  function coordOk(S, who, sid, d) { var st = findStack(S.players[who], sid); return !!st && canAct(S, who) && !stuckOf(st) && coordTarget(S, who, st, d) >= 0; }
  G.Rules = { AIW: AIW, coordOk: coordOk, coordTo: coordTo, phaseOf: phaseOf, useAbility: useAbility, useCard: useCard, splitOff: splitOff, usable: usable, createGame: createGame, takeTurn: takeTurn, snapshot: snapshot, restore: restore, mergeNow: mergeNow, refuseMerge: refuseMerge, mulberry32: mulberry32,
              moveDiceKind: moveDiceKind, findStack: findStack, stackInfo: stackInfo, AIW: AIW };
})(typeof globalThis !== 'undefined' ? globalThis : window);
