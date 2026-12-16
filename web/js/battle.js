/* 전투 연출 화면.
   왼쪽: 움직이는 쪽(아군) 파티, 오른쪽: 몹 또는 상대 파티가 마주 선다.
   버튼을 누르면 공격 모션과 함께 주사위가 굴러가고, 결과에 따라 타격/피격 연출이 나온다.
   규칙 결과(주사위 눈, 승패)는 이미 rules.js가 정해 둔 이벤트(e)를 '연출'만 하는 것이다. */
(function (G) {
  'use strict';
  var W = 800, H = 600, GROUND = 450;
  var TONE = { atk: '#ffd9d0', def: '#d3e6ff', mob: '#e6d6ff' };
  var PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
  var tintCache = {};

  function ease(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
  function lin(t) { return t; }
  function outBack(t) { var c = 1.7; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); }

  function tinted(name) {
    if (!tintCache[name]) {
      var c = document.createElement('canvas'); c.width = 12; c.height = 12;
      var x = c.getContext('2d');
      x.drawImage(G.Sprites.get(name), 0, 0);
      x.globalCompositeOperation = 'source-atop'; x.fillStyle = '#fff'; x.fillRect(0, 0, 12, 12);
      tintCache[name] = c;
    }
    return tintCache[name];
  }

  function Battle(root, speedFn) {
    this.root = root;
    this.cv = root.querySelector('canvas');
    this.cv.width = W; this.cv.height = H;
    this.ctx = this.cv.getContext('2d');
    this.btn = root.querySelector('.bbtn');
    this.alt = document.createElement('button'); this.alt.className = 'bbtn alt'; root.appendChild(this.alt);
    this.banner = root.querySelector('.bbanner');
    this.resultEl = root.querySelector('.bresult');
    this.speedFn = speedFn || function () { return 1; };
    this.font = getComputedStyle(document.body).fontFamily;
    this.reset();
    this.active = false;
    var self = this;
    (function loop(now) { self.frame(now); requestAnimationFrame(loop); })(performance.now());
  }

  Battle.prototype.reset = function () {
    this.units = []; this.dice = []; this.tw = []; this.floats = []; this.fx = [];
    this.tot = { L: null, R: null };
    this.last = null;
  };

  // ───────── 트윈 ─────────
  Battle.prototype.tween = function (o, p, to, ms, fn) {
    var self = this;
    return new Promise(function (res) {
      self.tw.push({ o: o, p: p, a: o[p], b: to, ms: Math.max(1, ms), t: 0, e: fn || ease, res: res });
    });
  };
  Battle.prototype.wait = function (ms) { return this.tween({ v: 0 }, 'v', 1, ms, lin); };

  Battle.prototype.frame = function (now) {
    if (!this.active) { this.last = null; return; }
    var dtRaw = Math.min(50, now - (this.last || now)); this.last = now;
    var dt = dtRaw * this.speedFn();
    var i;
    for (i = this.tw.length - 1; i >= 0; i--) {
      var a = this.tw[i]; a.t += dt;
      var k = Math.min(1, a.t / a.ms);
      a.o[a.p] = a.a + (a.b - a.a) * a.e(k);
      if (k >= 1) { a.o[a.p] = a.b; this.tw.splice(i, 1); a.res(); }
    }
    for (i = this.floats.length - 1; i >= 0; i--) { var f = this.floats[i]; f.age += dt; f.y -= dt * 0.05; if (f.age > (f.life || 1100)) this.floats.splice(i, 1); }
    for (i = this.fx.length - 1; i >= 0; i--) { this.fx[i].age += dt; if (this.fx[i].age > 320) this.fx.splice(i, 1); }
    this.draw(now);
  };

  // ───────── 장면 구성 ─────────
  // 시트 규격: 15프레임(명장은 승리 2프레임을 더해 17). 그림은 화면 크기의 2배 해상도라, 화면 크기(w,h)는 프레임의 절반.
  function shape(n) {
    var im = G.Assets.get(n);
    if (!im) return { n: n, fw: 96, fh: 128, w: 96, h: 128 };
    var N = im.width % 17 === 0 ? 17 : 15, fw = im.width / N, fh = im.height;
    return { n: n, fw: fw, fh: fh, w: fw / 2, h: fh / 2 };
  }
  // 그림 파일이 없을 때 쓰는 임시 도트 이름(속성별)
  function fbKey(spr) { var m = /^hero_(\w+)$/.exec(spr), h = m && G.DATA.HERO_BY_ID[m[1]]; return h ? 'hero_' + (h.attr === 'none' ? 'mu' : h.attr) : spr; }
  function sheetOf(spr) {
    if (spr === 'konishi') return shape('boss_gate_battle');
    if (spr === 'scout') return shape('mob_drone_battle');
    if (spr === 'guard') return shape('mob_guard_battle');
    var m = /^hero_(\w+)$/.exec(spr);
    return m && G.DATA.HERO_BY_ID[m[1]] ? shape('hero_' + m[1] + '_battle') : null;
  }
  function mkUnit(spr, x, y, sc, flip, ring) {
    return { pose: 'idle', pt: 0, spr: spr, x: x, y: y, sc: sc, flip: !!flip, ring: ring || null, ox: 0, oy: 0, shake: 0, alpha: 1, rot: 0, flash: 0, mark: false };
  }
  // 묶음(info: heroes 순서, roller=이번 판정을 굴리는 영웅)에서 굴리는 영웅이 앞줄, 나머지는 뒤에 배치
  function infoUnits(info, side, ring) {
    var others = info.heroes.filter(function (h) { return h !== info.roller; });
    var L = side === 'L', dx = L ? 1 : -1, bx = L ? 255 : 545;
    var spr = function (id) { return 'hero_' + id; };
    var list = [];
    if (others[1]) list.push(mkUnit(spr(others[1]), bx - dx * 150, GROUND + 22, 1.8, !L, ring));
    if (others[0]) list.push(mkUnit(spr(others[0]), bx - dx * 85, GROUND - 24, 1.8, !L, ring));
    var front = mkUnit(spr(info.roller), bx, GROUND, 2.4, !L, ring);
    list.push(front);
    list.front = front;
    return list;
  }

  Battle.prototype.setup = function (e, o) {
    this.reset();
    var atkSide = 'L';        // 공격은 언제나 왼쪽, 방어는 오른쪽
    var defSide = atkSide === 'L' ? 'R' : 'L';
    this.atkSide = atkSide; this.defSide = defSide;
    var left, right;
    if (e.kind === 'mob') {
      left = infoUnits(e.infos[0], 'L', o.leftTeam);
      var mobSpr = o.mob.boss ? 'konishi' : (o.mob.grade === 'B' ? 'guard' : 'scout'), sc = o.mob.boss ? 2 : 2.6;
      var msh = sheetOf(mobSpr); if (msh && !o.mob.boss) sc = 2.6 * 96 / msh.h;            // 도시마다 몹 그림 크기가 달라도 키는 비슷하게
      var mu = mkUnit(mobSpr, 560, GROUND, sc, false);
      right = [mu]; right.front = mu;
    } else {
      left = infoUnits(e.infos[e.who], 'L', o.leftTeam);
      right = infoUnits(e.infos[e.foe], 'R', o.rightTeam);
    }
    this.L = left; this.R = right;
    this.supId = { L: null, R: null };
    if (e.kind === 'mob') { this.supId.L = e.infos[0].sup || null; }
    else { this.supId.L = e.infos[e.who].sup || null; this.supId.R = e.infos[e.foe].sup || null; }
    this.units = left.concat(right);
    this.e = e; this.o = o;
    this.bossBg = !!(o.mob && o.mob.boss);
    this.bgImg = G.Assets.bg(this.bossBg ? 'boss' : 'far') || G.Assets.get('bg_battle_dongnae');
    this.bg = this.bossBg ? ['#3a1a1c', '#5a2626', '#2a1414'] : ['#1f2a44', '#34466a', '#242c3e'];
    this.initDice(e);
  };

  Battle.prototype.front = function (side) { return side === 'L' ? this.L.front : this.R.front; };

  // ───────── 연출 단위 ─────────
  Battle.prototype.setPose = function (u, pose) { u.pose = pose; u.pt = performance.now(); u.pdt = 0; };
  Battle.prototype.lunge = async function (u, dir, dist, ms) {
    this.setPose(u, 'ready');
    await this.tween(u, 'ox', -dir * 18, ms * 0.35);
    this.setPose(u, 'attack'); G.Sfx.play('atk_swing', 0.5);
    await this.tween(u, 'ox', dir * dist, ms * 0.35, outBack);
    await this.tween(u, 'ox', 0, ms * 0.5);
    this.setPose(u, 'idle');
  };
  // 타격음: 일반은 atk_hit, 쓰러뜨릴 땐 묵직한 hit_big + 잠시 뒤 쓰러지는 소리
  Battle.prototype.hitSfx = function (kill) {
    G.Sfx.play(kill ? 'hit_big' : 'atk_hit', kill ? 1 : 0.9);
    if (kill) setTimeout(function () { G.Sfx.play('down', 0.8); }, 380);
  };
  Battle.prototype.hop = async function (u) {
    this.setPose(u, 'ready');
    await this.tween(u, 'oy', -22, 160); await this.tween(u, 'oy', 0, 200);
    this.setPose(u, 'idle');
  };

  // 주사위는 전투가 열리자마자 각자 머리 위에 떠 있고(물음표), 공격·방어 모션과 함께 제자리에서 돌다가 값이 나온다.
  Battle.prototype.mkDice = function (side, vals, tone) {
    var self = this, n = vals.length, L = side === 'L';
    var cx = L ? 250 : 550, cy = 188, size = 58;
    var perRow = n <= 3 ? n : Math.ceil(n / 2), rows = n <= 3 ? 1 : 2;
    var ps = [], idx = 0;
    for (var r = 0; r < rows; r++) {
      var cnt = Math.min(perRow, n - idx);
      for (var c = 0; c < cnt; c++) {
        ps.push({ x: cx + (c - (cnt - 1) / 2) * 70, y: cy + (r - (rows - 1) / 2) * 68 });
        idx++;
      }
    }
    vals.forEach(function (v, i) {
      self.dice.push({ side: side, val: v, tx: ps[i].x, ty: ps[i].y, t: 0, size: size, tone: tone, vis: true, state: 'idle',
                       spin: (Math.random() < 0.5 ? -1 : 1) * (9 + Math.random() * 6), seed: Math.floor(Math.random() * 6), ph: Math.random() * 6.28 });
    });
  };
  Battle.prototype.initDice = function (e) {
    if (!e || !e.atk || !e.def) return;
    this.mkDice(this.atkSide, e.atk.dice, 'atk');
    this.mkDice(this.defSide, e.def.dice, e.kind === 'mob' ? 'mob' : 'def');
  };
  // 주사위는 하나씩 차례로 굴러서, 멈출 때마다 합계가 올라간다.
  Battle.prototype.rollDice = async function (side) {
    var self = this, mine = this.dice.filter(function (d) { return d.side === side && d.state === 'idle'; });
    if (!mine.length) return;
    var run = 0;
    this.showTotal(side, 0, '주사위');
    for (var i = 0; i < mine.length; i++) {
      var d = mine[i];
      d.state = 'spin'; G.Sfx.play('dice_shake', 0.5);
      await this.tween(d, 't', 1, 520, lin);
      d.state = 'done'; run += d.val;
      await this.bumpTotal(side, run, '주사위 ' + (i + 1) + '/' + mine.length);
      await this.wait(90);
    }
    await this.wait(120);
  };

  // 지원 영웅 연출: 뒤에서 동작을 취하며 머리 위로 +N 이 떠오르고, 합계가 차례로 올라간다.
  Battle.prototype.supUnit = function (side) {
    var id = this.supId && this.supId[side]; if (!id) return null;
    var list = side === 'L' ? this.L : this.R, spr = 'hero_' + id, r = null;
    list.forEach(function (u) { if (u.spr === spr && u !== list.front) r = u; });
    return r;
  };
  Battle.prototype.bumpTotal = async function (side, num, sub) {
    var t = this.tot[side]; if (!t) return;
    t.sub = sub; t.pulse = 1; G.Sfx.play('dice_land', 0.5);
    this.tween(t, 'pulse', 0, 420, ease);
    await this.tween(t, 'num', num, 320, ease);
  };
  Battle.prototype.cheer = async function (u, text, color) {
    this.setPose(u, 'ready');
    await this.tween(u, 'oy', -16, 150);
    this.setPose(u, 'attack'); G.Sfx.play('skill_buff_int', 0.7);
    this.floats.push({ x: u.x + u.ox, y: u.y - 150, text: text, color: color, age: 0, size: 46, life: 1500 });
    await this.tween(u, 'oy', 0, 220);
    this.setPose(u, 'idle');
  };
  // 한 쪽 판정 결과 보여 주기: 주사위(하나씩, rollDice) → 지원 영웅 → 속성·버프·카드 보정(뒤의 다른 영웅) → 그 밖의 가감 → 최종 합계
  Battle.prototype.resolveSide = async function (side, r, sub) {
    var self = this, dsum = r.dice.reduce(function (a, b) { return a + b; }, 0), run = dsum;
    if (!this.tot[side]) await this.showTotal(side, run, '주사위 ' + dsum);
    var list = side === 'L' ? this.L : this.R, intU = r.support > 0 ? this.supUnit(side) : null;
    var other = null; list.forEach(function (u) { if (u !== list.front && u !== intU && !other) other = u; });
    var comps = [['지원', r.support || 0, intU || other || list.front], ['속성', r.mod || 0, other || intU || list.front],
                 ['버프', r.buff || 0, other || intU || list.front], ['카드', r.extra || 0, other || intU || list.front]];
    for (var i = 0; i < comps.length; i++) {
      var c = comps[i], n = c[1]; if (!n) continue;
      await this.wait(160);
      run += n;
      await this.cheer(c[2], (n > 0 ? '+' : '−') + Math.abs(n), n > 0 ? (c[0] === '지원' ? '#6ff0e0' : '#ffd23f') : '#ff8a7a');
      await this.bumpTotal(side, run, c[0] + ' ' + (n > 0 ? '+' : '−') + Math.abs(n));
    }
    if (run !== r.total) {                                  // 방해·저격 등 남은 가감
      var rest = r.total - run, cx = side === 'L' ? 250 : 550;
      this.floats.push({ x: cx, y: 36, text: (rest > 0 ? '+' : '−') + Math.abs(rest), color: rest > 0 ? '#ffd23f' : '#ff8a7a', age: 0, size: 34, life: 1100 });
      await this.wait(160);
    }
    await this.bumpTotal(side, r.total, sub);
    await this.wait(120);
  };

  Battle.prototype.showTotal = async function (side, num, sub) {
    var t = { num: num, sub: sub, s: 0, win: null };
    this.tot[side] = t;
    await this.tween(t, 's', 1, 380, outBack);
  };

  Battle.prototype.strike = async function (winSide, dmgText, kill) {
    var loseSide = winSide === 'L' ? 'R' : 'L';
    var u = this.front(winSide), v = this.front(loseSide), dir = winSide === 'L' ? 1 : -1;
    var dist = Math.abs(v.x - u.x) - 120;
    this.setPose(u, 'ready');
    await this.tween(u, 'ox', -dir * 26, 300);
    this.setPose(u, 'attack'); G.Sfx.play('atk_swing', 0.8);
    await this.tween(u, 'ox', dir * dist, 240, ease);
    // 타격 순간
    await this.wait(110);                                   // 묵직한 타격 정지
    this.hitSfx(kill);
    this.fx.push({ x: v.x, y: v.y - 90, age: 0, dir: dir });
    this.setPose(v, kill ? 'down' : 'hit');
    v.flash = 1; this.tween(v, 'flash', 0, 520, lin);
    v.shake = 24; this.tween(v, 'shake', 0, 620, lin);
    if (dmgText) this.floats.push({ x: v.x, y: v.y - 120, text: dmgText, color: '#ff6b5b', age: 0 });
    if (kill && !G.Assets.ok()) { this.tween(v, 'oy', 40, 500); this.tween(v, 'rot', dir * 0.9, 500); }
    if (kill) this.tween(v, 'alpha', 0, 900);
    await this.tween(u, 'ox', 0, 520);
    this.setPose(u, 'idle');
    if (!kill) { await this.wait(450); this.setPose(v, 'idle'); }
  };

  // 진 쪽이 바로 쓰러진다 (이긴 쪽 돌진 없음)
  Battle.prototype.defeat = async function (winSide, dmgText, kill) {
    var loseSide = winSide === 'L' ? 'R' : 'L';
    var v = this.front(loseSide), dir = winSide === 'L' ? 1 : -1;
    this.fx.push({ x: v.x, y: v.y - 90, age: 0, dir: dir }); this.hitSfx(kill);
    this.setPose(v, 'down');
    v.flash = 1; this.tween(v, 'flash', 0, 420, lin);
    v.shake = 16; this.tween(v, 'shake', 0, 480, lin);
    if (dmgText) this.floats.push({ x: v.x, y: v.y - 120, text: dmgText, color: '#ff6b5b', age: 0 });
    if (kill && !G.Assets.ok()) { this.tween(v, 'oy', 40, 500); this.tween(v, 'rot', dir * 0.9, 500); }
    if (kill) this.tween(v, 'alpha', 0, 800);
    await this.wait(300);
  };

  var DIE_ICON = '<span class="bd"><i class="on"></i><i></i><i class="on"></i><i></i><i class="on"></i><i></i><i class="on"></i><i></i><i class="on"></i></span>';
  Battle.prototype.waitClick = function (label) {
    var self = this, b = this.btn;
    return new Promise(function (res) {
      b.innerHTML = DIE_ICON; b.title = label; b.setAttribute('aria-label', label); b.classList.add('on');
      function done() { b.classList.remove('on'); b.onclick = null; document.removeEventListener('keydown', kd, true); res(); }
      function kd(ev) { if (ev.target && ev.target.tagName === 'INPUT') return; if (ev.code === 'Space') { ev.preventDefault(); ev.stopPropagation(); done(); } }
      b.onclick = done; document.addEventListener('keydown', kd, true);
    });
  };

  // 전투 화면을 먼저 열고, 굴리기 전에 거위발을 쓸지 고르게 한다 (true = 거위발 사용). 고른 뒤에도 화면은 열어 두고 play()가 이어받는다.
  Battle.prototype.preChoose = async function (e, o, reg) {     // reg(fn): 화면 밖 카드 버튼이 fn(true)로 '카드 사용'을 알린다(fn(null)=창 닫힘)
    this.setup(e, o);
    this.active = true; this.last = null;
    this.banner.textContent = o.title;
    this.resultEl.className = 'bresult';
    this.root.classList.add('show');
    await this.wait(450);
    var af = this.front(this.atkSide); af.mark = true;
    var self = this, b = this.btn;
    var use = await new Promise(function (res) {
      function done(v) { b.classList.remove('on'); b.onclick = null; document.removeEventListener('keydown', kd, true); if (reg) reg(null); res(v); }
      function kd(ev) { if (ev.target && ev.target.tagName === 'INPUT') return; if (ev.code === 'Space') { ev.preventDefault(); ev.stopPropagation(); done(false); } }
      b.innerHTML = DIE_ICON; b.title = '주사위 굴리기'; b.setAttribute('aria-label', '주사위 굴리기'); b.classList.add('on');
      b.onclick = function () { done(false); };
      document.addEventListener('keydown', kd, true);
      if (reg) reg(done);
    });
    af.mark = false; this.preOpen = true;
    return use;
  };

  // ───────── 전체 진행 ─────────
  Battle.prototype.play = async function (e, o) {
    var pre = this.preOpen; this.preOpen = false;
    this.setup(e, o);
    this.active = true; this.last = null;
    var self = this, root = this.root;
    this.banner.textContent = o.title;
    this.resultEl.className = 'bresult';
    root.classList.add('show');
    await this.wait(pre ? 150 : 450);

    var atkFront = this.front(this.atkSide), defFront = this.front(this.defSide);
    atkFront.mark = true;
    if (o.needClick && !pre) await this.waitClick(o.btnLabel || '주사위 굴리기!');
    else await this.wait(pre ? 250 : 500);
    atkFront.mark = false;

    // 1) 공격 측: 공격 모션 + 주사위 굴림
    await Promise.all([
      this.lunge(atkFront, this.atkSide === 'L' ? 1 : -1, 60, 800),
      this.rollDice(this.atkSide)
    ]);
    await this.resolveSide(this.atkSide, e.atk, o.subAtk);
    await this.wait(300);

    // 2) 방어 측: 방어 자세 + 주사위 굴림
    await Promise.all([
      this.hop(defFront),
      this.rollDice(this.defSide)
    ]);
    await this.resolveSide(this.defSide, e.def, o.subDef);
    await this.wait(550);

    // 3) 승패 강조
    var atkWins = e.kind === 'mob' ? e.win : (e.winner === e.who);
    var winSide = atkWins ? this.atkSide : this.defSide;
    var loseSide = winSide === 'L' ? 'R' : 'L';
    this.tot[winSide].win = true; this.tot[loseSide].win = false;
    this.tot[winSide].st = 0; this.tot[loseSide].st = 0;
    this.tween(this.tot[winSide], 'st', 1, 320, outBack); this.tween(this.tot[loseSide], 'st', 1, 320, outBack);
    await this.wait(400);

    // 4) 진 쪽이 쓰러진다(이긴 쪽의 따로 공격 동작은 없음)
    var loserIsMob = e.kind === 'mob' && winSide === 'L';
    await this.defeat(winSide, o.dmgText, loserIsMob);
    await this.wait(loserIsMob ? 500 : 650);                 // 결과 문구는 전투 화면을 닫은 뒤 보드 위에서 짧게 보여 준다
    root.classList.remove('show');
    await this.wait(300);
    this.active = false;
    this.reset();
  };

  // ───────── 그리기 ─────────
  Battle.prototype.draw = function (now) {
    var c = this.ctx, i;
    c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
    var A = G.Assets, far = !this.bossBg && A.bg('far');
    if (far) {
      // 원경·중경·바닥 3층: 멀수록 천천히 흔들려 약한 시차를 준다
      var dr = Math.sin(now / 3500);
      c.drawImage(far, Math.round(dr * 4) - 4, 0, W + 8, H);
      var mid = A.bg('mid'), fl = A.bg('floor');
      if (mid) c.drawImage(mid, Math.round(dr * 2) - 2, 0, W + 4, H);
      if (fl) c.drawImage(fl, 0, 0, W, H);
    } else if (this.bgImg) {
      c.drawImage(this.bgImg, 0, 0, W, H);
    } else this.drawFallbackBg(c, now);
    this.drawFront(c, now);
  };
  Battle.prototype.drawFallbackBg = function (c, now) {
    var i;
    c.fillStyle = this.bg[0]; c.fillRect(0, 0, W, 200);
    c.fillStyle = this.bg[1]; c.fillRect(0, 200, W, 200);
    c.fillStyle = this.bg[2];
    c.beginPath(); c.moveTo(0, 360);
    c.lineTo(90, 300); c.lineTo(180, 350); c.lineTo(290, 270); c.lineTo(400, 340); c.lineTo(520, 290); c.lineTo(640, 350); c.lineTo(720, 300); c.lineTo(800, 345);
    c.lineTo(800, 420); c.lineTo(0, 420); c.closePath(); c.fill();
    c.fillStyle = '#3a2e22'; c.fillRect(0, 420, W, H - 420);
    c.fillStyle = '#4a3b2b';
    for (i = 0; i < 40; i++) c.fillRect((i * 83) % W, 430 + (i * 37) % 150, 22, 6);
    c.fillStyle = '#2b2118'; c.fillRect(0, 418, W, 5);
  };
  Battle.prototype.drawFront = function (c, now) {
    var i;
    // 유닛 (뒤에서 앞으로)
    var sorted = this.units.slice().sort(function (a, b) { return a.y - b.y; });
    for (i = 0; i < sorted.length; i++) this.drawUnit(sorted[i], now);

    // 효과
    for (i = 0; i < this.fx.length; i++) this.drawSlash(this.fx[i]);

    // 주사위
    for (i = 0; i < this.dice.length; i++) this.drawDie(this.dice[i], now);

    // 합계 판
    this.drawTotal('L'); this.drawTotal('R');

    // 떠오르는 글자
    c.textAlign = 'center'; c.textBaseline = 'middle';
    for (i = 0; i < this.floats.length; i++) {
      var f = this.floats[i];
      c.font = 'bold ' + (f.size || 40) + 'px ' + this.font;
      c.globalAlpha = Math.max(0, 1 - f.age / (f.life || 1100));
      c.lineWidth = 8; c.strokeStyle = '#000'; c.strokeText(f.text, f.x, f.y);
      c.fillStyle = f.color; c.fillText(f.text, f.x, f.y);
    }
    c.globalAlpha = 1;
  };

  Battle.prototype.drawUnit = function (u, now) {
    var c = this.ctx;
    if (u.alpha <= 0.01) return;
    var bob = Math.sin(now / 320 + u.x) * 2;
    var sx = u.x + u.ox + (u.shake ? (Math.random() - 0.5) * u.shake : 0), sy = u.y + u.oy + bob;
    var sh = sheetOf(u.spr), A = G.Assets, im = sh && A.get(sh.n);
    var s = (sh && im ? sh.w : 12) * u.sc, hh = (sh && im ? sh.h : 12) * u.sc;
    c.save();
    c.globalAlpha = u.alpha * 0.35; c.fillStyle = '#000';
    c.beginPath(); c.ellipse(sx, u.y + 4, s * 0.3, s * 0.07, 0, 0, 6.283); c.fill();
    if (u.ring) { c.globalAlpha = u.alpha; c.lineWidth = 5; c.strokeStyle = u.ring; c.beginPath(); c.ellipse(sx, u.y + 4, s * 0.32, s * 0.09, 0, 0, 6.283); c.stroke(); }
    c.globalAlpha = u.alpha;
    c.translate(sx, sy - hh / 2 + 6 * u.sc); c.rotate(u.rot);
    if (u.flip) c.scale(-1, 1);
    if (sh && im) {
      var fi = this.poseFrame(u, now), fw = sh.fw, fh = sh.fh;
      c.drawImage(im, fi * fw, 0, fw, fh, -s / 2, -hh / 2, s, hh);
      if (u.flash > 0) { var wh = A.whiteOf(sh.n); c.globalAlpha = u.alpha * Math.min(1, u.flash) * 0.8; c.drawImage(wh, fi * fw, 0, fw, fh, -s / 2, -hh / 2, s, hh); }
    } else {
      c.drawImage(G.Sprites.get(fbKey(u.spr)), -s / 2, -hh / 2, s, hh);
      if (u.flash > 0) { c.globalAlpha = u.alpha * Math.min(1, u.flash); c.drawImage(tinted(fbKey(u.spr)), -s / 2, -hh / 2, s, hh); }
    }
    c.restore();
    if (u.mark) {
      c.fillStyle = '#e0b030'; c.strokeStyle = '#2b2118'; c.lineWidth = 3;
      var my = sy - hh - 14 + Math.sin(now / 160) * 5;
      c.beginPath(); c.moveTo(sx - 14, my - 16); c.lineTo(sx + 14, my - 16); c.lineTo(sx, my + 4); c.closePath(); c.fill(); c.stroke();
    }
  };

  // 포즈별 프레임 선택 (시트: 대기0-3 / 준비4 / 공격5-9 / 피격10-11 / 쓰러짐12-14)
  Battle.prototype.poseFrame = function (u, now) {
    var t = now - u.pt, a = G.Assets.ANIM;
    switch (u.pose) {
      case 'ready': return a.ready[0];
      case 'attack': return a.attack[Math.min(4, Math.floor(t / 70))];
      case 'hit': return a.hit[Math.min(1, Math.floor(t / 160))];
      case 'down': return a.down[Math.min(2, Math.floor(t / 180))];
      default: return a.idle[Math.floor(now / 160 + u.x) % 4];
    }
  };

  Battle.prototype.drawSlash = function (f) {
    var c = this.ctx, k = f.age / 320, A = G.Assets;
    var sl = A.get('fx_slash'), ht = A.get('fx_hit');
    if (sl && ht) {
      c.save(); c.imageSmoothingEnabled = true;
      var si = Math.min(4, Math.floor(k * 5)), hi = Math.min(3, Math.floor(k * 4));
      c.translate(f.x, f.y); if (f.dir < 0) c.scale(-1, 1);
      c.drawImage(sl, si * 128, 0, 128, 128, -128, -128, 256, 256);
      c.drawImage(ht, hi * 96, 0, 96, 96, -96 + 40, -96 + 30, 192, 192);
      c.restore(); return;
    }
    c.save(); c.globalAlpha = 1 - k; c.strokeStyle = '#fff'; c.lineCap = 'round';
    for (var i = 0; i < 3; i++) {
      c.lineWidth = 9 - i * 2;
      var off = (i - 1) * 26, len = 70 + 40 * k;
      c.beginPath(); c.moveTo(f.x - len * 0.5 * f.dir + off * 0.3, f.y - len * 0.5 + off); c.lineTo(f.x + len * 0.5 * f.dir + off * 0.3, f.y + len * 0.5 + off); c.stroke();
    }
    c.restore();
  };

  Battle.prototype.drawDie = function (d, now) {
    if (!d.vis) return;
    var c = this.ctx, t = d.t, idle = d.state === 'idle';
    var x = d.tx, y = d.ty, rot, face, s = d.size;
    if (idle) {                                              // 머리 위에서 살짝 둥둥
      y += Math.sin(now / 420 + d.ph) * 4; rot = Math.sin(now / 700 + d.ph) * 0.06; face = 0;
    } else {
      rot = (1 - t) * d.spin;
      y -= Math.abs(Math.sin(t * Math.PI * 3)) * 16 * (1 - t);   // 제자리에서 통통 튀며 돈다
      face = t < 0.82 ? ((Math.floor(now / 70) + d.seed) % 6) + 1 : d.val;
      if (t > 0.82) s *= 1 + 0.2 * Math.sin((t - 0.82) / 0.18 * Math.PI);   // 값이 나올 때 톡 커졌다 돌아온다
    }
    c.save(); c.translate(x, y); c.rotate(rot);
    c.fillStyle = 'rgba(0,0,0,0.3)'; c.fillRect(-s / 2 + 3, -s / 2 + 5, s, s);
    c.fillStyle = TONE[d.tone] || '#f7f1e1'; c.strokeStyle = '#2b2118'; c.lineWidth = 4;
    this.rr(c, -s / 2, -s / 2, s, s, 10); c.fill(); c.stroke();
    c.fillStyle = '#2b2118';
    if (!face) {
      c.font = 'bold ' + Math.round(s * 0.62) + 'px ' + this.font; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('?', 0, 2);
    } else {
      var pips = PIPS[face], g = s / 3.6;
      for (var i = 0; i < pips.length; i++) {
        var p = pips[i], px = (p % 3 - 1) * g, py = (Math.floor(p / 3) - 1) * g;
        c.beginPath(); c.arc(px, py, s * 0.075, 0, 6.283); c.fill();
      }
    }
    c.restore();
  };

  Battle.prototype.drawTotal = function (side) {
    var t = this.tot[side]; if (!t) return;
    var c = this.ctx, cx = side === 'L' ? 250 : 550, cy = 78;
    var s = Math.max(0.01, t.s) * (1 + 0.16 * (t.pulse || 0));
    c.save(); c.translate(cx, cy); c.scale(s, s);
    var w = 190, h = 78;
    c.globalAlpha = t.win === false ? 0.55 : 1;
    c.fillStyle = '#fff8e6'; c.strokeStyle = t.win === true ? '#e0b030' : '#2b2118'; c.lineWidth = t.win === true ? 6 : 4;
    this.rr(c, -w / 2, -h / 2, w, h, 14); c.fill(); c.stroke();
    c.fillStyle = '#2b2118'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = 'bold 36px ' + this.font; c.fillText('= ' + Math.round(t.num), 0, -11);
    c.font = '14px ' + this.font; c.fillText(t.sub || '', 0, 24, w - 12);
    // 승패 도장: 카드 오른쪽 아래에 WIN / LOSE 가 쾅 찍힌다
    if (t.win != null && t.st > 0) {
      var k = Math.min(1.4, t.st), win = t.win === true;
      c.save(); c.translate(w / 2 - 34, h / 2 - 2); c.rotate(-0.16); c.scale(k, k); c.globalAlpha = Math.min(1, t.st * 1.6) * (win ? 1 : 0.95);
      c.font = 'bold 34px ' + this.font; c.lineJoin = 'round'; c.lineWidth = 7; c.strokeStyle = '#1a1208';
      c.strokeText(win ? 'WIN' : 'LOSE', 0, 0); c.fillStyle = win ? '#ffd23f' : '#b9c3d8'; c.fillText(win ? 'WIN' : 'LOSE', 0, 0);
      c.restore();
    }
    c.restore();
  };

  Battle.prototype.rr = function (c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r);
    c.lineTo(x + w, y + h - r); c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r);
    c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y);
    c.closePath();
  };

  G.Battle = Battle;
})(window);
