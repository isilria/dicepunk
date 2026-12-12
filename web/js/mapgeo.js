/* 맵 지형(기하) 데이터와 지형 그림 생성.
   규칙(rules.js)은 칸 번호만 알고, 이 파일이 '칸이 화면 어디에 놓이는지'와 지형 모양을 정한다.
   좌표는 저해상도(384x288) 기준이고 화면에는 2배로 확대해 그린다. 지형은 한 번만 그려 캐시한다.
   다른 맵을 만들 때는 GEO 한 덩어리만 새로 쓰면 된다. */
(function (G) {
  'use strict';
  var D = G.DATA;
  var LW = 480, LH = 360, SCALE = 2;       // (공중 보드는 dio.js가 G.MapGeo.LW/LH를 960x720으로 바꾼다)

  var GEO = null, PATH = null, ALTP = [], ROADPTS = [], N = D.GOAL, curCity = '', HOPS = [], HOPK = {};

  function rngf(seed) { var a = seed >>> 0; return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  // ── 길 곡선 샘플링 (Catmull-Rom) ──
  function sample(pts) {
    var out = [], i, t;
    for (i = 0; i < pts.length - 1; i++) {
      var p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
      for (t = 0; t < 1; t += 0.02) {
        var t2 = t * t, t3 = t2 * t;
        out.push([0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
                  0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)]);
      }
    }
    out.push(pts[pts.length - 1].slice());
    var cum = [0];
    for (i = 1; i < out.length; i++) cum.push(cum[i - 1] + Math.hypot(out[i][0] - out[i - 1][0], out[i][1] - out[i - 1][1]));
    return { pts: out, cum: cum, len: cum[cum.length - 1] };
  }
  function at(s) {
    s = Math.max(0, Math.min(PATH.len, s));
    var lo = 0, hi = PATH.cum.length - 1;
    while (hi - lo > 1) { var m = (lo + hi) >> 1; if (PATH.cum[m] <= s) lo = m; else hi = m; }
    var f = (s - PATH.cum[lo]) / Math.max(1e-6, PATH.cum[hi] - PATH.cum[lo]);
    return { x: PATH.pts[lo][0] + (PATH.pts[hi][0] - PATH.pts[lo][0]) * f, y: PATH.pts[lo][1] + (PATH.pts[hi][1] - PATH.pts[lo][1]) * f };
  }
  function bez(a, c, b, t) { var u = 1 - t; return { x: u * u * a.x + 2 * u * t * c[0] + t * t * b.x, y: u * u * a.y + 2 * u * t * c[1] + t * t * b.y }; }

  // 도시를 바꾼다: 길·갈래 곡선과 장식(언덕/숲)을 새로 만든다. D.useMap(도시)를 먼저 부를 것.
  function setCity(id) {
    var d = window.MAPDEFS[id]; curCity = id; N = D.GOAL;
    PATH = sample(d.path); ALTP = []; ROADPTS = PATH.pts.slice();
    d.alts.forEach(function (a) {
      var pf = at(PATH.len * a.f / N), pr = at(PATH.len * a.r / N), pts = [], i;
      for (i = 0; i <= 40; i++) { var q = bez(pf, a.c, pr, i / 40); pts.push([q.x, q.y]); }
      ALTP.push({ a: a, pf: pf, pr: pr, pts: pts });
      ROADPTS = ROADPTS.concat(pts);
    });
    HOPS = []; HOPK = {};
    var R = rngf(id.length * 977 + d.goal), dist = function (x, y) { var m = 1e9; for (var k = 0; k < ROADPTS.length; k += 3) { var dd = Math.hypot(ROADPTS[k][0] - x, ROADPTS[k][1] - y); if (dd < m) m = dd; } return m; };
    GEO = { seed: d.goal + 7, river: null, hills: [], forests: [] };
    if (id === 'seoul') {
      var k = 1.25;
      GEO.river = { x: 192 * k, y0: 150 * k, y1: 288 * k, amp: 11 * k, freq: 16 * k, w: 15 * k };
      GEO.hills = [[60, 220, 26], [118, 214, 20], [318, 150, 28], [350, 262, 14], [280, 150, 16]].map(function (h) { return [h[0] * k, h[1] * k, h[2] * k]; });
      GEO.forests = [[70, 236, 22], [262, 224, 26], [102, 150, 18], [330, 126, 18], [24, 98, 14], [210, 146, 16], [300, 76, 14]].map(function (h) { return [h[0] * k, h[1] * k, h[2] * k]; });
    } else {
      var tries = 0;
      while (GEO.hills.length < 5 && tries++ < 400) { var hx = 40 + R() * (LW - 80), hy = 110 + R() * (LH - 140); if (dist(hx, hy) > 34) GEO.hills.push([hx, hy, 14 + R() * 14]); }
      tries = 0;
      while (GEO.forests.length < 7 && tries++ < 400) { var fx = 30 + R() * (LW - 60), fy = 80 + R() * (LH - 110); if (dist(fx, fy) > 30) GEO.forests.push([fx, fy, 14 + R() * 12]); }
    }
  }
  // 길 곡선들(미니맵용): [본선, 갈래…] 각각 점 목록
  function roads() {
    if (G.Dio && G.Dio.on && G.Dio.xy && G.Dio.xy.length) {                                    // 공중 보드: 칸 위치를 이은 선
      var q = function (i) { var t = G.Dio.xy[i]; return [t.x / SCALE, t.y / SCALE]; }, main = [], i, out;
      for (i = 0; i <= D.GOAL; i++) main.push(q(i));
      out = [main];
      window.MAPDEFS[D.MAPID].alts.forEach(function (al) { var a = [q(al.f)]; for (var j = 0; j < al.m; j++) a.push(q(al.start + j)); a.push(q(al.r)); out.push(a); });
      return out;
    }
    return [PATH.pts].concat(ALTP.map(function (x) { return x.pts; }));
  }

  // 칸 번호 사이를 곧게 건너는 구간(본선↔갈래)을 위한 가상 번호: 10000 + 2*번호 + 0..1
  function hop(a, b) {
    var key = a + '>' + b;
    if (HOPK[key] == null) { HOPK[key] = HOPS.length; HOPS.push([a, b]); }
    return 10000 + HOPK[key] * 2;
  }

  // 칸 번호(소수 가능) → 화면 좌표(확대 후). 말의 이동도 이 곡선을 따라간다.
  function posOf(p) {
    if (p >= 10000) {
      var h = Math.floor((p - 10000) / 2), t = p - 10000 - h * 2, ab = HOPS[h] || [0, 0];
      var A = posOf(ab[0]), B = posOf(ab[1]);
      return { x: A.x + (B.x - A.x) * t, y: A.y + (B.y - A.y) * t };
    }
    if (G.Dio && G.Dio.on && G.Dio.xy && G.Dio.xy.length) return G.Dio.posOf(p);
    return flatPos(p);
  }
  // 옛 평면 지도 좌표(확대 후). 공중 보드는 이 좌표를 칸 배치의 뼈대로 쓴다
  function flatPos(p) {
    var tile = D.MAP[Math.max(0, Math.min(D.MAP.length - 1, Math.floor(p)))];
    if (tile.blk >= 0) {
      var al = null; for (var i = 0; i < ALTP.length; i++) if (ALTP[i].a.start === tile.blk) al = ALTP[i];
      var k = Math.max(0, Math.min(al.a.m - 1, p - al.a.start)), q = bez(al.pf, al.a.c, al.pr, (k + 1) / (al.a.m + 1));
      return { x: q.x * SCALE, y: q.y * SCALE };
    }
    p = Math.max(0, Math.min(N, p));
    var a2 = at(PATH.len * p / N);
    return { x: a2.x * SCALE, y: a2.y * SCALE };
  }

  function riverX(y) { var r = GEO.river; return r.x + r.amp * Math.sin(y / r.freq); }

  // ── 사이버 도시 지형 (PNG 조각으로 쌓는다. 조각이 없으면 아래 옛 방식으로 대신 그림) ──
  function buildCyberTerrain(bg) {
    var A = G.Assets, cv = document.createElement('canvas'); cv.width = LW * 2; cv.height = LH * 2;     // 그림은 2배 해상도로 쌓는다(좌표는 그대로 LW x LH)
    var c = cv.getContext('2d'), R = rngf(GEO.seed), i, j, rv = GEO.river || { x: -999, y0: 9999, y1: 9999, amp: 0, freq: 1, w: 0 }, hasRiver = !!GEO.river;
    c.scale(2, 2); c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
    if (bg) c.drawImage(bg, 0, 0, LW, LH); else { c.fillStyle = '#0b0e1a'; c.fillRect(0, 0, LW, LH); }
    var dist2road = function (x, y) {
      var m = 1e9; for (var k = 0; k < ROADPTS.length; k += 2) { var d = Math.hypot(ROADPTS[k][0] - x, ROADPTS[k][1] - y); if (d < m) m = d; } return m;
    };
    // 아래 가운데를 (x,y)에 맞춰 찍는다. fw,fh는 화면 기준 프레임 크기(그림 파일은 2배 해상도)
    var put = function (n, x, y, fi, fw, fh) {
      var im = A.get(n); if (!im) return;
      fw = fw || im.width / 2; fh = fh || im.height / 2;
      c.drawImage(im, (fi || 0) * fw * 2, 0, fw * 2, fh * 2, Math.round(x - fw / 2), Math.round(y - fh), fw, fh);
    };
    var onCanal = function (x, y) { return hasRiver && y > rv.y0 - 20 && Math.abs(x - rv.x) < 22; };

    // 바닥 얼룩
    var stains = ['ter_stain_wet', 'ter_stain_cable', 'ter_stain_crack', 'ter_stain_oil'];
    for (i = 0; i < 120; i++) {
      var gx = 8 + R() * (LW - 16), gy = 40 + R() * (LH - 44);
      if (dist2road(gx, gy) < 12 || onCanal(gx, gy)) continue;
      put(stains[(R() * 4) | 0], gx, gy);
    }
    // 길: 밝은 종이 위에 굵은 외곽선 + 연한 길바닥 (비밀 샛길은 녹색 계열). 부드러운 곡선으로 그린다
    var road = function (P, w, col) {
      c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round'; c.lineJoin = 'round'; c.beginPath();
      for (var k = 0; k < P.pts.length; k++) { if (k === 0) c.moveTo(P.pts[k][0], P.pts[k][1]); else c.lineTo(P.pts[k][0], P.pts[k][1]); }
      c.stroke();
    };
    // 운하 (세로 직선 조각을 이어 붙이고, 위쪽 끝은 끝 조각을 돌려서 막는다). 조각 파일은 64x64 프레임, 화면에서는 32x32
    var cn = A.get('ter_canal_v'), ce = A.get('ter_canal_end');
    if (cn && hasRiver) {
      for (j = rv.y0; j < rv.y1 + 32; j += 32) c.drawImage(cn, 0, 0, 64, 64, rv.x - 16, j, 32, 32);
      if (ce) { c.save(); c.translate(rv.x, rv.y0 - 16); c.rotate(-Math.PI / 2); c.drawImage(ce, 0, 0, 64, 64, -16, -16, 32, 32); c.restore(); }
    }
    road(PATH, 24, '#070a16'); road(PATH, 19.5, '#242a45');
    ALTP.forEach(function (x) { var P = { pts: [[x.pf.x, x.pf.y]].concat(x.pts).concat([[x.pr.x, x.pr.y]]) }; road(P, 22, '#070a16'); road(P, 17.5, '#3b2650'); });
    c.strokeStyle = 'rgba(95,233,255,0.55)'; c.lineWidth = 1.6; c.lineCap = 'round'; c.setLineDash([5, 7]); c.beginPath();
    for (i = 0; i < PATH.pts.length; i++) { if (i === 0) c.moveTo(PATH.pts[i][0], PATH.pts[i][1]); else c.lineTo(PATH.pts[i][0], PATH.pts[i][1]); }
    c.stroke();
    c.strokeStyle = 'rgba(255,106,213,0.6)';
    ALTP.forEach(function (x) { c.beginPath(); x.pts.forEach(function (q, k) { if (k === 0) c.moveTo(q[0], q[1]); else c.lineTo(q[0], q[1]); }); c.stroke(); });
    c.setLineDash([]);
    // 길이 운하를 건너는 곳: 육교
    var bridges = [];
    for (i = 0; i < PATH.pts.length; i++) {
      var p = PATH.pts[i];
      if (hasRiver && p[1] > rv.y0 && Math.abs(p[0] - rv.x) < 12) bridges.push(p);
    }
    var done = [];
    bridges.forEach(function (p) {
      if (done.some(function (d) { return Math.abs(d[1] - p[1]) < 28; })) return;
      done.push(p); put('ter_bridge_h', rv.x, p[1] + 16);
    });
    // 언덕 → 컨테이너/잔해/고철 더미
    var hillN = ['ter_hill_container', 'ter_hill_debris', 'ter_hill_scrap'];
    GEO.hills.slice().sort(function (a, b) { return a[1] - b[1]; }).forEach(function (h, k) { put(hillN[k % 3], h[0], h[1] + 10); });
    // 바위(작은 소품)
    var rocks = ['ter_rock_a', 'ter_rock_b', 'ter_rock_c', 'ter_rock_d'];
    for (i = 0; i < 18; i++) {
      var rx = 10 + R() * (LW - 20), ry = 40 + R() * (LH - 50);
      if (dist2road(rx, ry) < 15 || onCanal(rx, ry)) continue;
      put(rocks[(R() * 4) | 0], rx, ry);
    }
    // 숲 → 안테나 탑·환기탑·홀로 가로수 (드문드문)
    var treeN = ['ter_tree_antenna', 'ter_tree_vent', 'ter_tree_holotree'], trees = [];
    GEO.forests.forEach(function (f) {
      for (var k = 0; k < f[2] * 0.35; k++) {
        var a = R() * 6.283, d = Math.sqrt(R()) * f[2];
        var tx = f[0] + Math.cos(a) * d, ty = f[1] + Math.sin(a) * d * 0.7;
        if (tx < 12 || tx > LW - 12 || ty < 44 || ty > LH - 6) continue;
        if (dist2road(tx, ty) < 20 || onCanal(tx, ty)) continue;
        trees.push([tx, ty, (R() * 3) | 0]);
      }
    });
    trees.sort(function (a, b) { return a[1] - b[1]; }).forEach(function (t) {
      if (t[2] < 0) put('ter_dense_pipes', t[0], t[1], (R() * 3) | 0, 32, 40);
      else put(treeN[t[2]], t[0], t[1], 0, 24, 40);
    });
    // 도시 대표 건물 3개: 길에서 멀고 서로 떨어진 빈 자리에 큼직하게 세운다
    var TH = G.DATA.THEMES[G.Assets.themeId ? G.Assets.themeId() : 'seoul'], spots = [], lr = rngf(GEO.seed + 77);
    if (TH && TH.landmarks) {
      var cand = [];
      for (i = 0; i < 700; i++) {
        var lx = 50 + lr() * (LW - 100), ly = 110 + lr() * (LH - 125);
        if (onCanal(lx, ly)) continue;
        cand.push([lx, ly, dist2road(lx, ly)]);
      }
      cand.sort(function (a, b) { return b[2] - a[2]; });
      cand.forEach(function (q) {
        if (spots.length >= 3 || q[2] < 26) return;
        if (spots.every(function (o) { return Math.hypot(o[0] - q[0], o[1] - q[1]) > 150; })) spots.push(q);
      });
      spots.sort(function (a, b) { return a[1] - b[1]; });
      spots.forEach(function (q, k) {
        var im = A.get(TH.landmarks[k]); if (!im) return;
        c.drawImage(im, 0, 0, im.width, im.height, Math.round(q[0] - 44), Math.round(q[1] - 88), 88, 88);
      });
    }
    return cv;
  }

  function buildTerrain(bg) { return buildCyberTerrain(bg); }

  G.MapGeo = { setCity: setCity, roads: roads, hop: hop, posOf: posOf, flatPos: flatPos, buildTerrain: buildTerrain, SCALE: SCALE, LW: LW, LH: LH, riverX: riverX };
  setCity('seoul');
})(window);
