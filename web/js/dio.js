/* 서울 공중 보드(디오라마): 타일이 건물 옥상 높이에 떠서 지붕 사이를 지나간다.
   - 칸 좌표는 격자(gx,gy)를 비스듬한 시점으로 투영한 것 (땅 가로축 오른쪽 아래 약 19도, 세로축 왼쪽 아래 약 37도)
   - 건물은 길 격자의 블록 안에 자동으로 세운다. 타일을 가리는 자리는 피한다(타일은 항상 건물 위에 그려지므로 그림이 맞는다)
   - 배경·건물은 시간대(아침/노을/밤)마다 한 번씩 미리 그려 두고, 시간대가 바뀌면 스르륵 겹쳐 바꾼다
   - 실안개 띠, 굴뚝 증기, 떠다니는 비행선은 매 프레임 가볍게 그린다
   서울만 이 방식이다. 다른 도시는 옛 평면 지도 방식 그대로(지금은 잠금). */
(function (G) {
  'use strict';
  var D = G.DATA;
  var TK = 0.6, KS = 85, BS = 0.85, X0 = 667, Y0 = 1010, HH = 300, TS = 0.5, WW = 1920, WH = 1440;
  var PHASES = ['morning', 'dusk', 'night'];
  var TINT_B = { morning: [1, 1, 1], dusk: [1, 0.86, 0.82], night: [0.55, 0.6, 0.92] };      // 건물
  var TINT_T = { morning: [1, 1, 1], dusk: [1, 0.95, 0.92], night: [0.85, 0.87, 1] };        // 타일
  var TINT_F = { morning: [1, 1, 1], dusk: [1, 0.86, 0.8], night: [0.55, 0.62, 0.95] };      // 안개·증기·비행선
  var MIST_COL = { morning: 'rgba(236,244,252,', dusk: 'rgba(250,214,206,', night: 'rgba(70,78,132,' };
  var GLOW = { morning: 0.07, dusk: 0.16, night: 0.28 };

  function P(gx, gy, z) { return { x: X0 + 0.94 * KS * gx - 0.62 * KS * gy, y: Y0 + 0.33 * KS * gx + 0.46 * KS * gy - (z || 0) }; }
  // 길(칸 번호 순서의 중간 꺾임 점). 4칸 짜리 샛길은 갈림길~합류 사이를 아래쪽으로 불룩하게 돈다
  var WAY = [[0, 9], [5, 9], [5, 6], [2, 6], [2, 3], [8, 3], [8, 7], [12, 7], [12, 3], [14, 3], [14, 0], [9, 0], [4, 0]];

  var BLD = ['hanok', 'boiler', 'clock', 'stack', 'dock', 'namsan', 'hanok2', 'shop1', 'shop2', 'mid2', 'tall2', 'hut', 'stall'];
  var WEIGHT = { hanok: 1.6, hanok2: 1.4, boiler: 1.8, shop1: 2.2, shop2: 2.0, mid2: 1.6, tall2: 1.0, hut: 1.6, stall: 1.2, clock: 0.9, stack: 0.7, dock: 1.4 };
  // 굴뚝 입구 위치(원본 그림 픽셀). 증기를 여기서 피워 올린다
  var CHIM = { hanok: [[140, 14]], boiler: [[89, 9]], shop1: [[89, 12]], shop2: [[90, 10]], mid2: [[73, 25]], hut: [[81, 17]], stack: [[135, 8], [163, 37]], tall2: [[123, 10]] };

  var Dio = { on: false, W: WW, H: WH, phase: 'morning', from: null, fadeAt: 0, FADE: 1600, pts: [], tpos: [], placed: [], order: [], layers: {}, ready: false };
  var cache = {};
  // 도시별 건물 구성. 서울은 원래 13종, 다른 도시는 13종(low1 low2 mid1 tall1 mid2 land low3 small1 mid3 mid4 tall2 hut stall)
  var CITY_BLD = ['low1', 'low2', 'mid1', 'tall1', 'mid2', 'land', 'low3', 'small1', 'mid3', 'mid4', 'tall2', 'hut', 'stall'];
  var CITY_W = { low1: 1.8, low2: 1.8, mid1: 1.2, tall1: 1.0, mid2: 1.4, low3: 1.8, small1: 2.0, mid3: 1.4, mid4: 1.4, tall2: 0.9, hut: 1.8, stall: 1.6 };
  var CITY_W_ADJ = { singapore: { mid2: 0.45, tall1: 0.7 }, newyork: { tall1: 0.8 } };   // 너무 자주 보이는 큰 건물은 줄인다
  function cid() { return Dio.city || 'seoul'; }
  function bp() { return 'bld_' + cid() + '_sp_'; }
  function bnames() { return cid() === 'seoul' ? BLD : CITY_BLD; }

  function img(n) { return G.Assets.get(n); }
  function mk(w, h) { var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
  // 곱하기 색조 + 배율 (픽셀 단위). 결과 캔버스를 캐시한다
  function tinted(name, ph, table, scale, srcImg) {
    var key = name + '|' + ph + '|' + scale;
    if (cache[key]) return cache[key];
    var im = srcImg || img(name); if (!im) return null;
    var c = mk(im.width * scale, im.height * scale), x = c.getContext('2d');
    x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, c.width, c.height);
    var m = table[ph];
    if (m[0] !== 1 || m[1] !== 1 || m[2] !== 1) {
      var d = x.getImageData(0, 0, c.width, c.height), a = d.data;
      for (var i = 0; i < a.length; i += 4) { a[i] = Math.min(255, a[i] * m[0]); a[i + 1] = Math.min(255, a[i + 1] * m[1]); a[i + 2] = Math.min(255, a[i + 2] * m[2]); }
      x.putImageData(d, 0, 0);
    }
    return (cache[key] = c);
  }
  function bboxOf(n) {
    var key = 'bb|' + cid() + n; if (cache[key]) return cache[key];
    var im = img(bp() + n); if (!im) return [0, 0, 1, 1];
    var c = mk(im.width, im.height), x = c.getContext('2d'); x.drawImage(im, 0, 0);
    var a = x.getImageData(0, 0, c.width, c.height).data, x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
    for (var yy = 0; yy < c.height; yy++) for (var xx = 0; xx < c.width; xx++) if (a[(yy * c.width + xx) * 4 + 3] > 20) { if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (yy < y0) y0 = yy; if (yy > y1) y1 = yy; }
    return (cache[key] = [x0, y0, x1, y1]);
  }
  function rng(seed) { var a = seed >>> 0; return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  Dio.files = function () {
    var c = cid(), f;
    if (c === 'seoul') f = ['bg_board_seoul_morning', 'bg_board_seoul_dusk', 'bg_board_seoul_night', 'fx_seoul_mist', 'fx_seoul_steam', 'fx_seoul_airship_a', 'fx_seoul_airship_b', 'tile_blk_seoul_brass', 'tile_blk_seoul_fx'];
    else f = ['bg_board_' + c + '_morning', 'bg_board_' + c + '_dusk', 'bg_board_' + c + '_night', 'fx_' + c + '_mist', 'fx_' + c + '_sky_a', 'fx_' + c + '_sky_b', 'fx_' + c + '_amb', 'tile_blk_' + c, 'tile_blk_' + c + '_fx'];
    f.push('tile_blk_attr'); bnames().forEach(function (n) { f.push(bp() + n, bp() + n + '_lit'); });
    return f;
  };

  // 칸 번호 → 격자 좌표 → 화면(월드) 좌표
  Dio.layout = function () {
    if (cid() !== 'seoul') return Dio.layoutCity();
    var N = D.GOAL, i, pts = [], def = window.MAPDEFS.seoul;
    var way = [], k, seg = 0;
    for (k = 0; k < WAY.length - 1; k++) {
      var a = WAY[k], b = WAY[k + 1], n = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
      for (var s = (k === 0 ? 0 : 1); s <= n; s++) way.push([a[0] + (b[0] - a[0]) * s / n, a[1] + (b[1] - a[1]) * s / n]);
    }
    for (i = 0; i <= N; i++) pts[i] = way[Math.min(i, way.length - 1)];
    def.alts.forEach(function (al) {
      var pf = pts[al.f], pr = pts[al.r];
      for (var j = 0; j < al.m; j++) {
        var t = (j + 1) / (al.m + 1), bulge = 1.5 * 4 * t * (1 - t);
        pts[al.start + j] = [pf[0] + (pr[0] - pf[0]) * t, pf[1] + (pr[1] - pf[1]) * t + bulge];
      }
    });
    Dio.pts = pts;
    Dio.tpos = pts.map(function (q) { return P(q[0], q[1], HH); });          // 윗면 중심(화면)
    Dio.order = Dio.tpos.map(function (_, i) { return i; }).sort(function (a, b) { return Dio.tpos[a].y - Dio.tpos[b].y; });
    Dio.xy = Dio.tpos.map(function (p) { return { x: p.x, y: p.y - 10 }; });   // 렌더러가 쓰는 칸 좌표(옛 방식과 같은 기준: 발은 +14~)
  };
  // 서울이 아닌 도시: 옛 평면 지도의 길 모양을 서울 보드와 같은 화면 영역에 펼쳐 놓는다
  var SEOUL_BOX = null;
  function seoulBox() {
    if (SEOUL_BOX) return SEOUL_BOX;
    var x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    WAY.forEach(function (w) { var q = P(w[0], w[1], HH); if (q.x < x0) x0 = q.x; if (q.x > x1) x1 = q.x; if (q.y < y0) y0 = q.y; if (q.y > y1) y1 = q.y; });
    return (SEOUL_BOX = [x0, y0, x1, y1]);
  }
  function unP(sx, sy) {         // 화면 좌표(윗면 높이 HH) → 격자 좌표
    var a = 0.94 * KS, b = -0.62 * KS, c = 0.33 * KS, d = 0.46 * KS, u = sx - X0, v = sy - Y0 + HH, det = a * d - b * c;
    return [(u * d - b * v) / det, (a * v - c * u) / det];
  }
  Dio.layoutCity = function () {
    var MG = G.MapGeo, n = D.MAP.length, i, raw = [], x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, S = MG.SCALE || 2;
    for (i = 0; i < n; i++) { var q = MG.flatPos(i); raw.push([q.x / S, q.y / S]); }
    raw.forEach(function (q, k) { if (k > D.GOAL && D.MAP[k].blk >= 0) return; if (q[0] < x0) x0 = q[0]; if (q[0] > x1) x1 = q[0]; if (q[1] < y0) y0 = q[1]; if (q[1] > y1) y1 = q[1]; });
    var bx = seoulBox(), pts = raw.map(function (q) {
      var sx = bx[0] + (q[0] - x0) / Math.max(1, x1 - x0) * (bx[2] - bx[0]), sy = bx[1] + (q[1] - y0) / Math.max(1, y1 - y0) * (bx[3] - bx[1]);
      return unP(sx, sy);
    });
    Dio.pts = pts;
    Dio.tpos = pts.map(function (q) { return P(q[0], q[1], HH); });
    Dio.order = Dio.tpos.map(function (_, i) { return i; }).sort(function (a, b) { return Dio.tpos[a].y - Dio.tpos[b].y; });
    Dio.xy = Dio.tpos.map(function (p) { return { x: p.x, y: p.y - 10 }; });
  };
  // 칸 번호(소수 가능) → 월드 좌표
  Dio.posOf = function (p) {
    var n = Dio.xy.length - 1;
    if (p <= 0) return Dio.xy[0];
    var a = Math.floor(p), t = p - a;
    if (a >= n) return Dio.xy[n];
    if (t < 1e-6) return Dio.xy[a];
    var A = Dio.xy[a], B = Dio.xy[a + 1];
    return { x: A.x + (B.x - A.x) * t, y: A.y + (B.y - A.y) * t };
  };

  // 건물을 길 블록 안에 세운다(타일을 가리는 자리는 건너뜀)
  Dio.place = function () {
    var R = rng(7), cands = [], bm, bk, ox, oy, i;
    for (bm = -6; bm < 6; bm++) for (bk = -6; bk < 8; bk++) for (ox = 0; ox < 2; ox++) for (oy = 0; oy < 2; oy++) {
      var gx = bk * 3 + (ox ? 2.25 : 0.75) + (R() - 0.5) * 0.3, gy = bm * 3 + (oy ? 2.25 : 0.75) + (R() - 0.5) * 0.3, p = P(gx, gy);
      if (p.x > 40 && p.x < 1880 && p.y > 700 && p.y < 1420) cands.push([gx, gy, p.x, p.y]);
    }
    cands.sort(function (a, b) { return (a[0] + a[1]) - (b[0] + b[1]); });
    var placed = [], nam = false, tp = Dio.tpos, pts = Dio.pts;
    function covers(n, x, y, dep) {
      var im = img(bp() + n), w = im.width * BS, h = im.height * BS, bb = bboxOf(n);
      var x0 = x - w / 2 + bb[0] * BS, x1 = x - w / 2 + bb[2] * BS, y0 = y - h + bb[1] * BS, y1 = y - h + bb[3] * BS;
      for (var q = 0; q < tp.length; q++) {
        var td = pts[q][0] + pts[q][1];
        if (dep >= td - 0.3 && x0 - 40 < tp[q].x && tp[q].x < x1 + 40 && y0 - 18 < tp[q].y && tp[q].y < y1 + 10) return true;
      }
      return false;
    }
    var isS = cid() === 'seoul', WT = isS ? WEIGHT : Object.assign({}, CITY_W, CITY_W_ADJ[cid()] || {}), types = Object.keys(WT);
    cands.forEach(function (c) {
      var pool = [];
      if (!nam && (isS ? (c[1] < 1 && c[0] > 2 && c[0] < 8) : (c[1] < 2 && c[0] > 1 && c[0] < 10))) pool.push(isS ? 'namsan' : 'land');
      var bag = types.slice();
      while (bag.length) {
        var tot = 0; bag.forEach(function (t) { tot += WT[t]; });
        var r = R() * tot, acc = 0;
        for (i = 0; i < bag.length; i++) { acc += WT[bag[i]]; if (r <= acc) { pool.push(bag[i]); bag.splice(i, 1); break; } }
      }
      var ch = null;
      for (i = 0; i < pool.length; i++) if (!covers(pool[i], c[2], c[3], c[0] + c[1])) { ch = pool[i]; break; }
      if (ch === 'namsan' || ch === 'land') nam = true;
      if (ch) placed.push({ n: ch, x: c[2], y: c[3], d: c[0] + c[1] });
    });
    Dio.placed = placed;
    // 굴뚝 증기 자리
    var st = [];
    placed.forEach(function (b, k) {
      (cid() === 'seoul' ? (CHIM[b.n] || []) : []).forEach(function (ch, j) {
        var im = img(bp() + b.n);
        st.push({ x: b.x - im.width * BS / 2 + ch[0] * BS, y: b.y - im.height * BS + ch[1] * BS, off: ((k * 37 + j * 91) % 100) / 100 });
      });
    });
    Dio.steam = st;
    // 네온·등불 번쩍임 자리(서울 외 도시): 건물마다 한 곳
    var am = [], AR = rng(31);
    if (!isS) placed.forEach(function (b, k) {
      var im = img(bp() + b.n), bb = bboxOf(b.n); if (!im) return;
      am.push({ x: b.x - im.width * BS / 2 + (bb[0] + (bb[2] - bb[0]) * (0.25 + 0.5 * AR())) * BS, y: b.y - im.height * BS + (bb[1] + (bb[3] - bb[1]) * (0.2 + 0.5 * AR())) * BS, off: AR(), sp: 0.4 + AR() * 0.5 });
    });
    Dio.amb = am;
  };

  // 시간대 하나의 건물층(투명 캔버스: 건물 + 불빛 + 안개 그라데이션 + 타일 그림자)
  Dio.buildLayer = function (ph) {
    var c = mk(WW, WH), x = c.getContext('2d'), i;
    x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
    Dio.placed.slice().sort(function (a, b) { return a.d - b.d; }).forEach(function (b) {
      var im = img(bp() + b.n), w = im.width * BS, h = im.height * BS, s = tinted(bp() + b.n, ph, TINT_B, BS);
      var g = x.createRadialGradient(b.x, b.y, 2, b.x, b.y, w * 0.42);
      g.addColorStop(0, 'rgba(20,30,60,0.28)'); g.addColorStop(1, 'rgba(20,30,60,0)');
      x.save(); x.translate(0, 0); x.scale(1, 0.2); x.fillStyle = g; x.beginPath(); x.arc(b.x, b.y / 0.2, w * 0.42, 0, 6.283); x.fill(); x.restore();
      x.drawImage(s, Math.round(b.x - w / 2), Math.round(b.y - h));
      if (ph !== 'morning') {
        var lit = G.Assets.get(bp() + b.n + '_lit');
        if (lit) {
          var lc = cache['lit|' + cid() + b.n];
          if (!lc) {
            lc = { s: mk(w, h), g: mk(w, h) };
            var lx = lc.s.getContext('2d'); lx.drawImage(lit, 0, 0, lc.s.width, lc.s.height);
            var gx2 = lc.g.getContext('2d'); gx2.filter = 'blur(4px)'; gx2.drawImage(lit, 0, 0, lc.g.width, lc.g.height);
            cache['lit|' + cid() + b.n] = lc;
          }
          x.globalAlpha = ph === 'night' ? 1 : 0.5;
          x.drawImage(lc.g, Math.round(b.x - w / 2), Math.round(b.y - h)); x.drawImage(lc.s, Math.round(b.x - w / 2), Math.round(b.y - h));
          x.globalAlpha = 1;
        }
      }
    });
    // 아래로 갈수록 옅게 안개에 잠긴다
    var gr = x.createLinearGradient(0, 700, 0, 1400); gr.addColorStop(0, MIST_COL[ph] + '0)'); gr.addColorStop(1, MIST_COL[ph] + '0.2)');
    x.fillStyle = gr; x.fillRect(0, 700, WW, 740);
    // 타일 그림자
    for (i = 0; i < Dio.pts.length; i++) {
      var q = P(Dio.pts[i][0], Dio.pts[i][1], 0), sg = x.createRadialGradient(q.x, q.y, 2, q.x, q.y, 46);
      sg.addColorStop(0, 'rgba(20,30,70,0.22)'); sg.addColorStop(1, 'rgba(20,30,70,0)');
      x.save(); x.scale(1, 0.32); x.fillStyle = sg; x.beginPath(); x.arc(q.x, q.y / 0.32, 46, 0, 6.283); x.fill(); x.restore();
    }
    return c;
  };
  Dio.layerOf = function (ph) { return Dio.layers[ph] || (Dio.layers[ph] = Dio.buildLayer(ph)); };

  // ── 준비: 서울이면 켠다. 에셋을 읽고 칸 좌표와 건물 배치를 계산한다 ──
  Dio.enter = function (cityId) {
    Dio.city = cityId; Dio.on = !!window.MAPDEFS[cityId];
    var MG = G.MapGeo;
    if (!Dio.on) { MG.LW = 480; MG.LH = 360; MG.SCALE = 2; return Promise.resolve(); }
    MG.LW = WW / 2; MG.LH = WH / 2; MG.SCALE = 2;
    return G.Assets.ensure(Dio.files()).then(function () {
      Dio.layout(); Dio.place();
      Dio.layers = {}; Dio.phase = 'night'; Dio.from = null;
      Dio.layerOf('morning');
      setTimeout(function () { Dio.layerOf('dusk'); setTimeout(function () { Dio.layerOf('night'); }, 60); }, 80);
      Dio.ready = true;
    });
  };
  Dio.setPhase = function (ph) {
    if (!Dio.on || ph === Dio.phase || PHASES.indexOf(ph) < 0) return;
    Dio.from = Dio.phase; Dio.phase = ph; Dio.fadeAt = performance.now();
  };
  Dio.fadeK = function (now) { return Dio.from ? Math.min(1, (now - Dio.fadeAt) / Dio.FADE) : 1; };
  Dio.curLayer = function () { return Dio.layerOf(Dio.phase); };

  // ── 매 프레임: 배경 → 비행선 → 건물층 → 안개 → 증기 ──
  function fadeDraw(ctx, now, fn) {
    var k = Dio.fadeK(now);
    if (Dio.from && k < 1) { ctx.globalAlpha = 1; fn(Dio.from); ctx.globalAlpha = k; fn(Dio.phase); ctx.globalAlpha = 1; }
    else { Dio.from = null; fn(Dio.phase); }
  }
  Dio.drawBack = function (ctx, now) {
    var k = Dio.fadeK(now), ph = (k < 0.5 && Dio.from) ? Dio.from : Dio.phase, t = now / 1000;
    fadeDraw(ctx, now, function (p) { var b = img('bg_board_' + cid() + '_' + p); if (b) ctx.drawImage(b, 0, 0, WW, WH); });
    // 비행선(하늘, 건물 뒤)
    var sk = cid() === 'seoul', A = tinted(sk ? 'fx_seoul_airship_a' : 'fx_' + cid() + '_sky_a', ph, TINT_F, sk ? 0.8 : 1), B = tinted(sk ? 'fx_seoul_airship_b' : 'fx_' + cid() + '_sky_b', ph, TINT_F, sk ? 0.6 : 1);
    if (A) ctx.drawImage(A, Math.round(-300 + (t * 16 + 420) % 2500), Math.round(70 + 14 * Math.sin(t / 3.2)));
    if (B) ctx.drawImage(B, Math.round(-250 + (t * 10 + 1500) % 2400), Math.round(150 + 10 * Math.sin(t / 2.4 + 1)));
    fadeDraw(ctx, now, function (p) { ctx.drawImage(Dio.layerOf(p), 0, 0); });
  };
  // 건물 위에 겹쳐 흐르는 안개 띠와 굴뚝 증기 (타일 아래에 그린다)
  Dio.drawMid = function (ctx, now) {
    var k = Dio.fadeK(now), ph = (k < 0.5 && Dio.from) ? Dio.from : Dio.phase, t = now / 1000;
    var m = tinted('fx_' + cid() + '_mist', ph, TINT_F, 1);
    if (m) {
      var rows = [[820, 0.34, 7], [1040, 0.42, 11], [1250, 0.5, 15]];
      rows.forEach(function (r, j) {
        var off = (t * r[2] + j * 600) % 1920;
        ctx.globalAlpha = r[1]; ctx.drawImage(m, Math.round(-off), r[0]); ctx.drawImage(m, Math.round(1920 - off), r[0]); ctx.globalAlpha = 1;
      });
    }
    var s = cid() === 'seoul' ? tinted('fx_seoul_steam', ph, TINT_F, 0.75) : null;
    if (s) {
      var fw = 96 * 0.75, fh = 96 * 0.75, al = ph === 'morning' ? 0.62 : ph === 'dusk' ? 0.55 : 0.5;
      for (var i = 0; i < Dio.steam.length; i++) {
        var q = Dio.steam[i], u = (t * 0.5 + q.off) % 1, fi = Math.floor(u * 6) % 6;
        ctx.globalAlpha = al * Math.min(1, u * 5) * (1 - u * 0.5);
        ctx.drawImage(s, fi * fw, 0, fw, fh, Math.round(q.x - fw / 2), Math.round(q.y - fh * 0.8 - u * 22), fw, fh);
      }
      ctx.globalAlpha = 1;
    }
    var amb = cid() !== 'seoul' ? img('fx_' + cid() + '_amb') : null;       // 네온·등불이 깜빡이며 번지는 6프레임
    if (amb && Dio.amb && ph !== 'morning') {
      var aa = ph === 'night' ? 0.85 : 0.4, prev = ctx.globalCompositeOperation; ctx.globalCompositeOperation = 'lighter';
      for (var j = 0; j < Dio.amb.length; j++) {
        var q2 = Dio.amb[j], fi2 = Math.floor((t * q2.sp * 2 + q2.off * 6)) % 6;
        ctx.globalAlpha = aa * (0.55 + 0.45 * Math.sin(t * (1 + q2.sp) + q2.off * 20));
        ctx.drawImage(amb, fi2 * 96, 0, 96, 96, Math.round(q2.x - 36), Math.round(q2.y - 36), 72, 72);
      }
      ctx.globalCompositeOperation = prev; ctx.globalAlpha = 1;
    }
  };

  // ── 타일 하나 (두꺼운 황동 테두리 블록 + 윗면 그림) ──
  // 블록 시트(192x136, 12종): 0 기본 1 몹 2 보급 3 보물 4 이벤트 5 특수 6 시작 7 골 8 보스 9 지나감 10 선택 11 샛길
  var CELL = { base: 0, mob: 1, supply: 2, treasure: 3, event: 4, flag: 5, start: 6, goal: 7, boss: 8, fork: 11 };
  var PROP = { drum: ['tile_p_drum', 64, 80], parcel: ['tile_p_parcel', 64, 80], ambush: ['tile_p_ambush', 64, 80], cliff: ['tile_p_cliff', 64, 80], warp: ['tile_p_warp', 64, 80], exit: ['tile_p_exit', 64, 80],
    gang_yongyeok: ['tile_p_gang_yongyeok', 128, 80, 0.7], gang_sniper: ['tile_p_gang_sniper', 128, 80, 0.7], gang_turret: ['tile_p_gang_turret', 128, 80, 0.7], gang_assassin: ['tile_p_gang_assassin', 128, 80, 0.7] };
  // 효과 블록 시트(192x136, 11종): 0 북 1 파발 2 매복 3 절벽 4 워프 5 출구 6 시간(시계) 7 용역 8 저격수 9 터렛 10 암살자
  var FXC = { drum: 0, parcel: 1, ambush: 2, cliff: 3, warp: 4, exit: 5, flag: 6, gang_yongyeok: 7, gang_sniper: 8, gang_turret: 9, gang_assassin: 10 };
  var glowCache = {};
  function glow(col) {
    if (glowCache[col]) return glowCache[col];
    var c = mk(140, 80), x = c.getContext('2d'), g = x.createRadialGradient(70, 40, 4, 70, 40, 66);
    g.addColorStop(0, col + '1)'); g.addColorStop(1, col + '0)'); x.fillStyle = g; x.fillRect(0, 0, 140, 80);
    return (glowCache[col] = c);
  }
  Dio.drawTile = function (board, ctx, tile, now) {
    var A = G.Assets, v = board.view, p = Dio.xy[tile.i], type = tile.type, i = tile.i;
    var k = Dio.fadeK(now), ph = (k < 0.5 && Dio.from) ? Dio.from : Dio.phase;
    var sheet = tinted(cid() === 'seoul' ? 'tile_blk_seoul_brass' : 'tile_blk_' + cid(), ph, TINT_T, 1); if (!sheet) return false;
    var fxs = tinted(cid() === 'seoul' ? 'tile_blk_seoul_fx' : 'tile_blk_' + cid() + '_fx', ph, TINT_T, 1);
    if ((type === 'mob' || type === 'boss') && !v.mobs[i]) type = 'base';
    var taken = (type === 'supply' || type === 'treasure') && v.taken[i];
    var cell = taken ? 0 : (CELL[type] != null ? CELL[type] : 0);
    if (tile.blk >= 0 && type === 'base') cell = 11;
    var qx = p.x, qy = p.y + 10;                                   // 윗면 중심
    ctx.globalAlpha = 1;
    ctx.globalAlpha = Dio.glowAlpha();
    ctx.drawImage(glow(i % 2 ? 'rgba(255,150,60,' : 'rgba(255,190,90,'), 0, 0, 140, 80, qx - 70, qy - 6, 140, 80);   // 타일 아래 은은한 불빛
    ctx.globalAlpha = 1;
    var ATI = { mu: 0, chaek: 1, seong: 2, pung: 3 }, asheet = (type === 'flag' && ATI[tile.attr] != null) ? tinted('tile_blk_attr', ph, TINT_T, 1) : null;
    var fc = FXC[type]; if (type === 'gang') fc = FXC['gang_' + tile.gk]; if (asheet) fc = null;
    if (asheet) ctx.drawImage(asheet, (ATI[tile.attr] + (v.mapAttr === tile.attr ? 4 : 0)) * 192, 0, 192, 136, Math.round(qx - 96 * TK), Math.round(qy - 52 * TK), 192 * TK, 136 * TK);   // 속성 칸: 속성 전용 블록(맵 속성과 같으면 활성 칸)
    else if (fc != null && fxs) ctx.drawImage(fxs, fc * 192, 0, 192, 136, Math.round(qx - 96 * TK), Math.round(qy - 52 * TK), 192 * TK, 136 * TK);   // 효과 칸: 그림이 새겨진 전용 블록
    else ctx.drawImage(sheet, cell * 192, 0, 192, 136, Math.round(qx - 96 * TK), Math.round(qy - 52 * TK), 192 * TK, 136 * TK);
    if (type === 'gang') {                                          // 갱단은 위협이 보이게 작은 실루엣만 남긴다
      var gm = A.get('tile_p_gang_' + tile.gk);
      if (gm) { var gw = 128 * 0.42, gh = 80 * 0.42; ctx.globalAlpha = 0.95; ctx.drawImage(gm, 0, 0, 128, 80, Math.round(qx - gw / 2), Math.round(qy + 4 - gh), gw, gh); ctx.globalAlpha = 1; }
    }
    if (asheet) {                                                    // 칸 위에 둥실 떠 있는 속성 소품(2프레임)
      var fp = A.get('tile_flag_' + tile.attr);
      if (fp) { var bob = Math.round(Math.sin(now / 380 + i) * 2); ctx.drawImage(fp, (Math.floor(now / 380 + i) % 2) * 48, 0, 48, 64, Math.round(qx - 29), Math.round(qy + 8 - 77 + bob), 58, 77); }
    }
    if (type === 'special') {
      var sp = A.get('tile_p_' + D.MAPID + '_special');
      if (sp) { var fs = Math.floor(now / 400) % Math.max(1, Math.floor(sp.width / 64)); ctx.drawImage(sp, fs * 64, 0, 64, 80, Math.round(qx - 37), Math.round(qy + 8 - 92), 74, 92); }
    }
    if ((type === 'mob' || type === 'boss') && v.mobs[i]) {
      // 칸 위에 서 있는 몹·보스: 전투 시트의 대기 프레임(도시별 그림). 보스는 크게 + 붉은 오라
      var boss = type === 'boss', msn = boss ? 'boss_gate_battle' : (D.MOB_TYPES[tile.mob].grade === 'B' ? 'mob_guard_battle' : 'mob_drone_battle');
      var msh = A.get(msn);
      if (msh) {
        var mfh = msh.height, mfw = Math.round(msh.width / 15), mH = boss ? 150 : 84, mS = mH / mfh * (boss ? 1 : 1);
        var mfi = Math.floor(now / 170 + i) % 4, mw = mfw * mS, mx = Math.round(qx - mw / 2), my = Math.round(qy + 14 - mfh * mS);
        if (boss) { ctx.fillStyle = 'rgba(224,60,48,' + (0.20 + 0.08 * Math.sin(now / 260)) + ')'; ctx.beginPath(); ctx.ellipse(qx, qy + 6, 46 + 3 * Math.sin(now / 250), 20, 0, 0, 6.283); ctx.fill(); }
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(msh, mfi * mfw, 0, mfw, mfh, mx, my, mw, mfh * mS);
      }
    }
    if ((type === 'mob' || type === 'boss') && v.mobs[i]) {
      var gp = A.get('tile_grade_pips');
      if (gp) { var gi = type === 'boss' ? 2 : (D.MOB_TYPES[tile.mob].grade === 'B' ? 1 : 0); ctx.drawImage(gp, gi * 32, 0, 32, 16, Math.round(qx + 8), Math.round(qy + 4), 32, 16); }
    }
    return true;
  };
  Dio.glowAlpha = function () { return (GLOW[Dio.phase] || 0.1) * 2.2; };

  // 미니맵용: 배경 + 건물층
  Dio.drawMini = function (c, w, h) {
    var b = img('bg_board_' + cid() + '_' + Dio.phase); if (b) c.drawImage(b, 0, 0, w, h);
    c.drawImage(Dio.layerOf(Dio.phase), 0, 0, w, h);
  };

  G.Dio = Dio;
})(window);
