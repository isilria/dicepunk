/* 메인 메뉴 배경: 서울 공중 보드 위에서 AI 두 편이 알아서 한 판을 계속 진행한다.
   - 실제 규칙(Rules.takeTurn)을 그대로 돌리고, 나온 이벤트 중 눈에 보이는 것만 가볍게 재생한다(전투 화면·말풍선·소리 없음).
   - 한 판이 끝나면 새 영웅으로 다시 시작한다. 게임을 시작하면 stop()으로 멈춘다. */
(function (G) {
  'use strict';
  var D = G.DATA, R = G.Rules, AIM = G.AI;
  var MB = { on: false };
  var board = null, S = null, view = null, run = 0, cv = null, TEAMC = ['#4a9be8', '#e0564a'], inited = false;
  var ZOOM = 0.75, CW = 960, CH = 720;
  var lastTile = [0, 0];

  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function vst(who, sid) { var l = view.stacks[who]; for (var i = 0; i < l.length; i++) if (l[i].id === sid) return l[i]; return null; }
  function makeView() {
    var mobs = {}; for (var k in S.mobs) mobs[k] = true;
    return { stacks: S.players.map(function (p) { return p.stacks.map(function (s) { return { id: s.id, heroes: s.heroes.slice(), pos: s.pos, skip: s.skip, tideAt: null }; }); }),
             hp: [S.players[0].hp, S.players[1].hp], turn: 0, mapAttr: null, mobs: mobs, taken: {}, buff: [0, 0], secretSeen: false,
             cards: [[], []], cd: [{}, {}], fx: [{}, {}], credits: [0, 0], gang: [null, null], traps: [null, null], vehPos: -1, vehShown: false, vehAct: [0, 0] };
  }


  // ── 만나서 싸우면: 먼지구름이 일면서 말들이 가려지고 투닥투닥, 별·세모·네모 같은 알록달록 도형이 튄다 ──
  var dusts = [], SHCOL = ['#ff6b9a', '#ffd23f', '#4cd9c0', '#6bb8ff', '#b58cff', '#ff9f43', '#7be06a'], WORDS = ['퍽!', '쾅!', '탁!', '팡!', '콰당!'];
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function startDust(tile, big) {
    var p0 = G.MapGeo.posOf(tile); if (!p0) return;
    var sc = big ? 2.1 : 1.5, d = { x: p0.x, y: p0.y - 14, t0: performance.now(), dur: big ? 1750 : 1200, sc: sc, puffs: [], shapes: [], words: [], nextShape: 0, nextWord: 0, hits: 0 };
    for (var i = 0; i < 16; i++) d.puffs.push({ a: rnd(0, 6.283), o: rnd(4, 30) * sc, r: rnd(15, 28) * sc, sp: rnd(-3, 3), ph: rnd(0, 6.283), tone: Math.random() });
    dusts.push(d);
    G.Sfx.play('atk_swing', 0.5);
    [180, 420, 640, 900, 1150].forEach(function (ms, k) { if (k < (big ? 5 : 3)) setTimeout(function () { if (MB.on) G.Sfx.play(k % 2 ? 'atk_hit' : 'hit_big', 0.45); }, ms); });
  }
  function burst(d, n, now) {
    for (var i = 0; i < n; i++) {
      var a = rnd(-3.1, 0.1), v = rnd(90, 230) * d.sc;
      d.shapes.push({ x: d.x + rnd(-14, 14), y: d.y + rnd(-10, 10), vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40, rot: rnd(0, 6.283), vr: rnd(-8, 8), sz: rnd(6, 12) * (0.8 + d.sc * 0.3), kind: Math.floor(rnd(0, 5)), col: SHCOL[Math.floor(rnd(0, SHCOL.length))], born: now, life: rnd(650, 1050) });
    }
  }
  function drawShape(c, k, sz) {
    c.beginPath();
    if (k === 0) { for (var i = 0; i < 10; i++) { var r = i % 2 ? sz * 0.45 : sz, an = -1.5708 + i * 0.6283; c.lineTo(Math.cos(an) * r, Math.sin(an) * r); } c.closePath(); }       // 별
    else if (k === 1) { c.moveTo(0, -sz); c.lineTo(sz * 0.9, sz * 0.7); c.lineTo(-sz * 0.9, sz * 0.7); c.closePath(); }                                                  // 세모
    else if (k === 2) { c.rect(-sz * 0.8, -sz * 0.8, sz * 1.6, sz * 1.6); }                                                                                                 // 네모
    else if (k === 3) { c.arc(0, 0, sz * 0.8, 0, 6.283); }                                                                                                                  // 동그라미
    else { c.moveTo(0, -sz); c.lineTo(sz * 0.8, 0); c.lineTo(0, sz); c.lineTo(-sz * 0.8, 0); c.closePath(); }                                                              // 마름모
    c.fill(); c.stroke();
  }
  function drawDust(ctx, now) {
    if (!dusts.length) return;
    for (var di = dusts.length - 1; di >= 0; di--) {
      var d = dusts[di], age = now - d.t0, k = age / d.dur;
      if (k >= 1.15 && !d.shapes.length) { dusts.splice(di, 1); continue; }
      if (k < 0.85 && age >= d.nextShape) { burst(d, 3, now); d.nextShape = age + 130; }
      if (k < 0.8 && age >= d.nextWord) { d.words.push({ t: WORDS[Math.floor(rnd(0, WORDS.length))], x: d.x + rnd(-34, 34), y: d.y + rnd(-46, -22), born: now, rot: rnd(-0.4, 0.4), col: SHCOL[Math.floor(rnd(0, SHCOL.length))] }); d.nextWord = age + 360; }
      // 먼지구름: 갑자기 커졌다가 흔들리며 유지, 끝에서 걷힌다
      var env = k < 0.12 ? k / 0.12 : k < 0.7 ? 1 : Math.max(0, 1 - (k - 0.7) / 0.3), t = age / 1000;
      if (env > 0) {
        ctx.save();
        for (var i = 0; i < d.puffs.length; i++) {
          var pf = d.puffs[i], an = pf.a + t * pf.sp, ox = Math.cos(an) * pf.o + Math.sin(t * 9 + pf.ph) * 3, oy = Math.sin(an) * pf.o * 0.6 + Math.cos(t * 11 + pf.ph) * 2.5;
          var rr = pf.r * (0.55 + 0.45 * Math.min(1, k / 0.16)) * (0.92 + 0.08 * Math.sin(t * 14 + pf.ph)), cx = d.x + ox, cy = d.y + oy;
          var g = ctx.createRadialGradient(cx - rr * 0.25, cy - rr * 0.3, rr * 0.1, cx, cy, rr);
          g.addColorStop(0, 'rgba(255,248,232,' + (0.97 * env) + ')'); g.addColorStop(0.7, 'rgba(226,210,184,' + (0.93 * env) + ')'); g.addColorStop(1, 'rgba(190,170,145,' + (0.0) + ')');
          ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, rr, 0, 6.283); ctx.fill();
        }
        ctx.restore();
      }
      // 튀는 도형
      for (var si = d.shapes.length - 1; si >= 0; si--) {
        var sh = d.shapes[si], sa = now - sh.born;
        if (sa > sh.life) { d.shapes.splice(si, 1); continue; }
        var ts = sa / 1000, px = sh.x + sh.vx * ts, py = sh.y + sh.vy * ts + 420 * ts * ts, fade = sa > sh.life - 250 ? (sh.life - sa) / 250 : 1;
        ctx.save(); ctx.translate(px, py); ctx.rotate(sh.rot + sh.vr * ts); ctx.globalAlpha = Math.max(0, fade);
        ctx.fillStyle = sh.col; ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 2.2; ctx.lineJoin = 'round'; drawShape(ctx, sh.kind, sh.sz); ctx.restore();
      }
      // 퍽! 쾅! 글자
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (var wi = d.words.length - 1; wi >= 0; wi--) {
        var w = d.words[wi], wa = now - w.born; if (wa > 650) { d.words.splice(wi, 1); continue; }
        var pop = wa < 120 ? 0.5 + wa / 120 * 0.9 : 1.4 - Math.min(0.4, (wa - 120) / 1200);
        ctx.save(); ctx.translate(w.x, w.y - wa * 0.03); ctx.rotate(w.rot); ctx.scale(pop, pop); ctx.globalAlpha = wa > 450 ? Math.max(0, (650 - wa) / 200) : 1;
        ctx.font = 'bold 24px sans-serif'; ctx.lineWidth = 6; ctx.strokeStyle = '#3b2a55'; ctx.lineJoin = 'round'; ctx.strokeText(w.t, 0, 0); ctx.fillStyle = w.col; ctx.fillText(w.t, 0, 0); ctx.restore();
      }
    }
  }

  MB.init = function (parent, Board, teamColors) {
    if (inited) return; inited = true;
    TEAMC = teamColors || TEAMC;
    cv = document.createElement('canvas'); cv.id = 'menuCv'; cv.width = CW; cv.height = CH;
    parent.insertBefore(cv, parent.firstChild);
    board = new Board(cv, TEAMC);
    // 메뉴 배경용으로 조정: 조작 없음, 미니맵 없음, 카메라는 말을 느리게 따라간다
    var baseDraw = Board.prototype.draw; board.draw = function (now) { baseDraw.call(this, now); drawDust(this.ctx, now); };
    board.mini = null; board.setFollow = function (on) { this.follow = on; }; board.syncBtn = function () {};
    var baseFrame = Board.prototype.frame;
    board.frame = function (now) { if (!MB.on) { this.last = now; return; } baseFrame.call(this, now); };
    board.updateCam = function (dt) {
      if (!this.view) return;
      var t = this.followTarget(), tx = t.x - 90, ty = t.y - 10;
      if (!this.camInit) { this.cam.x = tx; this.cam.y = ty; this.camInit = true; }
      var f = 1 - Math.pow(0.35, dt / 1000);
      this.cam.x += (tx - this.cam.x) * f; this.cam.y += (ty - this.cam.y) * f;
      this.clampCam();
    };
  };

  async function play(e) {
    var who = e.who, st;
    switch (e.t) {
      case 'turn': view.turn = who; break;
      case 'phase': view.mapAttr = e.phase; if (e.tile != null) board.tileFx('flag', e.tile); board.setPhase(e.phase); break;
      case 'roll': board.sel = { who: who, sid: e.sid }; board.floatText(who, '🎲 ' + e.total, '#fff', e.sid); await sleep(520); break;
      case 'step': st = vst(who, e.sid); if (st) st.pos = e.to; await board.moveTo(who, e.sid, e.to, 250); board.tileFx('land', Math.round(e.to)); lastTile[who] = Math.round(e.to); break;
      case 'fight': {
        var ftile = e.tile != null ? e.tile : lastTile[who];
        if (e.kind === 'mob') { var ft = D.MAP[lastTile[who]]; board.tileFx(ft && ft.type === 'boss' ? 'boss' : 'mob', lastTile[who]); }
        startDust(ftile, e.kind !== 'mob');
        await sleep(e.kind === 'mob' ? 1000 : 1600);
        var win = e.kind === 'mob' ? e.win : e.winner === who;
        board.floatText(who, win ? '승!' : '패', win ? '#7fe08a' : '#ff7b6b'); await sleep(700); break;
      }
      case 'mobdown': delete view.mobs[e.tile]; break;
      case 'push': st = vst(who, e.sid); if (st) st.pos = e.to; if (e.reason === 'rout') await board.teleport(who, e.sid, e.to); else { if (e.reason === 'cliff') board.tileFx('cliff', e.from); await board.moveTo(who, e.sid, e.to, 500); } break;
      case 'warp':
        board.tileFx('warp', e.from, { from: 0, count: 6 }); await sleep(300);
        st = vst(who, e.sid); if (st) st.pos = e.to; await board.teleport(who, e.sid, e.to); board.tileFx('warp', e.to, { from: 6, count: 6 }); await sleep(300); break;
      case 'teleport':
        board.tileFx('teleport_out', e.from); await sleep(400);
        st = vst(who, e.sid); if (st) st.pos = e.to; await board.teleport(who, e.sid, e.to); board.tileFx('teleport_in', e.to); lastTile[who] = e.to; await sleep(400); break;
      case 'respawn': st = vst(who, e.sid); if (st) st.pos = 0; if (D.MAP[e.from].blk >= 0) await board.teleport(who, e.sid, 0); else await board.moveTo(who, e.sid, 0, 700); break;
      case 'treasure': board.tileFx('treasure', e.tile); view.taken[e.tile] = true; break;
      case 'supply': board.tileFx('supply', e.tile); view.taken[e.tile] = true; break;
      case 'split': st = vst(who, e.sid); if (st) { st.heroes = e.heroes.slice(); view.stacks[who].push({ id: e.newSid, heroes: [e.hero], pos: e.pos, skip: st.skip }); board.copyDisp(who, e.sid, e.newSid); } break;
      case 'merge': { var into = vst(who, e.into); if (into) into.heroes = e.heroes.slice(); view.stacks[who] = view.stacks[who].filter(function (x) { return x.id !== e.sid; }); board.dropDisp(who, e.sid); break; }
      default: break;
    }
  }

  async function playGames(tok) {
    while (MB.on && tok === run) {
      var seed = (Date.now() & 0x7fffffff) || 1, B = D.CFG.BUDGET_DEFAULT;
      S = R.createGame(AIM.aiParty(R.mulberry32(seed ^ 0x1234567), B), AIM.aiParty(R.mulberry32(seed ^ 0x7654321), B), seed, [true, true]);
      var rd0 = 0; if (D.CFG.TIME_ON) { rd0 = Math.floor(Math.random() * D.CFG.TIME_PERIOD); S.turnCount = rd0 * D.CFG.TIME_TURNS + 1; }     // 시간대도 매번 다르게 시작
      view = makeView(); lastTile = [0, 0];
      board.setView(view);
      board.cv.width = CW; board.cv.height = CH; board.zoom = ZOOM; board.follow = true; board.camInit = false;
      if (G.Dio && G.Dio.on) { G.Dio.phase = D.CFG.TIME_ON ? D.CFG.TIME_PHASES[rd0 % D.CFG.TIME_PERIOD] : 'night'; G.Dio.from = null; }
      var guard = 0;
      while (MB.on && tok === run && S.winner === null && guard++ < 400) {
        var ev = R.takeTurn(S);
        for (var i = 0; i < ev.length && MB.on && tok === run; i++) await play(ev[i]);
        await sleep(450);
      }
      await sleep(1800);
    }
  }

  MB.start = async function () {
    if (!inited || MB.on) return;
    MB.on = true; var tok = ++run;
    try {
      var open = (D.CFG.OPEN_MAPS && D.CFG.OPEN_MAPS.length) ? D.CFG.OPEN_MAPS : ['seoul'], city = open[Math.floor(Math.random() * open.length)];   // 메인화면 배경은 열린 도시 중 매번 랜덤
      D.useMap(city); G.MapGeo.setCity(city); if (board) board.terrain = null;
      await G.Dio.enter(city);
      await G.Assets.ensure(G.Assets.themeFiles(city)); G.Assets.useTheme(city);
      D.MOB_TYPES.C.name = D.THEMES[city].mobs.C; D.MOB_TYPES.B.name = D.THEMES[city].mobs.B; D.MOB_TYPES.BOSS.name = D.THEMES[city].mobs.S;
    } catch (err) { MB.on = false; return; }
    if (tok !== run || !MB.on) return;
    cv.classList.add('live');
    playGames(tok);
  };
  MB.stop = function () { MB.on = false; run++; if (cv) cv.classList.remove('live'); };
  MB._view = function () { return view; }; MB._dust = startDust; MB._dusts = dusts;
  G.MenuBg = MB;
})(window);
