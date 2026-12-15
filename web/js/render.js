/* 보드 렌더러: 캔버스에 맵·말·몹을 그린다.
   게임 상태(S)가 아니라 '표시 상태(view)'를 그린다. 이벤트가 재생되는 속도에 맞춰 view가 바뀐다. */
(function (G) {
  'use strict';
  var D = G.DATA, TS = 96;

  function tileXY(i) { return G.MapGeo.posOf(i); }
  function lerpPos(p) { return G.MapGeo.posOf(p); }

  var FILL = {
    base: '#e8dcc0', start: '#c9c3b2', goal: '#e0b030', supply: '#cfe6b8', mob: '#f0c4b8', boss: '#e89a8a',
    drum: '#f3dc94', parcel: '#f3dc94', event: '#f3dc94', warp: '#f7c98b', ambush: '#c98a7c', cliff: '#c98a7c', flag: '#e8dcc0',
    clover: '#cfe6b8', bless: '#cfe6b8', spade: '#c98a7c', curse: '#c98a7c', arena: '#e89a8a'
  };
  var LABEL = {};   // 글자 라벨은 쓰지 않는다(소품 그림으로 대신)

  function Board(canvas, teamColors) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.WW = G.MapGeo.LW * G.MapGeo.SCALE; this.WH = G.MapGeo.LH * G.MapGeo.SCALE;   // 월드(지도 전체) 크기
    canvas.width = 768; canvas.height = 576;                                           // 화면(뷰포트) 크기
    this.zoom = 1.5;                                                                   // 확대 배율 (저해상도 기준 3배 = 정수배)
    this.cam = { x: 0, y: 0 }; this.follow = true; this.keys = {}; this.camInit = false;
    this.mini = document.getElementById('mini');
    this.bindInput();
    this.team = teamColors;
    this.view = null;
    this.disp = {};            // 말 표시 위치: 'who:sid' → 칸 번호(소수 가능)
    this.sel = null;           // 지금 차례/선택된 말 {who, sid}
    this.anims = [];
    this.floats = [];
    this.active = 0;
    this.pop = {};
    this.t0 = performance.now();
    var self = this;
    (function loop(now) { try { self.frame(now); } catch (err) { if (!self._warned) { self._warned = 1; try { console.warn('frame', err); } catch (x) {} } } requestAnimationFrame(loop); })(performance.now());
  }

  function K(who, sid) { return who + ':' + sid; }
  Board.prototype.setView = function (view) {
    this.view = view;
    this.dio = !!(G.Dio && G.Dio.on && G.Dio.ready);                         // 서울: 공중 보드
    this.WW = G.MapGeo.LW * G.MapGeo.SCALE; this.WH = G.MapGeo.LH * G.MapGeo.SCALE;
    this.zoom = this.dio ? 1.4 : 1.5;
    if (this.dio) { this.cv.width = 960; this.cv.height = 720; } else { this.cv.width = 768; this.cv.height = 576; }
    this.baseW = this.dio ? 960 : 768; this.fit();
    if (this.cv.id === 'board' && window.ResizeObserver && !this.ro) { var bs = this; this.ro = new ResizeObserver(function () { bs.fit(); }); this.ro.observe(this.cv.parentNode); }
    this.disp = {}; this.pop = {};
    var self = this;
    view.stacks.forEach(function (list, w) { list.forEach(function (st) { self.disp[K(w, st.id)] = st.pos; }); });
    this.sel = { who: 0, sid: view.stacks[0][0].id };
    this.anims = []; this.floats = []; this.tfx = [];
    this.follow = true; this.camInit = false; this.syncBtn && this.syncBtn();
  };
  Board.prototype.setPhase = function (ph) { if (G.Dio) G.Dio.setPhase(ph); };
  Board.prototype.setDisp = function (who, sid, pos) { this.disp[K(who, sid)] = pos; };
  Board.prototype.copyDisp = function (who, fromSid, toSid) { this.disp[K(who, toSid)] = this.disp[K(who, fromSid)]; };
  Board.prototype.dropDisp = function (who, sid) { delete this.disp[K(who, sid)]; };

  // 말을 index 위치 'to'까지 ms 동안 이동 (경로를 따라 보간)
  Board.prototype.moveTo = function (who, sid, to, ms) {
    var self = this, key = K(who, sid);
    return new Promise(function (res) {
      var from = self.disp[key], a = { key: key, who: who, sid: sid, from: from, to: to, ms: Math.max(1, ms), t: 0, res: res };
      var tf = D.MAP[Math.round(from)], tt = D.MAP[to];
      if (tf && tt && tf.blk !== tt.blk) { var h = G.MapGeo.hop(Math.round(from), to); a.from = h; a.to = h + 1; a.fin = to; }   // 본선↔갈래 사이는 곧은 선으로 건너뛴다
      self.anims.push(a);
    });
  };
  Board.prototype.teleport = function (who, sid, to) {
    var self = this, key = K(who, sid);
    this.pop[key] = 1;
    return new Promise(function (res) {
      setTimeout(function () { self.disp[key] = to; self.pop[key] = 1; res(); }, 160);
    });
  };
  Board.prototype.floatText = function (who, text, color, sid) {
    var key = K(who, sid != null ? sid : (this.sel && this.sel.who === who ? this.sel.sid : this.view.stacks[who][0].id));
    var p = lerpPos(this.disp[key] != null ? this.disp[key] : 0);
    this.floats.push({ x: p.x, y: p.y - 40, text: text, color: color || '#fff', age: 0 });
  };

  var STEPSFX = ['move_step', 'move_step_b', 'move_step_c'];
  Board.prototype.frame = function (now) {
    if (this.paused) { this.last = now; return; }          // 메뉴가 덮고 있는 동안은 그리지 않는다
    var dt = Math.min(50, now - (this.last || now)); this.last = now;
    var i;
    for (i = this.anims.length - 1; i >= 0; i--) {
      var a = this.anims[i];
      a.t += dt;
      var k = Math.min(1, a.t / a.ms);
      var e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      this.disp[a.key] = a.from + (a.to - a.from) * e;
      var si = Math.floor(this.disp[a.key] + 0.5); if (a.li == null) a.li = si;
      if (si !== a.li) { a.li = si; if (G.Sfx && G.Sfx.play) G.Sfx.play(STEPSFX[(this.stepN = (this.stepN || 0) + 1) % 3], 0.3); }          // 한 칸 지날 때마다 발소리(세 가지 번갈아)
      if (k >= 1) { this.disp[a.key] = a.fin != null ? a.fin : a.to; this.anims.splice(i, 1); a.res(); }
    }
    for (i = this.floats.length - 1; i >= 0; i--) {
      var f = this.floats[i]; f.age += dt; f.y -= dt * 0.035;
      if (f.age > 900) this.floats.splice(i, 1);
    }
    for (var pk in this.pop) this.pop[pk] = Math.max(0, this.pop[pk] - dt / 300);
    this.stepFx(dt);
    this.updateCam(dt);
    if (this.view) { this.draw(now); this.drawMini(now); }
  };

  Board.prototype.draw = function (now) {
    var ctx = this.ctx, v = this.view, i, t;
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.cv.width, this.cv.height);
    var Z = this.zoom;
    ctx.setTransform(Z, 0, 0, Z, Math.round(this.cv.width / 2 - this.cam.x * Z), Math.round(this.cv.height / 2 - this.cam.y * Z));

    // 바닥
    if (this.dio) { G.Dio.drawBack(ctx, now); G.Dio.drawMid(ctx, now); }
    else {
      var bg = G.Assets.get('bg_board');
      if (!this.terrain || this.terrainBg !== bg) { this.terrain = G.MapGeo.buildTerrain(bg); this.terrainBg = bg; }
      ctx.drawImage(this.terrain, 0, 0, this.WW, this.WH);
    }

    // 지름길 점선
    var warpTile = null;
    if (!this.dio) D.MAP.forEach(function (m) { if (m.type === 'warp') warpTile = m; });
    if (warpTile) {
      var a = tileXY(warpTile.i), b = tileXY(warpTile.to);
      ctx.strokeStyle = '#f7c98b'; ctx.lineWidth = 4; ctx.setLineDash([10, 9]);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo((a.x + b.x) / 2 + 60, (a.y + b.y) / 2, b.x, b.y); ctx.stroke();
      ctx.setLineDash([]);
    }

    // 타일 (공중 보드는 뒤쪽 칸부터 그린다)
    if (this.dio) { for (i = 0; i < G.Dio.order.length; i++) this.drawTile(ctx, D.MAP[G.Dio.order[i]], now); }
    else for (i = 0; i < D.MAP.length; i++) this.drawTile(ctx, D.MAP[i], now);

    this.drawGangs(ctx, now);
    this.drawMarkers(ctx, now);

    // 말: 같은 칸에 여럿이면 옆으로 벌려서 그리고, 위쪽부터 그린다
    var pieces = [];
    for (var w = 0; w < v.stacks.length; w++) v.stacks[w].forEach(function (st) { pieces.push({ who: w, st: st }); });
    var groups = {};
    pieces.forEach(function (pc) {
      var d = this.disp[K(pc.who, pc.st.id)], g = Math.round(d * 2);
      (groups[g] = groups[g] || []).push(pc);
    }, this);
    for (var gk in groups) {
      var gl = groups[gk];
      if (this.dio && gl.length > 2) {
        // 공중 보드: 3개 넘게 모이면 2줄로 쌓고(뒷줄·앞줄) 조금 작게 그려 타일 윗면 안에 들어오게 한다
        var tw = this.view.turn || 0;                                  // 내 차례인 쪽이 앞줄
        gl.sort(function (a, b) { return ((a.who === tw) - (b.who === tw)) || a.st.id - b.st.id; });
        var n = gl.length, rows = n > 3 ? 2 : 1, others = gl.filter(function (q) { return q.who !== tw; }).length, back = rows === 2 ? (others > 0 && others < n ? others : Math.ceil(n / 2)) : n, kk = n > 4 ? 0.66 : n > 3 ? 0.72 : 0.8;
        gl.forEach(function (pc, idx) {
          var r = idx < back ? 0 : 1, cnt = r === 0 ? back : n - back, ci = r === 0 ? idx : idx - back;
          pc.off = (ci - (cnt - 1) / 2) * 25 * (kk / 0.8 + 0.2) + (r ? 6 : 0); pc.offY = rows === 2 ? (r ? 9 : -8) : 0; pc.k = kk;
        });
      } else gl.forEach(function (pc, idx) { pc.off = (idx - (gl.length - 1) / 2) * (this.dio ? 30 : 34); pc.offY = 0; pc.k = 1; }, this);
    }
    pieces.sort(function (a, b) { return lerpPos(this.disp[K(a.who, a.st.id)]).y + (a.offY || 0) - lerpPos(this.disp[K(b.who, b.st.id)]).y - (b.offY || 0); }.bind(this));
    for (var oi = 0; oi < pieces.length; oi++) this.drawPiece(ctx, pieces[oi], now);
    this.drawTileFx(ctx);
    this.drawStackFx(ctx);
    this.drawFork(ctx, now);
    this.drawPick(ctx, now);

    // 떠오르는 글자
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = 'bold 26px sans-serif';
    for (i = 0; i < this.floats.length; i++) {
      var f = this.floats[i];
      ctx.globalAlpha = Math.max(0, 1 - f.age / 900);
      ctx.lineWidth = 5; ctx.strokeStyle = '#000'; ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;
  };

  // ── 육각 타일(2.5D 블록) ──
  // 판 시트(tile_hex_base): 0 기본 / 1 이로움 / 2 위험 / 3 이동·특수 / 4 시작·골 / 5 비밀구역. 64x60 (윗면 64x48 + 두께 12), 화면에 그대로(원본은 32x30의 2배 해상도).
  var HEXV = { base: 0, flag: 0, supply: 1, mob: 2, boss: 2, ambush: 2, cliff: 2, drum: 3, parcel: 3, event: 3, warp: 3, start: 4, goal: 4, treasure: 5, exit: 5, fork: 6, special: 3, clover: 1, bless: 1, spade: 2, curse: 2, arena: 2 };
  // 칸 위 소품(tile_p_<이름>.png, 32x40 · 보스만 40x48): [파일, 프레임 폭, 높이]
  var PROP = { start: ['tile_p_start', 64, 80], goal: ['tile_p_goal', 64, 80], supply: ['tile_p_supply', 64, 80], drum: ['tile_p_drum', 64, 80],
    parcel: ['tile_p_parcel', 64, 80], ambush: ['tile_p_ambush', 64, 80], cliff: ['tile_p_cliff', 64, 80], warp: ['tile_p_warp', 64, 80],
    event: ['tile_p_event', 64, 80], treasure: ['tile_p_treasure', 64, 80], exit: ['tile_p_exit', 64, 80], fork: ['tile_p_fork', 64, 80], gang_yongyeok: ['tile_p_gang_yongyeok', 128, 80, 0.7], gang_sniper: ['tile_p_gang_sniper', 128, 80, 0.7], gang_turret: ['tile_p_gang_turret', 128, 80, 0.7], gang_assassin: ['tile_p_gang_assassin', 128, 80, 0.7], mobC: ['tile_p_mob_c', 64, 80],
    mobB: ['tile_p_mob_b', 64, 80], clover: ['tile_p_clover', 64, 80], spade: ['tile_p_spade', 64, 80], bless: ['tile_p_bless', 64, 80], curse: ['tile_p_curse', 64, 80], arena: ['tile_p_arena', 64, 80], boss: ['tile_p_mob_boss', 80, 96] };
  var HX = 64, HY = 60, FACE = 24;        // 화면에서의 타일 크기(2배), 윗면 높이
  // 밟기 효과(fx_tile_<이름>.png): [프레임 폭, 높이, 프레임 수, 프레임당 ms]
  var FXS = { land: [64, 48, 5, 70], supply: [96, 112, 6, 90], drum: [128, 96, 6, 90], parcel: [128, 64, 6, 70], ambush: [96, 112, 6, 90], cliff: [128, 128, 8, 80],
    warp: [96, 112, 12, 70], event: [96, 112, 6, 90], flag: [128, 96, 6, 90], flag_mu: [128, 96, 6, 90], flag_chaek: [128, 96, 6, 90], flag_seong: [128, 96, 6, 90], flag_pung: [128, 96, 6, 90], attrchg_mu: [192, 192, 6, 90], attrchg_chaek: [192, 192, 6, 90], attrchg_seong: [192, 192, 6, 90], attrchg_pung: [192, 192, 6, 90], mob: [112, 96, 6, 90], boss: [144, 112, 8, 90], treasure: [96, 112, 8, 90],
    goal: [160, 128, 8, 100], trap_set: [96, 96, 8, 80], trap_hit: [96, 96, 8, 80], trap_end: [96, 96, 6, 90], vehicle_get: [96, 96, 8, 90], teleport_out: [96, 96, 8, 80], teleport_in: [96, 96, 8, 80], start: [96, 112, 8, 90], exit: [96, 112, 6, 90], visited: [64, 48, 4, 90],
    clover: [96, 112, 6, 90], spade: [96, 112, 6, 90], bless: [96, 112, 6, 90], curse: [96, 112, 6, 90], arena: [128, 96, 6, 90], seoul_special: [96, 96, 8, 90], tokyo_special: [96, 96, 8, 90], singapore_special: [96, 96, 8, 90], newyork_special: [96, 96, 8, 90], prague_special: [96, 96, 8, 90] };
  // 칸 번호 i의 '밟기 효과'를 재생한다. name은 FXS의 이름, opt.from/count로 프레임 일부만(전송의 출발/도착), opt.color로 흰색 효과에 색을 입힘
  function fxFile(n) { return n.indexOf('attrchg_') === 0 ? 'fx_attr_change_' + n.slice(8) : 'fx_tile_' + n; }
  Board.prototype.tileFx = function (name, tile, opt) {
    var d = FXS[name]; if (!d || !G.Assets.get(fxFile(name))) return;
    opt = opt || {};
    var f0 = opt.from || 0, cnt = opt.count || (d[2] - f0);
    this.tfx = this.tfx || [];
    this.tfx.push({ name: name, tile: tile, f0: f0, cnt: cnt, age: -(opt.delay || 0), color: opt.color || null });
  };
  Board.prototype.drawTileFx = function (ctx) {
    if (!this.tfx) return;
    for (var i = 0; i < this.tfx.length; i++) {
      var f = this.tfx[i], d = FXS[f.name], im = G.Assets.get(fxFile(f.name));
      if (!im || f.age < 0) continue;
      var fi = Math.floor(f.age / d[3]); if (fi >= f.cnt) continue;
      var p = tileXY(f.tile), src = im;
      if (f.color) src = this.tintOf(im, f.color);
      ctx.drawImage(src, (f.f0 + fi) * d[0], 0, d[0], d[1], Math.round(p.x - d[0] / 2), Math.round(p.y + 14 - d[1]), d[0], d[1]);
    }
  };
  // 말에 붙여 재생하는 스프라이트 이펙트(8프레임 가로 시트 등). file: 이미지 이름, opt: {fw, fh, n, ms, scale, dy}
  Board.prototype.stackFx = function (file, who, sid, opt) {
    if (!G.Assets.get(file)) return;
    opt = opt || {};
    this.sfx = this.sfx || [];
    this.sfx.push({ file: file, key: K(who, sid), fw: opt.fw || 192, fh: opt.fh || 192, n: opt.n || 8, ms: opt.ms || 85, scale: opt.scale || 1.1, dy: opt.dy == null ? -10 : opt.dy, age: -(opt.delay || 0) });
  };
  Board.prototype.drawStackFx = function (ctx) {
    if (!this.sfx) return;
    for (var i = 0; i < this.sfx.length; i++) {
      var f = this.sfx[i], im = G.Assets.get(f.file); if (!im || f.age < 0) continue;
      var fi = Math.floor(f.age / f.ms); if (fi >= f.n) continue;
      var d = this.disp[f.key]; if (d == null) continue;
      var p = lerpPos(d), w = f.fw * f.scale, h = f.fh * f.scale;
      ctx.drawImage(im, fi * f.fw, 0, f.fw, f.fh, Math.round(p.x - w / 2), Math.round(p.y + f.dy - h / 2), w, h);
    }
  };
  // 지속 기술 오라: 발밑에서 도는 고리(흰색 시트에 색을 입힘)
  var AURA = { atk: '#ff6a5a', def: '#5aa8ff', int: '#5fe09a', move: '#ffd84a', charge: '#ff9a3a' };
  Board.prototype.drawAura = function (ctx, who, x, y, pk, now) {
    var dur = this.view.dur && this.view.dur[who], im = G.Assets.get('fx_aura_loop'); if (!dur || !im) return;
    var k, idx = 0, fi = Math.floor(now / 110) % 8;
    for (k in AURA) if (dur[k] && dur[k].t > 0) {
      var src = this.tintOf(im, AURA[k]), sc = (0.62 + idx * 0.1) * pk;
      ctx.globalAlpha = 0.9;
      ctx.drawImage(src, fi * 192, 0, 192, 192, Math.round(x - 96 * sc), Math.round(y + 30 * pk - 96 * sc - idx * 3), 192 * sc, 192 * sc);
      ctx.globalAlpha = 1; idx++;
    }
  };
  Board.prototype.stepFx = function (dt) {
    if (this.sfx) for (var si = this.sfx.length - 1; si >= 0; si--) { var sf = this.sfx[si]; sf.age += dt; if (sf.age > sf.n * sf.ms + 50) this.sfx.splice(si, 1); }
    if (!this.tfx) return;
    for (var i = this.tfx.length - 1; i >= 0; i--) {
      var f = this.tfx[i]; f.age += dt;
      if (f.age > f.cnt * FXS[f.name][3] + 50) this.tfx.splice(i, 1);
    }
  };
  // PNG 애셋으로 육각 타일과 소품을 그린다. 애셋이 없으면 false(옛 사각 그림으로 대신)
  // 맵 영역의 가로세로 비율에 맞춰 캔버스 세로 크기를 정한다(좌우 검은 띠 방지). 가로 해상도는 고정
  Board.prototype.fit = function () {
    if (this.cv.id !== 'board' || !this.baseW) return;
    var r = this.cv.parentNode.getBoundingClientRect(); if (r.width < 50 || r.height < 50) return;
    var w = this.baseW, h = Math.round(Math.max(w * 0.5, Math.min(w * 1.0, w * r.height / r.width)));
    if (this.cv.width !== w || this.cv.height !== h) { this.cv.width = w; this.cv.height = h; }
  };
  Board.prototype.drawTilePng = function (ctx, tile, now) {
    if (this.dio) return G.Dio.drawTile(this, ctx, tile, now);
    var A = G.Assets, v = this.view, base = A.get('tile_hex_base');
    if (!base) return false;
    var p = tileXY(tile.i), type = tile.type, fl = Math.floor(now / 400), x = Math.round(p.x - HX / 2), y = Math.round(p.y - FACE);
    if ((type === 'mob' || type === 'boss') && !v.mobs[tile.i]) type = 'base';
    var taken = (type === 'supply' || type === 'treasure') && v.taken[tile.i];
    var bv = taken ? 0 : (HEXV[type] || 0);
    if (tile.blk >= 0 && type === 'base') bv = 5;
    ctx.imageSmoothingEnabled = true;
    ctx.fillStyle = 'rgba(60,50,40,0.20)'; ctx.beginPath(); ctx.ellipse(p.x + 4, p.y + 20, HX * 0.52, HY * 0.22, 0, 0, 6.283); ctx.fill();
    var gsheet = type === 'gang' ? A.get('tile_hex_gang') : null;
    if (gsheet) ctx.drawImage(gsheet, D.GANG_IDS.indexOf(tile.gk) * 64, 0, 64, 60, x, y, HX, HY);
    else ctx.drawImage(base, bv * 64, 0, 64, 60, x, y, HX, HY);
    // 현재 맵 속성과 같은 비콘은 속성색으로 반짝이는 육각 테두리
    if (type === 'flag' && v.mapAttr === tile.attr) {
      var ac = A.get('tile_hex_active');
      if (ac) {
        var tc = this.tintOf(ac, D.ATTRS[tile.attr].color), afi = Math.floor(now / 160) % 4;
        ctx.globalAlpha = 0.6 + 0.4 * Math.sin(now / 220);
        ctx.drawImage(tc, afi * 72, 0, 72, 68, Math.round(p.x - 36), Math.round(p.y - FACE - 4), 72, 68);
        ctx.globalAlpha = 1;
      }
    }
    // 소품: 글자 대신 그림으로 뜻을 전한다
    var key = null, fi = fl % 2;
    if (type === 'start' || type === 'goal' || type === 'drum' || type === 'parcel' || type === 'ambush' || type === 'cliff' || type === 'warp' || type === 'event' || type === 'exit' || type === 'fork' || type === 'clover' || type === 'spade' || type === 'bless' || type === 'curse' || type === 'arena') key = type;
    else if (type === 'supply' || type === 'treasure') { key = type; fi = taken ? 1 : 0; }
    else if (type === 'gang') key = 'gang_' + tile.gk;
    else if (type === 'mob') key = tile.mob === 'B' ? 'mobB' : 'mobC';
    else if (type === 'boss') key = 'boss';
    if (type === 'special') { key = 'special'; PROP.special = ['tile_p_' + D.MAPID + '_special', 64, 80]; }
    if (type === 'special') this.drawSpecialBase(ctx, tile, p, now);
    if (type === 'goal') fi = 0;
    if (key && PROP[key]) {
      var pr = PROP[key], im = A.get(pr[0]);
      if (im) {
        var frames = Math.floor(im.width / pr[1]); fi = Math.min(fi, frames - 1);
        if (type === 'boss') { ctx.fillStyle = 'rgba(224,176,48,0.28)'; ctx.beginPath(); ctx.ellipse(p.x, p.y + 6, 44 + 3 * Math.sin(now / 250), 22, 0, 0, 6.283); ctx.fill(); }
        var ps = pr[3] || 1; ctx.drawImage(im, fi * pr[1], 0, pr[1], pr[2], Math.round(p.x - pr[1] * ps / 2), Math.round(p.y + 14 - pr[2] * ps), pr[1] * ps, pr[2] * ps);
      }
    } else if (type === 'flag') {
      var fim = A.get('tile_flag_' + tile.attr);
      if (fim) { var fw0 = fim.width >= 96 ? 48 : fim.width; ctx.drawImage(fim, (fl % 2) * (fim.width > fw0 ? fw0 : 0), 0, fw0, fim.height, Math.round(p.x - fw0 / 2), Math.round(p.y + 16 - fim.height), fw0, fim.height); }
    }
    // 몹 등급: 글자 대신 점 개수(C=1, B=2, S=3 + 왕관)
    if ((type === 'mob' || type === 'boss') && v.mobs[tile.i]) {
      var gp = A.get('tile_grade_pips');
      if (gp) { var gi = type === 'boss' ? 2 : (D.MOB_TYPES[tile.mob].grade === 'B' ? 1 : 0); ctx.drawImage(gp, gi * 32, 0, 32, 16, Math.round(p.x + 6), Math.round(p.y + 6), 32, 16); }
    }
    return true;
  };

  // 도시 특수칸의 바닥 효과: 만조는 물, 환승은 색 고리와 짝 연결선
  Board.prototype.drawSpecialBase = function (ctx, tile, p, now) {
    var v = this.view, k = tile.sk;
    if (k === 'tide') {
      var stuck = false; for (var w = 0; w < v.stacks.length; w++) v.stacks[w].forEach(function (s) { if (s.tideAt === tile.i && s.pos === tile.i) stuck = true; });
      var a = (stuck ? 0.50 : 0.30) + 0.08 * Math.sin(now / 260);
      ctx.fillStyle = 'rgba(40,150,235,' + a + ')'; ctx.beginPath(); ctx.ellipse(p.x, p.y - 2, 31, 15, 0, 0, 6.283); ctx.fill();
      ctx.strokeStyle = 'rgba(190,240,255,' + (0.5 + 0.3 * Math.sin(now / 200)) + ')'; ctx.lineWidth = 2;
      for (var r = 0; r < 2; r++) { var q = ((now / 900 + r * 0.5) % 1); ctx.beginPath(); ctx.ellipse(p.x, p.y - 2, 8 + 22 * q, 4 + 10 * q, 0, 0, 6.283); ctx.globalAlpha = 1 - q; ctx.stroke(); ctx.globalAlpha = 1; }
    } else if (k === 'transfer') {
      var col = tile.col === 1 ? '#ff4fd8' : '#35e0ff';
      ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.globalAlpha = 0.65 + 0.3 * Math.sin(now / 250);
      ctx.beginPath(); ctx.ellipse(p.x, p.y - 2, 30, 14, 0, 0, 6.283); ctx.stroke(); ctx.globalAlpha = 1;
      if (tile.pair > tile.i) {
        var b = tileXY(tile.pair); ctx.setLineDash([8, 10]); ctx.lineDashOffset = -now / 40; ctx.strokeStyle = col; ctx.globalAlpha = 0.45; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(p.x, p.y - 2); ctx.quadraticCurveTo((p.x + b.x) / 2, Math.min(p.y, b.y) - 70, b.x, b.y - 2); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
      }
    }
  };

  // 고용 중인 갱단: 거점 칸 위에서 움직이는 모습 + 남은 턴 점. 내 갱단은 왼쪽, 상대 갱단은 오른쪽에 선다.
  Board.prototype.drawGangs = function (ctx, now) {
    var v = this.view, A = G.Assets; if (!v || !v.gang) return;
    for (var w = 0; w < 2; w++) {
      var g = v.gang[w]; if (!g) continue;
      var im = A.get('gang_active_' + g.k); if (!im) continue;
      var p = tileXY(g.pos), fi = Math.floor(now / 170) % 4, ox = w === 0 ? -42 : 42;
      var x = Math.round(p.x - 48 + ox), y = Math.round(p.y + 20 - 96);
      ctx.fillStyle = w === 0 ? 'rgba(80,200,255,0.30)' : 'rgba(255,90,120,0.30)';
      ctx.beginPath(); ctx.ellipse(p.x + ox, p.y + 12, 34, 13, 0, 0, 6.283); ctx.fill();
      ctx.drawImage(im, fi * 96, 0, 96, 96, x, y, 96, 96);
      var tn = A.get('ui_gang_turns');
      if (tn) for (var q = 0; q < D.CFG.GANG_TURNS; q++) ctx.drawImage(tn, q < g.turns ? 0 : 32, 0, 32, 32, Math.round(p.x + ox - 30 + q * 20), Math.round(p.y + 24), 20, 20);
    }
  };

  // 함정(내 것은 청록, 상대 것은 분홍 고리)과 드러난 탈 것 소품
  Board.prototype.drawMarkers = function (ctx, now) {
    var v = this.view, A = G.Assets; if (!v) return;
    if (v.vehShown && v.vehPos >= 0) { var vi = A.get('tile_p_vehicle'); if (vi) { var vp = tileXY(v.vehPos); ctx.drawImage(vi, Math.round(vp.x - 48), Math.round(vp.y + 16 - 60 + 2 * Math.sin(now / 300)), 96, 60); } }
    var vp2 = A.get('vehicle_piece');
    if (vp2) for (var vw = 0; vw < v.stacks.length; vw++) {
      if (!(v.vehAct && v.vehAct[vw] > 0)) continue;
      var vs = v.stacks[vw].filter(function (x) { return this.sel && this.sel.who === vw && x.id === this.sel.sid; }, this)[0] || v.stacks[vw][0]; if (!vs) continue;
      var dpos = this.disp[K(vw, vs.id)]; if (dpos == null) dpos = vs.pos;
      var pp = lerpPos(dpos); ctx.drawImage(vp2, Math.round(pp.x - 52), Math.round(pp.y + 16 - 52), 104, 52);
    }
    for (var w = 0; w < 2; w++) {
      var t = v.traps && v.traps[w]; if (!t) continue;
      var ti = A.get('tile_p_trap'), p = tileXY(t.pos), col = w === 0 ? '95,233,255' : '255,106,213';
      ctx.strokeStyle = 'rgba(' + col + ',' + (0.55 + 0.3 * Math.sin(now / 200)) + ')'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(p.x, p.y - 2, 30, 14, 0, 0, 6.283); ctx.stroke();
      if (ti) ctx.drawImage(ti, Math.round(p.x - 40), Math.round(p.y + 12 - 50), 80, 50);
      var tn = A.get('ui_gang_turns');
      if (tn) for (var q = 0; q < D.CFG.TRAP_TURNS; q++) ctx.drawImage(tn, q < t.turns ? 0 : 32, 0, 32, 32, Math.round(p.x - 30 + q * 20), Math.round(p.y + 24), 20, 20);
    }
  };

  Board.prototype.drawTile = function (ctx, tile, now) {
    if (this.drawTilePng(ctx, tile, now)) return;
    var v = this.view, p = tileXY(tile.i), s = TS - 26, x = p.x - s / 2, y = p.y - s / 2;
    var type = tile.type, fill = FILL[type] || FILL.base;
    var flagAttr = type === 'flag' ? tile.attr : null;
    if (type === 'mob' && !v.mobs[tile.i]) { type = 'base'; fill = FILL.base; }
    if (type === 'boss' && !v.mobs[tile.i]) { type = 'base'; fill = FILL.base; }
    if (type === 'supply' && v.taken[tile.i]) fill = FILL.base;

    ctx.fillStyle = '#1d150d';
    this.rr(ctx, x + 3, y + 5, s, s, 10); ctx.fill();
    ctx.fillStyle = fill;
    this.rr(ctx, x, y, s, s, 10); ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = '#2b2118'; this.rr(ctx, x, y, s, s, 10); ctx.stroke();

    // 현재 맵 속성과 같은 깃발은 반짝이는 테두리
    if (flagAttr && v.mapAttr === flagAttr) {
      var glow = 0.55 + 0.45 * Math.sin(now / 220);
      ctx.lineWidth = 5; ctx.strokeStyle = D.ATTRS[flagAttr].color; ctx.globalAlpha = glow;
      this.rr(ctx, x - 3, y - 3, s + 6, s + 6, 12); ctx.stroke(); ctx.globalAlpha = 1;
    }

    var S = G.Sprites;
    if (flagAttr) S.draw(ctx, 'flag_' + flagAttr, p.x, p.y, 4);
    else if (type === 'mob') S.draw(ctx, 'helmet', p.x, p.y, 4);
    else if (type === 'boss') {
      ctx.fillStyle = 'rgba(224,176,48,0.35)'; ctx.beginPath(); ctx.arc(p.x, p.y, 38 + 3 * Math.sin(now / 250), 0, 6.283); ctx.fill();
      S.draw(ctx, 'helmet', p.x, p.y, 5.5);
    }
    else if (type === 'supply') { if (v.taken[tile.i]) ctx.globalAlpha = 0.25; S.draw(ctx, 'supply', p.x, p.y, 4); ctx.globalAlpha = 1; }
    else if (type === 'drum') S.draw(ctx, 'drum', p.x, p.y, 4);
    else if (type === 'goal') S.draw(ctx, 'gate', p.x, p.y, 4.5);
    else if (LABEL[type]) {
      ctx.fillStyle = '#2b2118'; ctx.font = 'bold 22px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(LABEL[type], p.x, p.y);
    }
    // 몹 등급 표시
    if ((type === 'mob' || type === 'boss') && v.mobs[tile.i]) {
      var g = type === 'boss' ? 'S' : D.MOB_TYPES[tile.mob].grade;
      ctx.fillStyle = '#2b2118'; ctx.font = 'bold 18px sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      ctx.fillText(g, x + 6, y + 4);
    }
  };

  Board.prototype.drawPiece = function (ctx, pc, now) {
    var who = pc.who, st = pc.st, key = K(who, st.id), d = this.disp[key];
    var p = lerpPos(d), isSel = this.sel && this.sel.who === who && this.sel.sid === st.id;
    var bob = isSel ? Math.sin(now / 180) * 3 : 0;
    var moving = false;
    for (var ai = 0; ai < this.anims.length; ai++) if (this.anims[ai].key === key) moving = true;
    var hop = moving ? Math.abs(Math.sin((d % 1) * Math.PI)) * 16 : 0;   // 한 칸 갈 때마다 통통
    var x = p.x + pc.off, y = p.y + bob - 10 - hop + (pc.offY || 0), pk = pc.k || 1;
    var pop = this.pop[key] || 0;
    this.drawAura(ctx, who, x, y, pk, now);
    ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.beginPath(); ctx.ellipse(x, y + 30 * pk + hop, (24 - hop * 0.3) * pk, 8 * pk, 0, 0, 6.283); ctx.fill();
    var sc = (3.4 + pop * 1.2) * (this.dio ? 0.86 : 1) * pk, lead = st.heroes[0];
    var chip = G.Assets.get('hero_' + G.Assets.art(lead) + '_chip');
    var cs = 24 * 3.4 * (sc / 3.4) * (st.heroes.length === 1 ? 0.85 : 1), ch = cs * 28 / 24;
    var Y = Math.round(y + cs / 2 - 10 - ch);
    if (chip) {
      var walk = moving && G.Assets.get('hero_' + G.Assets.art(lead) + '_chip_walk');
      if (walk) chip = walk;
      var fi = walk ? Math.floor((d % 1) * 6) % 6 : moving ? 2 + Math.floor((d % 1) * 3) % 3 : (Math.floor(now / 380) % 2);
      ctx.imageSmoothingEnabled = true;
      var X = Math.round(x - cs / 2);
      // 팀 표시: 정교한 그림에 윤곽선을 두르면 지저분해서, 발밑에 팀 색 링을 깐다
      ctx.save(); ctx.globalAlpha = 0.9; ctx.lineWidth = 5; ctx.strokeStyle = this.team[who];
      ctx.beginPath(); ctx.ellipse(x, Y + ch - cs * 0.06, cs * 0.34, cs * 0.11, 0, 0, 6.283); ctx.stroke(); ctx.restore();
      ctx.drawImage(chip, fi * 48, 0, 48, 56, X, Y, cs, ch);
    }
    // 묶음 인원 표시
    if (st.heroes.length > 1) {
      ctx.fillStyle = this.team[who]; ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(x + cs * 0.36, Y + cs * 0.82, 13, 0, 6.283); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.font = 'bold 16px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(st.heroes.length, x + cs * 0.36, Y + cs * 0.82 + 1);
    }
    if (isSel) {                                        // 현재 차례/선택 표시: 머리 위 ▼
      var my = Y - 2 + Math.sin(now / 160) * 4;
      ctx.fillStyle = this.team[who]; ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(x - 10, my - 14); ctx.lineTo(x + 10, my - 14); ctx.lineTo(x, my + 2); ctx.closePath(); ctx.stroke(); ctx.fill();
    }
    if (st.skip > 0) {
      ctx.fillStyle = '#fff'; ctx.font = 'bold 18px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 4; ctx.strokeStyle = '#000'; ctx.strokeText('쉼', x, Y - 8); ctx.fillText('쉼', x, Y - 8);
    }
  };

  // ───────── 갈림길: 방향마다 화살표가 깜빡이고, 화살표를 눌러(또는 방향키) 길을 고른다 ─────────
  Board.prototype.askFork = function (e) {
    var self = this, p = tileXY(e.tile), labels = e.labels || ['정석길', '지름길'];
    var opts = e.to.map(function (to, k) {
      var q = tileXY(to), dx = q.x - p.x, dy = q.y - p.y, L = Math.hypot(dx, dy) || 1;
      return { to: to, ux: dx / L, uy: dy / L, x: p.x + dx / L * 58, y: p.y + dy / L * 58 - 14, label: labels[k], k: k, col: k === 0 ? '#5fe9ff' : '#ff6ad5' };
    });
    this.setFollow(true);
    return new Promise(function (res) { self.fork = { tile: e.tile, opts: opts, res: res, t0: performance.now() }; });
  };
  Board.prototype.pickFork = function (k) {
    var f = this.fork; if (!f) return; this.fork = null; f.res(f.opts[k].to);
  };
  Board.prototype.drawFork = function (ctx, now) {
    var f = this.fork; if (!f) return;
    var blink = 0.55 + 0.45 * Math.sin(now / 150), pulse = 1 + 0.12 * Math.sin(now / 150);
    f.opts.forEach(function (o) {
      var ang = Math.atan2(o.uy, o.ux), im = G.Assets.get(o.k === 0 ? 'arrow_fork_main' : 'arrow_fork_alt');
      ctx.save(); ctx.translate(o.x, o.y); ctx.globalAlpha = blink; ctx.shadowColor = o.col; ctx.shadowBlur = 18;
      ctx.rotate(ang); ctx.scale(pulse, pulse);
      if (im) ctx.drawImage(im, -36, -36, 72, 72);
      else { ctx.fillStyle = o.col; ctx.strokeStyle = '#0b0e1a'; ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.beginPath(); ctx.moveTo(-18, -13); ctx.lineTo(2, -13); ctx.lineTo(2, -24); ctx.lineTo(26, 0); ctx.lineTo(2, 24); ctx.lineTo(2, 13); ctx.lineTo(-18, 13); ctx.closePath(); ctx.stroke(); ctx.fill(); }
      ctx.restore();
      ctx.save(); ctx.globalAlpha = 1; ctx.font = 'bold 18px "Sebang Gothic", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 5; ctx.strokeStyle = '#0b0e1a'; ctx.fillStyle = '#fff';
      ctx.strokeText(o.label, o.x, o.y + 32); ctx.fillText(o.label, o.x, o.y + 32);
      ctx.restore();
    });
  };
  // 칸 고르기: tiles=[{i, d}] 칸을 하얗게 빛내고, 누른 칸의 {i,d}(취소는 null)로 약속을 푼다
  Board.prototype.pickTile = function (tiles) {
    var self = this; this.endPick(null);
    return new Promise(function (res) { self.pickTiles = { tiles: tiles, res: res }; });
  };
  Board.prototype.endPick = function (t) { var p = this.pickTiles; if (!p) return; this.pickTiles = null; p.res(t); };
  Board.prototype.drawPick = function (ctx, now) {
    var pk = this.pickTiles; if (!pk) return;
    var pulse = 0.6 + 0.4 * Math.sin(now / 200), s = TS - 14, self = this;
    pk.tiles.forEach(function (t) {
      var p = tileXY(t.i), cy0 = p.y + 6, rx = 47, ry = 29;
      function hex() { ctx.beginPath(); for (var q = 0; q < 6; q++) { var a = q * Math.PI / 3, px = p.x + Math.cos(a) * rx, py = cy0 + Math.sin(a) * ry; if (q) ctx.lineTo(px, py); else ctx.moveTo(px, py); } ctx.closePath(); }
      ctx.save(); ctx.shadowColor = '#fff'; ctx.shadowBlur = 14 + 10 * pulse; ctx.strokeStyle = '#fff'; ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.globalAlpha = 0.65 + 0.35 * pulse;
      hex(); ctx.stroke(); ctx.shadowBlur = 0; ctx.fillStyle = 'rgba(255,255,255,.16)'; hex(); ctx.fill();
      ctx.globalAlpha = 1; ctx.font = 'bold 16px "Sebang Gothic", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      var lb = (t.d > 0 ? '앞 ' : '뒤 ') + Math.abs(t.d); ctx.lineWidth = 5; ctx.strokeStyle = '#0b0e1a'; ctx.fillStyle = '#fff';
      ctx.strokeText(lb, p.x, cy0 + ry + 14); ctx.fillText(lb, p.x, cy0 + ry + 14);
      ctx.restore();
    });
  };
  Board.prototype.forkKey = function (key) {
    var f = this.fork; if (!f) return false;
    var vx = key === 'ArrowRight' ? 1 : key === 'ArrowLeft' ? -1 : 0, vy = key === 'ArrowDown' ? 1 : key === 'ArrowUp' ? -1 : 0;
    if (!vx && !vy) return false;
    var best = 0, bd = -9;
    f.opts.forEach(function (o, k) { var d = o.ux * vx + o.uy * vy; if (d > bd) { bd = d; best = k; } });
    this.pickFork(best); return true;
  };

  // ───────── 카메라 ─────────
  Board.prototype.clampCam = function () {
    var hw = this.cv.width / 2 / this.zoom, hh = this.cv.height / 2 / this.zoom;
    this.cam.x = Math.max(hw, Math.min(this.WW - hw, this.cam.x));
    this.cam.y = Math.max(hh, Math.min(this.WH - hh, this.cam.y));
  };
  Board.prototype.followTarget = function () {
    var i, key = null;
    for (i = 0; i < this.anims.length; i++) key = this.anims[i].key;      // 움직이는 말이 있으면 그 말을 따라간다
    if (key === null && this.sel) key = K(this.sel.who, this.sel.sid);
    var d = this.disp[key]; if (d == null) d = 0;
    return lerpPos(d);
  };
  Board.prototype.updateCam = function (dt) {
    var ae = document.activeElement, typing = ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA');
    if (typing) this.keys = {};                                            // 글자를 치는 중에는 눌린 방향키 기록을 비운다(채팅 등)
    var k = this.keys, sp = 520 * dt / 1000 / this.zoom * 1.5, mx = (k.ArrowRight || k.d ? 1 : 0) - (k.ArrowLeft || k.a ? 1 : 0), my = (k.ArrowDown || k.s ? 1 : 0) - (k.ArrowUp || k.w ? 1 : 0);
    if (!this.view) return;
    if (!this.camInit) { var p0 = this.followTarget(); this.cam.x = p0.x; this.cam.y = p0.y; this.camInit = true; }
    if (mx || my) { this.cam.x += mx * sp; this.cam.y += my * sp; this.setFollow(false); }
    else if (this.follow) {
      var t = this.followTarget(), f = 1 - Math.pow(0.0025, dt / 1000);   // 부드럽게 따라붙기
      this.cam.x += (t.x - this.cam.x) * f; this.cam.y += (t.y - this.cam.y) * f;
    }
    this.clampCam();
  };
  Board.prototype.setFollow = function (on) {
    this.follow = on;
    var b = document.getElementById('btnCam'); if (b) b.textContent = '시점 따라가기: ' + (on ? '켬' : '끔');
  };
  Board.prototype.syncBtn = function () { this.setFollow(this.follow); };
  function nk(k) { return k.length === 1 ? k.toLowerCase() : k; }          // Shift 를 눌러 'W' 로 바뀌어도 같은 키로 본다
  Board.prototype.bindInput = function () {
    var self = this, cv = this.cv, drag = null;
    window.addEventListener('keydown', function (e) {
      if (self.fork) { if (self.forkKey(e.key)) e.preventDefault(); return; }
      if (/^(ArrowLeft|ArrowRight|ArrowUp|ArrowDown)$/.test(e.key) || /^[wasd]$/.test(e.key)) {
        if (document.getElementById('select') && !document.getElementById('select').classList.contains('hidden')) return;
        self.keys[nk(e.key)] = true; e.preventDefault();
      } else if (e.key === 'c' || e.key === 'C') { self.setFollow(true); }
    });
    window.addEventListener('keyup', function (e) { delete self.keys[nk(e.key)]; });
    window.addEventListener('focusin', function () { self.keys = {}; });
    window.addEventListener('blur', function () { self.keys = {}; });
    cv.addEventListener('pointerdown', function (e) {
      if (self.fork) {
        var r0 = cv.getBoundingClientRect(), sc0 = Math.min(r0.width / cv.width, r0.height / cv.height);
        var wx = self.cam.x + ((e.clientX - r0.left - (r0.width - cv.width * sc0) / 2) / sc0 - cv.width / 2) / self.zoom, wy = self.cam.y + ((e.clientY - r0.top - (r0.height - cv.height * sc0) / 2) / sc0 - cv.height / 2) / self.zoom;
        var hit = -1, hd = 56; self.fork.opts.forEach(function (o, k) { var d = Math.hypot(o.x - wx, o.y - wy); if (d < hd) { hd = d; hit = k; } });
        if (hit >= 0) { self.pickFork(hit); return; }
      }
      drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: false }; cv.setPointerCapture(e.pointerId); });
    cv.addEventListener('pointermove', function (e) {
      if (!drag) return;
      if (!drag.moved) { if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 10) return; drag.moved = true; cv.classList.add('drag'); }     // 손가락이 살짝 떨리는 정도로는 시점 따라가기가 꺼지지 않는다
      var r = cv.getBoundingClientRect(), sc = Math.min(r.width / cv.width, r.height / cv.height);
      self.cam.x -= (e.clientX - drag.x) / sc / self.zoom; self.cam.y -= (e.clientY - drag.y) / sc / self.zoom;
      drag.x = e.clientX; drag.y = e.clientY; self.setFollow(false); self.clampCam();
    });
    var up = function (e) {
      var d = drag; drag = null; cv.classList.remove('drag');
      if (d && !d.moved && e && e.type === 'pointerup' && self.pickTiles) {            // 칸 고르기(좌표 보정기): 하이라이트된 칸을 누르면 그 칸으로
        var r0 = cv.getBoundingClientRect(), sc0 = Math.min(r0.width / cv.width, r0.height / cv.height);
        var wx = self.cam.x + ((e.clientX - r0.left - (r0.width - cv.width * sc0) / 2) / sc0 - cv.width / 2) / self.zoom, wy = self.cam.y + ((e.clientY - r0.top - (r0.height - cv.height * sc0) / 2) / sc0 - cv.height / 2) / self.zoom;
        var best = null, bd = 70; self.pickTiles.tiles.forEach(function (t) { var p = tileXY(t.i), dd = Math.hypot(p.x - wx, p.y - wy); if (dd < bd) { bd = dd; best = t; } });
        if (best) self.endPick(best);
      }
    };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    // 미니맵: 누르거나 끌면 그 위치로 시점 이동
    var mm = this.mini, mdrag = false;
    var jump = function (e) {
      var r = mm.getBoundingClientRect();
      self.cam.x = (e.clientX - r.left) / r.width * self.WW; self.cam.y = (e.clientY - r.top) / r.height * self.WH;
      self.setFollow(false); self.clampCam();
    };
    mm.addEventListener('pointerdown', function (e) { mdrag = true; mm.setPointerCapture(e.pointerId); jump(e); });
    mm.addEventListener('pointermove', function (e) { if (mdrag) jump(e); });
    mm.addEventListener('pointerup', function () { mdrag = false; });
  };

  // ───────── 미니맵 ─────────
  Board.prototype.drawMini = function (now) {
    var mm = this.mini; if (!mm) return;
    var c = mm.getContext('2d'), v = this.view, sx = mm.width / this.WW, sy = mm.height / this.WH, i;
    c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
    if (this.dio) G.Dio.drawMini(c, mm.width, mm.height);
    else if (this.terrain) c.drawImage(this.terrain, 0, 0, mm.width, mm.height);
    // 길
    c.strokeStyle = '#8a7a5e'; c.lineWidth = 2;
    G.MapGeo.roads().forEach(function (rd, ri) {
      c.strokeStyle = ri === 0 ? '#8a7a5e' : '#e0b3ff'; c.beginPath();
      rd.forEach(function (q, k) { if (k === 0) c.moveTo(q[0] * G.MapGeo.SCALE * sx, q[1] * G.MapGeo.SCALE * sy); else c.lineTo(q[0] * G.MapGeo.SCALE * sx, q[1] * G.MapGeo.SCALE * sy); });
      c.stroke();
    });
    // 칸 점: 깃발/몹/보스/보급 등 의미 있는 칸만 색으로
    var seenMax = D.MAP.length - 1;
    for (i = 0; i <= seenMax; i++) {
      var t = D.MAP[i], col = null, r = 2;
      if (t.type === 'flag') col = D.ATTRS[t.attr].color;
      else if ((t.type === 'mob') && v.mobs[i]) col = '#ff8576';
      else if (t.type === 'boss' && v.mobs[i]) { col = '#ffd23f'; r = 4; }
      else if (t.type === 'supply' && !v.taken[i]) col = '#8fe08a';
      else if (t.type === 'goal') { col = '#fff'; r = 4; }
      else if (t.type === 'fork') { col = '#ffe14a'; r = 3.5; }
      else if (t.type === 'treasure' && !v.taken[i]) col = '#ffd23f';
      if (!col) continue;
      var p = tileXY(i); c.fillStyle = col; c.strokeStyle = '#1b130b'; c.lineWidth = 1;
      c.beginPath(); c.arc(p.x * sx, p.y * sy, r, 0, 6.283); c.fill(); c.stroke();
    }
    // 말
    for (var who = 0; who < this.view.stacks.length; who++) {
      this.view.stacks[who].forEach(function (st) {
        var dk = this.disp[K(who, st.id)], pp = lerpPos(dk == null ? st.pos : dk), isSel = this.sel && this.sel.who === who && this.sel.sid === st.id;
        c.fillStyle = this.team[who]; c.strokeStyle = '#fff'; c.lineWidth = 2;
        c.beginPath(); c.arc(pp.x * sx, pp.y * sy, 4 + st.heroes.length + (isSel ? 1.5 * Math.sin(now / 200) + 1 : 0), 0, 6.283); c.fill(); c.stroke();
      }, this);
    }
    // 현재 보이는 범위
    var vw = this.cv.width / this.zoom * sx, vh = this.cv.height / this.zoom * sy;
    c.strokeStyle = '#fff'; c.lineWidth = 2; c.strokeRect(Math.round(this.cam.x * sx - vw / 2) + 0.5, Math.round(this.cam.y * sy - vh / 2) + 0.5, Math.round(vw), Math.round(vh));
  };

  Board.prototype.tintOf = function (img, color) {
    this.tints = this.tints || {};
    var k = img.src + color;
    if (!this.tints[k]) {
      var c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      var x = c.getContext('2d'); x.drawImage(img, 0, 0);
      x.globalCompositeOperation = 'source-atop'; x.fillStyle = color; x.fillRect(0, 0, c.width, c.height);
      this.tints[k] = c;
    }
    return this.tints[k];
  };

  Board.prototype.rr = function (ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  };

  G.Board = Board;
})(window);
