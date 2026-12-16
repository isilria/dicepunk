/* 화면 진행: 파티 선택 → 대전 → 결과.
   규칙(Rules)이 돌려준 이벤트 배열을 순서대로 재생하며 화면(view)을 갱신한다. */
(function () {
  'use strict';
  var G = window, D = DATA, R = Rules, AIM = window.AI;
  var $ = function (id) { return document.getElementById(id); };
  var WHO = ['아군', '상대', '상대2', '상대3'], CLS = ['me', 'foe', 'foe2', 'foe3'];
  var TEAM = ['#4a9be8', '#e0564a', '#4cc47a', '#e8c040'];
  var humans = [0];
  var foeCount = 1, userName = '', humanCount = 1, hIdx = 0, hParties = [], hNames = [], ME = 0;                 // 상대 AI 수(1~3), 내 이름
  var LBPICK = false, LB = null;                                                                                   // 온라인 로비: 영웅 고르는 중인가 / 로비 상태
  var OL = null;                                                                                                   // 온라인 대전 정보 {code, me, ...} (없으면 null)
  function isLocalSeat(seat) { return OL ? seat === OL.me : !S.players[seat].ai; }                                  // 이 기기에서 사람이 직접 고르는 자리인가
  function na(f) { var r = []; for (var i = 0; i < 4; i++) r.push(f(i)); return r; }
  var UI_ATTR = { mu: '#ff8576', seong: '#74b8ff', pung: '#c9a2ff', chaek: '#74e08c', none: '#d4d9e2' };
  var ROLE_KEYS = ['atk', 'int', 'def'], ROLE_NAMES = ['공격', '지원', '방어'];
  var ATTR_TEXT = (function () {
    var b = D.CFG.ATTR_BONUS;
    return {
      mu: '소드 영웅 공격 +' + b + ' · 컵 영웅 지원 -' + b, chaek: '컵 영웅 지원 +' + b + ' · 소드 영웅 공격 -' + b,
      seong: '완드 영웅 방어 +' + b + ' · 디스크 영웅 이동 -' + b, pung: '디스크 영웅 이동 +' + b + ' · 완드 영웅 방어 -' + b,
      none: '논 속성은 보정이 없습니다'
    };
  })();

  var TIME_INFO = {
    morning: { name: '아침', icon: '<img class="tico" src="img/ui_time_morning.png" alt="">', color: '#ffc46b', text: '모든 이동 +' + D.CFG.MORNING_MOVE + ' · 아침 영웅 이동 +' + D.CFG.TB_MOVE },
    dusk:    { name: '노을', icon: '<img class="tico" src="img/ui_time_dusk.png" alt="">', color: '#ff9a7a', text: '모든 공격 +' + D.CFG.DUSK_ATK + ' · 노을 영웅 공격 +' + D.CFG.TB_ATK },
    night:   { name: '밤',   icon: '<img class="tico" src="img/ui_time_night.png" alt="">', color: '#9bb2ff', text: '순간이동 후보 -' + D.CFG.NIGHT_TELE_MINUS + ' · 달 영웅 지원 +' + D.CFG.TB_INT + ' · 별 영웅 방어 +' + D.CFG.TB_DEF }
  };

  var FAC_IMG = { '피지컬': 'fac_physical', '넷러너': 'fac_netrunner', '덱커': 'fac_decker' }, TIER_IMG = { '밸류어블 체스맨': 'tier_valuable', '노멀 체스맨': 'tier_normal', '베이직 체스맨': 'tier_basic' };
  var aic = function (k) { return '<img class="aico" src="img/attr_' + k + '.png" alt="">'; };      // 속성 아이콘

  var sel = [null, null, null];
  var budget = D.CFG.BUDGET_DEFAULT;
  function spent() { return sel.reduce(function (a, id) { return a + (id ? D.HERO_BY_ID[id].cost : 0); }, 0); }
  function highCnt() { return sel.filter(function (id) { return id && D.HERO_BY_ID[id].cost >= D.CFG.HIGH_COST; }).length; }
  function overFor(h) { var rest = sel.indexOf(null) >= 0; if (!rest) return false; if (spent() + h.cost > budget) return '예산 초과'; if (h.cost >= D.CFG.HIGH_COST && highCnt() >= D.CFG.MAX_HIGH) return '고비용 2명까지'; return false; }
  var S = null, view = null, board = null, battle = null, busy = false, speed = 0.85, balTok = 0;
  var bal = $('balloon');
  var themeId = 'seoul';
  function theme() { return D.THEMES[themeId]; }

  var FAST = false;                                                                                               // 재접속 되감기 중: 연출 없이 바로 결과만
  function sleep(ms) { if (FAST) return Promise.resolve(); return new Promise(function (r) { setTimeout(r, ms / speed); }); }

  // ───────── 주사위 표시 ─────────
  var PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
  function dieHTML(v, cls) {
    var h = '<div class="die ' + (cls || '') + '">';
    for (var i = 0; i < 9; i++) h += '<i' + (PIPS[v].indexOf(i) >= 0 ? ' class="on"' : '') + '></i>';
    return h + '</div>';
  }
  function diceHTML(arr, cls) { return arr.map(function (v) { return dieHTML(v, cls); }).join(''); }

  // ───────── 풍선창 ─────────

  // ── 카드 중앙 팝업과 기술·카드 이펙트 ──
  var cpEl = $('cardPop'), cpTok = 0;
  function playSheet(el, file, ms) {                       // 512프레임 8장 시트를 배경으로 재생
    el.style.backgroundImage = 'url(img/' + file + '.png)'; el.style.opacity = 1;
    var f = 0; el.style.backgroundPosition = '0 0';
    var iv = setInterval(function () { f++; if (f >= 8) { clearInterval(iv); el.style.opacity = 0; return; } el.style.backgroundPosition = (f * 100 / 7) + '% 0'; }, ms || 60);
  }
  // 카드·능력을 쓰면 화면 가운데로 카드가 "탁" 내려앉는다. 연속으로 쓰면 앞 카드가 번갈아 좌우로 조금씩 밀려난다.
  var fxCards = [], fxHost = $('fxCards'), CC_LIFE = 1900, CC_MAX = 5;
  function ccLayout() {
    var n = fxCards.length;
    fxCards.forEach(function (c, i) {
      var k = n - 1 - i;                                            // 0 = 가장 새 카드(맨 앞)
      var side = k % 2 ? -1 : 1, step = Math.ceil(k / 2);
      var x = k ? side * (34 + step * 28) : 0, r = k ? side * (4 + step * 3) : 0, sc = 0.6 - Math.min(k, 4) * 0.035, y = k * 3;
      c.el.style.zIndex = 10 + i;
      c.el.style.setProperty('--tf', 'translate(' + x + 'px,' + y + 'px) rotate(' + r + 'deg) scale(' + sc + ')');
      c.el.classList.toggle('back', k > 0);
    });
  }
  function ccRemove(c) {
    var i = fxCards.indexOf(c); if (i < 0) return; fxCards.splice(i, 1);
    c.el.classList.add('gone'); setTimeout(function () { if (c.el.parentNode) c.el.parentNode.removeChild(c.el); }, 420); ccLayout();
  }
  function castCard(kind, id) {                                      // kind: 'item'(아이템 카드) | 'ab'(영웅 특수능력)
    if (!fxHost || FAST) return;
    var el = document.createElement('div'), inner = '';
    if (kind === 'item') {
      var c = D.CARDS[id]; if (!c) return;
      el.className = 'cc item';
      inner = '<div class="cc-fx"></div><div class="cc-in"><div class="cc-bg"></div><img class="cc-art" src="img/ui_item_' + id + '.png" alt=""><img class="cc-frame" src="img/ui_item_card_frame.png" alt=""><div class="cc-tag">아이템</div><div class="cc-name">' + c.name + '</div><div class="cc-desc">' + c.desc + '</div></div>';
    } else {
      var h = D.HERO_BY_ID[id], a = D.ABILITIES[id]; if (!h || !a) return;
      el.className = 'cc ab'; el.style.setProperty('--ac', UI_ATTR[h.attr] || '#ffd36a');
      inner = '<div class="cc-fx"></div><div class="cc-in"><div class="cc-bg"></div><img class="cc-art" src="img/hero_' + id + '_portrait.png" alt=""><div class="cc-abf"></div><div class="cc-tag">특수능력 · ' + h.name + '</div><div class="cc-name">' + a.name + '</div><div class="cc-desc">' + a.desc + '</div></div>';
    }
    el.innerHTML = inner; fxHost.appendChild(el);
    var rec = { el: el }; fxCards.push(rec);
    while (fxCards.length > CC_MAX) ccRemove(fxCards[0]);
    ccLayout(); el.classList.add('drop'); void el.offsetWidth; el.classList.add('in');
    G.Sfx.play(kind === 'ab' ? 'card_slam_ab' : 'card_slam', 0.95); setTimeout(function () { G.Sfx.play('card_popup_in', 0.45); }, 60); playSheet(el.querySelector('.cc-fx'), 'fx_card_popup_in', 55);
    setTimeout(function () { ccRemove(rec); }, CC_LIFE);
    return rec;
  }
  function cardPopup(id) { castCard('item', id); }
  var pvRec = null;
  G.hideCardPreview = function () { if (pvRec) { try { ccRemove(pvRec); } catch (x) {} pvRec = null; } };
  G.castCardPreview = function (id) { G.hideCardPreview(); pvRec = castCard('item', id) || null; };      // 터치: 카드를 길게 누르면 쓸 때처럼 가운데에 띄운다(실제로 쓰지는 않음)
  function battleBgm() { return Math.random() < 0.5 ? 'bgm_battle' : 'bgm_battle_b'; }     // 일반 전투곡 2종을 섞어서
  function leadStackId(who) { var l = view.stacks[who]; var s = board.sel && board.sel.who === who ? vst(who, board.sel.sid) : null; return (s || l[0]).id; }
  var CARD_FX = { charm: 'fx_use_move', ration: 'fx_use_guard', powder: 'fx_use_bonus', shield: 'fx_use_foe', reroll: 'fx_use_adv', twin: 'fx_use_dice', atkdie: 'fx_use_dice', defdie: 'fx_use_dice',
    jet: 'fx_card_jet', odd: 'fx_card_virus_odd', even: 'fx_card_virus_even', swap: 'fx_card_swap', counter: 'fx_card_counter', format: 'fx_card_format', truce: 'fx_card_truce', selfdestruct: 'fx_card_selfdestruct', rollback: 'fx_card_rollback' };
  function cardFx(id, who, foe) {
    G.Sfx.play(id === 'reroll' ? 'card_use' : 'card_' + id, 0.9);
    var f = CARD_FX[id]; if (!f) return;
    var target = (id === 'odd' || id === 'even' || id === 'format') ? (foe != null ? foe : (who === 0 ? 1 : 0)) : who;
    var opt = f === 'fx_card_selfdestruct' ? { fw: 256, fh: 256, n: 12, ms: 90, scale: 1.2 } : { scale: 1.1 };
    board.stackFx(f, target, leadStackId(target), Object.assign({ delay: 350 }, opt));
  }
  var SKILL_FX = { atkDie: ['fx_use_dice', 'skill_dice'], defDie: ['fx_use_dice', 'skill_dice'], bonus: ['fx_use_bonus', 'skill_bonus'], adv: ['fx_use_adv', 'skill_adv'], foe: ['fx_use_foe', 'skill_foe'],
    guard: ['fx_use_guard', 'skill_guard'], move: ['fx_use_move', 'skill_move'], tele: ['fx_use_tele', 'skill_tele'], buffAtk: ['fx_use_bonus', 'skill_buff_atk'], buffDef: ['fx_use_guard', 'skill_buff_def'],
    buffInt: ['fx_use_bonus', 'skill_buff_int'], moveBuff: ['fx_use_move', 'skill_buff_move'], charge: ['fx_use_charge', 'skill_charge'], ring: ['fx_use_ring', 'skill_ring'],
    dieA: ['fx_use_dice', 'skill_dice'], dieD: ['fx_use_dice', 'skill_dice'], moveDie: ['fx_use_move', 'skill_move'], fixA: ['fx_use_bonus', 'skill_buff_atk'], fixD: ['fx_use_guard', 'skill_buff_def'], gs: ['fx_use_bonus', 'skill_buff_atk'], free: ['fx_use_tele', 'skill_tele'], peace: ['fx_use_adv', 'skill_adv'] };
  function abilityFx(hid, who, ab) {
    var q = SKILL_FX[ab.fx.k]; if (!q) return;
    var st = view.stacks[who].filter(function (s) { return s.heroes.indexOf(hid) >= 0; })[0] || view.stacks[who][0];
    G.Sfx.play(q[1], 0.9);
    if (st) board.stackFx(q[0], who, st.id, { scale: 1.15 });
    if (ab.fx.t) { G.Sfx.play(ab.fx.k === 'charge' ? 'aura_on' : 'aura_on', 0.7); }
  }
  // 좌표 보정기: 갈 수 있는 앞뒤 1~6칸을 하얗게 빛내고, 그 칸을 누르면 이동한다
  function pickCoord() {
    var st = pickSel(), tiles = [], seen = {};
    [-6, -5, -4, -3, -2, -1, 1, 2, 3, 4, 5, 6].forEach(function (d) { var to = R.coordTo(S, 0, st.id, d); if (to >= 0 && !seen[to]) { seen[to] = 1; tiles.push({ i: to, d: d }); } });
    var box = $('coordPick'); if (!tiles.length) return Promise.resolve(null);
    $('coordGrid').innerHTML = ''; box.classList.add('on'); G.Sfx.play('ui_click'); board.setFollow(true);
    $('coordCancel').onclick = function () { G.Sfx.play('ui_cancel'); board.endPick(null); };
    return board.pickTile(tiles).then(function (t) {
      box.classList.remove('on');
      if (!t) return null;
      G.Sfx.play('ui_confirm'); return { sid: st.id, d: t.d };
    });
  }
  function balloon(html, ms) {
    var my = ++balTok;
    bal.style.transition = 'none';
    bal.classList.remove('show');
    void bal.offsetWidth;
    bal.style.transition = '';
    bal.innerHTML = html;
    void bal.offsetWidth;
    bal.classList.add('show');
    return sleep(ms || 900).then(function () { if (my === balTok) bal.classList.remove('show'); });
  }
  function showHint(t) { var el = $('forkHint'); if (t) { el.textContent = t; el.classList.add('show'); } else el.classList.remove('show'); }
  function hideBalloon() { balTok++; bal.classList.remove('show'); }

  function addLog(text, cls) {
    var lg = $('log'), d = document.createElement('div');
    d.className = cls || ''; d.textContent = text;
    lg.appendChild(d);
    while (lg.children.length > 80) lg.removeChild(lg.firstChild);
    lg.scrollTop = lg.scrollHeight;
    floatLog(text, cls);
  }
  // 맵 아래쪽에 최근 기록이 잠깐 떠 있다가 스르륵 사라진다 (옆 패널 기록은 그대로 쌓임)
  function floatLog(text, cls) {
    var bl = $('boardLog'); if (!bl) return;
    var d = document.createElement('div'); d.className = 'bl ' + (cls || ''); d.textContent = text;
    bl.appendChild(d);
    while (bl.children.length > 5) bl.removeChild(bl.firstChild);
    setTimeout(function () { d.classList.add('old'); }, 7000);
    setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 8500);
  }
  // 위쪽 가운데: 지금 누구 차례인지
  function showTurnTag(who) {
    var t = $('turnTag'); if (!t) return;
    var mine = who === ME && (humanCount === 1 || OL);
    t.textContent = (mine ? '내 차례' : WHO[who] + ' 차례');
    t.style.setProperty('--tc', TEAM[who] || '#fff'); t.classList.toggle('mine', mine); t.classList.add('show');
  }

  // ───────── 기록(전적) ─────────
  function getRec() { try { return JSON.parse(localStorage.getItem('dicepunk_rec') || '{"w":0,"l":0}'); } catch (e) { return { w: 0, l: 0 }; } }
  function addRec(win) {
    var r = getRec(); if (win) r.w++; else r.l++;
    try { localStorage.setItem('dicepunk_rec', JSON.stringify(r)); } catch (e) {}
  }

  // ───────── 파티 선택 ─────────
  var fTier = '전체', fAttr = '전체', fType = '전체';
  var POSTERS = {}; D.HEROES.forEach(function (h) { POSTERS[h.id] = 1; });      // 모든 영웅이 포스터가 있다
  function moveText(h) { return h.stats.move === 2 ? '이동 4면×2' : '이동 6면×1'; }

  // 영웅 카드에 마우스를 올리면 뜨는 풍선(간단 설명 + 고유 능력)
  var tipEl = null;
  function tipHtml(h) {
    var ab = D.ABILITIES[h.id], a = D.ATTRS[h.attr];
    return '<h4><span style="color:' + UI_ATTR[h.attr] + '">' + aic(h.attr) + h.name + '</span><small><img class="fe" src="img/' + FAC_IMG[h.fac] + '.png" alt="">' + h.tier + ' · ' + h.fac + ' · ' + a.name + '</small></h4>' +
      '<div class="tst">' + [['이동', h.stats.move === 2 ? '4면×2' : '6면×1'], ['공격', h.stats.atk], ['방어', h.stats.def], ['지원', h.stats.int]].map(function (s) { return '<span><i>' + s[0] + '</i><em>' + s[1] + '</em></span>'; }).join('') + '</div><p class="typ"><b>' + h.fac + '</b> ' + (D.TYPES[h.fac] ? D.TYPES[h.fac].desc : '') + '</p><p>' + (D.DESC[h.id] || '') + '</p><div class="abil"><b>' + ab.name + '</b><span>' + ab.desc + '</span><small>재사용 ' + D.CFG.ABILITY_CD + '턴</small></div>';
  }
  // 창이 작으면 화면 전체를 비율대로 줄여서 잘리지 않게 한다(CSS zoom). 설명창 좌표는 화면(시각) 기준이라 zoom으로 나눠 쓴다.
  function UZ() { var z = parseFloat(document.documentElement.style.zoom); return z > 0 ? z : 1; }
  function fitWindow() { var se = document.getElementById('select'), baseH = se && !se.classList.contains('hidden') ? 800 : 720, z = Math.max(0.5, Math.min(1, innerWidth / 1100, innerHeight / baseH)); document.documentElement.style.zoom = z < 0.995 ? String(z) : ''; }
  window.addEventListener('resize', fitWindow); fitWindow();
  try { new MutationObserver(fitWindow).observe(document.getElementById('select'), { attributes: true, attributeFilter: ['class'] }); } catch (e) {}
  var touchPtr = false, armedHero = null;
  document.addEventListener('pointerdown', function (e) {
    touchPtr = e.pointerType === 'touch' || e.pointerType === 'pen';
    if (!e.target.closest || !e.target.closest('#select .card')) { armedHero = null; hideTip(); }
  }, true);
  function showTip(card, h) {
    var ov = $('select'); if (!tipEl) { tipEl = document.createElement('div'); tipEl.className = 'herotip'; ov.appendChild(tipEl); }
    var ab = D.ABILITIES[h.id], a = D.ATTRS[h.attr];
    tipEl.innerHTML = tipHtml(h);
    var Z = UZ(), r = card.getBoundingClientRect(), o = ov.getBoundingClientRect(), w = 250 * Z;
    var x = r.right + 10 > o.right - w - 8 ? r.left - w - 10 : r.right + 10;
    var sh = ov.querySelector('.sheet'), sr = sh ? sh.getBoundingClientRect() : null;       // 카드 판 바깥에 띄워 다른 카드를 가리지 않게
    var outside = false;
    if (sr) { if (sr.left - w - 12 >= 8) { x = sr.left - w - 12; outside = true; } else if (sr.right + w + 12 <= innerWidth - 8) { x = sr.right + 12; outside = true; } }
    if (!outside) x = Math.max(o.left + 8, Math.min(x, o.right - w - 8));
    tipEl.style.width = '250px'; tipEl.style.left = ((x - o.left) / Z) + 'px';
    var y = Math.max(8, Math.min(r.top - o.top, o.height - tipEl.offsetHeight * Z - 8));
    tipEl.style.top = (y / Z) + 'px'; tipEl.classList.add('on');
  }
  function hideTip() { if (tipEl) tipEl.classList.remove('on'); if (gTip) gTip.classList.remove('on'); }
  // 게임 중: 말(체스맨 묶음)이나 이름에 마우스를 올리면 능력치 말풍선(여러 명이면 순서대로 함께)
  var gTip = null;
  function showHeroTip(el, ids) {
    if (!gTip) { gTip = document.createElement('div'); gTip.className = 'herotip gtip'; document.body.appendChild(gTip); }
    gTip.innerHTML = ids.map(function (id, i) { return (ids.length > 1 ? '<div class="trole">' + ROLE_NAMES[i] + '</div>' : '') + tipHtml(D.HERO_BY_ID[id]); }).join('<hr>');
    var Z = UZ(), r = el.getBoundingClientRect(), w = 250 * Z; gTip.style.width = '250px';
    var x = r.left - w - 12; if (x < 8) x = Math.min(innerWidth - w - 8, r.right + 12);
    var sh = el.closest && el.closest('.sheet');                     // 영웅 선택창: 설명창을 카드 판 바깥에 띄워 다른 카드를 가리지 않게
    if (sh) { var sr = sh.getBoundingClientRect(); if (sr.left - w - 12 >= 8) x = sr.left - w - 12; else if (sr.right + w + 12 <= innerWidth - 8) x = sr.right + 12; }
    gTip.style.left = (x / Z) + 'px';
    var h = gTip.offsetHeight * Z; gTip.style.top = (Math.max(8, Math.min(r.top, innerHeight - h - 8)) / Z) + 'px'; gTip.classList.add('on');
  }
  function showCardTip(el, id) {
    if (!gTip) { gTip = document.createElement('div'); gTip.className = 'herotip gtip'; document.body.appendChild(gTip); }
    var c = D.CARDS[id];
    gTip.innerHTML = '<div class="trole">아이템 카드</div><b style="font-size:15px">' + c.name + '</b><div style="margin-top:6px;line-height:1.45">' + c.desc + '</div><div style="margin-top:6px;opacity:.85">판매가 ' + (D.SELL[id] || 0) + ' 크레딧' + (id === 'reroll' || id === 'selfdestruct' ? ' · 전투가 시작될 때 사용' : '') + '</div>';
    var Z = UZ(), r = el.getBoundingClientRect(), w = 270 * Z; gTip.style.width = '270px';
    var x = r.left - w - 12; if (x < 8) x = Math.min(innerWidth - w - 8, r.right + 12);
    gTip.style.left = (x / Z) + 'px';
    var h = gTip.offsetHeight * Z; gTip.style.top = (Math.max(8, Math.min(r.top, innerHeight - h - 8)) / Z) + 'px'; gTip.classList.add('on');
  }
  // 특수능력 설명: 이름 + 효과 + 쿨타임
  function showAbTip(el, hid, cd) {
    if (!gTip) { gTip = document.createElement('div'); gTip.className = 'herotip gtip'; document.body.appendChild(gTip); }
    var h = D.HERO_BY_ID[hid], a = D.ABILITIES[hid];
    gTip.innerHTML = '<div class="trole">' + h.name + ' · 특수능력</div><b style="font-size:15px">' + a.name + '</b><div style="margin-top:6px;line-height:1.45">' + a.desc + '</div><div style="margin-top:6px;opacity:.85">' + a.short + (cd > 0 ? ' · 대기 ' + cd + '턴' : ' · 사용 가능') + '</div>';
    var Z = UZ(), r = el.getBoundingClientRect(), w = 270 * Z; gTip.style.width = '270px';
    var x = r.left + r.width / 2 - w / 2; x = Math.max(8, Math.min(innerWidth - w - 8, x));
    gTip.style.left = (x / Z) + 'px';
    var hh = gTip.offsetHeight * Z; gTip.style.top = (Math.max(8, r.top - hh - 10) / Z) + 'px'; gTip.classList.add('on');
  }
  function bindTip(el, ids) { el.onmouseenter = function () { showHeroTip(el, ids); }; el.onmouseleave = hideTip; }
  function renderSelect() {
    hideTip();
    var slots = $('slots'), cards = $('cards'), firstEmpty = sel.indexOf(null);
    var bb = $('budget'), sp = spent(); bb.innerHTML = '';
    var lab = document.createElement('span'); lab.className = 'bl'; lab.textContent = '예산'; bb.appendChild(lab);
    D.CFG.BUDGETS.forEach(function (B) {
      var bt = document.createElement('button'); bt.className = 'fchip' + (B === budget ? ' on' : ''); bt.textContent = B + '점';
      if (LBPICK) { bt.disabled = true; if (B !== budget) bt.style.opacity = '.35'; } else bt.onclick = function () { budget = B; if (spent() > budget) sel = [null, null, null]; renderSelect(); }; bb.appendChild(bt);
    });
    var meter = document.createElement('div'); meter.className = 'bmeter';
    var bar = document.createElement('i'); bar.style.width = Math.min(100, sp / budget * 100) + '%'; meter.appendChild(bar); bb.appendChild(meter);
    var bt2 = document.createElement('b'); bt2.className = 'bnum'; bt2.textContent = sp + ' / ' + budget + '점 (남은 ' + (budget - sp) + ')'; bb.appendChild(bt2);
    slots.innerHTML = '';
    ROLE_NAMES.forEach(function (rn, i) {
      var d = document.createElement('div');
      d.className = 'slot' + (i === firstEmpty ? ' next' : '') + (sel[i] ? ' filled' : '');
      var h = sel[i] ? D.HERO_BY_ID[sel[i]] : null;
      d.innerHTML = (h ? '<img src="img/hero_' + h.id + '_portrait.png" alt="">' : '') + '<div class="stx"><span>' + rn + ' 자리</span><b>' + (h ? aic(h.attr) + h.name : '비어 있음') + '</b></div>';
      d.onclick = function () { sel[i] = null; renderSelect(); };
      slots.appendChild(d);
    });
    cards.innerHTML = '';
    var NEWF = ['assassin', 'mage', 'support'];
    NEWF.map(function (id) { return D.HERO_BY_ID[id]; }).filter(Boolean).concat(D.HEROES.filter(function (h) { return NEWF.indexOf(h.id) < 0; })).forEach(function (h) {
      if (fTier !== '전체' && h.tier !== fTier) return;
      if (fAttr !== '전체' && h.attr !== fAttr) return;
      if (fType !== '전체' && h.fac !== fType) return;
      var used = sel.indexOf(h.id) >= 0, a = D.ATTRS[h.attr], ab = D.ABILITIES[h.id];
      var blocked = !used && !!overFor(h), why = blocked ? overFor(h) : '';
      var c = document.createElement('div');
      c.className = 'card' + (used ? ' used' : '') + (blocked ? ' blocked' : ''); if (blocked && why !== true) c.setAttribute('data-why', why);
      var box = document.createElement('div'); box.className = 'pbox';
      var im = document.createElement('img'); im.loading = 'lazy'; im.alt = h.name;
      im.src = POSTERS[h.id] ? 'img/poster_' + h.id + '.jpg' : 'img/hero_' + h.id + '_portrait.png';
      if (!POSTERS[h.id]) im.className = 'por';
      box.appendChild(im);
      var tg = document.createElement('span'); tg.className = 'tier t' + D.TIER_NO[h.tier]; tg.innerHTML = '<img class="tb" src="img/' + TIER_IMG[h.tier] + '.png" alt="">' + D.TIER_SHORT[h.tier]; box.appendChild(tg);
      var cb = document.createElement('span'); cb.className = 'cost c' + (h.cost >= 9 ? 'h' : h.cost >= 6 ? 'm' : 'l'); cb.textContent = h.cost; box.appendChild(cb);
      var fe = document.createElement('img'); fe.className = 'fac'; fe.src = 'img/' + FAC_IMG[h.fac] + '.png'; fe.alt = h.fac; fe.title = h.fac; box.appendChild(fe);
      c.appendChild(box);
      var b = document.createElement('b'); b.style.color = UI_ATTR[h.attr]; b.innerHTML = aic(h.attr) + h.name; c.appendChild(b);
      c.onmouseenter = function () { showTip(c, h); }; c.onmouseleave = function () { if (!touchPtr) hideTip(); };   // 터치에서는 설명이 눌러둔 채로 남게
      c.onclick = function () {
        if (used || blocked) return;
        if (touchPtr && armedHero !== h.id) { armedHero = h.id; showTip(c, h); return; }   // 터치: 첫 번째 누름은 설명만, 같은 카드를 다시 누르면 선택
        var k = sel.indexOf(null); if (k < 0) return; armedHero = null; sel[k] = h.id; renderSelect();
      };
      cards.appendChild(c);
    });
    // 거르기 칩
    var fl = $('filters'); fl.innerHTML = '';
    var mk = function (label, cur, setf, color) {
      var bt = document.createElement('button'); bt.className = 'fchip' + (cur ? ' on' : ''); bt.innerHTML = label;
      if (color) bt.style.setProperty('--fc', color);
      bt.onclick = function () { setf(); renderSelect(); }; fl.appendChild(bt);
    };
    [['전체', '전체'], ['밸류어블 체스맨', '밸류어블'], ['노멀 체스맨', '노멀'], ['베이직 체스맨', '베이직']].forEach(function (t) { mk(t[1], fTier === t[0], function () { fTier = t[0]; }); });
    var sp = document.createElement('i'); sp.className = 'fsep'; fl.appendChild(sp);
    mk('전체', fAttr === '전체', function () { fAttr = '전체'; });
    ['mu', 'seong', 'pung', 'chaek', 'none'].forEach(function (k) { mk(aic(k) + D.ATTRS[k].name, fAttr === k, function () { fAttr = k; }, UI_ATTR[k]); });
    var sp2 = document.createElement('i'); sp2.className = 'fsep'; fl.appendChild(sp2);
    ['전체', '피지컬', '넷러너', '덱커'].forEach(function (k) { mk(k, fType === k, function () { fType = k; }); });
    if (!cards.children.length) cards.innerHTML = '<div class="empty">조건에 맞는 영웅이 없어요</div>';
    var full = sel.indexOf(null) < 0;
    $('btnStart').disabled = !full;
    $('btnStart').textContent = LBPICK ? '준비 완료' : hIdx < humanCount - 1 ? '다음 플레이어 ▶' : '게임 시작!';
    $('selTitle').textContent = LBPICK ? '출격 준비 · ' + theme().name + ' · 방 ' + LB.code : '출격 준비 · ' + theme().name + (humanCount > 1 ? ' · 플레이어 ' + (hIdx + 1) + ' / ' + humanCount : '');
    $('selBack').textContent = LBPICK ? '방으로' : '맵 다시 고르기';
    var r = getRec(), tot = humanCount + foeCount;
    if (LBPICK) { $('rec').textContent = full ? '준비 완료를 누르면 방에 올라가요. 모두 준비되면 방장이 시작해요.' : ''; return; }
    $('rec').textContent = (full ? '체스맨 3명이 각자 따로 출발합니다. ' + (humanCount > 1 ? '사람 ' + humanCount + '명이 한 화면에서 번갈아 해요(핫시트). ' : '') + (foeCount ? 'AI ' + foeCount + '명도 같은 예산 ' + budget + '점으로 편성해요. ' : '') + '각자 싸우는 ' + tot + '인전! ' : '') + (humanCount > 1 ? '' : '전적 ' + r.w + '승 ' + r.l + '패');
  }

  // ───────── 표시 상태 / HUD ─────────
  function makeView() {
    var mobs = {}; for (var k in S.mobs) mobs[k] = true;
    return { stacks: S.players.map(function (p) { return p.stacks.map(function (s) { return { id: s.id, heroes: s.heroes.slice(), pos: s.pos, skip: s.skip, tideAt: null }; }); }),
             hp: S.players.map(function (p) { return p.hp; }), turn: 0, mapAttr: null, mobs: mobs, taken: {}, buff: na(function () { return 0; }), secretSeen: false,
             cards: na(function (i) { return S.players[i] ? S.players[i].cards.slice() : []; }), cd: na(function () { return {}; }), fx: na(function () { return {}; }), credits: na(function () { return 0; }), gang: na(function () { return null; }), traps: na(function () { return null; }), dur: na(function () { return {}; }), ring: na(function () { return 0; }), curse: na(function () { return null; }), truce: 0, vehPos: S.vehicle ? S.vehicle.pos : -1, vehShown: false, vehAct: na(function () { return 0; }) };
  }
  function renderPanels(active) {
    var PID = ['pP', 'pA', 'pC', 'pD'];
    $('pgrid').className = S.players.length > 2 ? 'g4' : '';
    PID.forEach(function (id, w) { $(id).style.display = w < S.players.length ? '' : 'none'; });
    S.players.forEach(function (pl, who) {
      var p = S.players[who], el = $(PID[who]);
      var hp = view.hp[who], pct = Math.max(0, hp / D.CFG.HP_MAX * 100);
      var lead = Math.min(D.GOAL, Math.max.apply(null, view.stacks[who].map(function (s) { return D.PROG[s.pos]; })));
      var rows = view.stacks[who].map(function (st, si) {
        var names = st.heroes.map(function (id, i) {
          var h = D.HERO_BY_ID[id];
          return '<span class="hn" data-h="' + id + '" style="color:' + UI_ATTR[h.attr] + '">' + D.ATTRS[h.attr].sym + h.name + '</span>';
        }).join(' · ');
        var where = D.MAP[st.pos].blk >= 0 ? '갈래 길' : st.pos + '칸';
        return '<div><em>' + (view.stacks[who].length > 1 ? '말' + (si + 1) : '한 말') + '</em>' + names + '<span style="margin-left:auto">' + where + (st.skip > 0 ? ' (쉼)' : '') + (st.tideAt === st.pos ? ' (만조)' : '') + '</span></div>';
      }).join('');
      var chips = '';
      if (view.buff[who] > 0) chips += '<span class="chip">북 +' + view.buff[who] + '</span>';
      var fx = view.fx[who] || {};
      if (fx.moveAdv) chips += '<span class="chip">이동 2회</span>';
      if (fx.moveBonus) chips += '<span class="chip">부적 +' + fx.moveBonus + '</span>';
      if (fx.defDie) chips += '<span class="chip">방어 +' + fx.defDie + '개</span>';
      if (fx.tele) chips += '<span class="chip">순간이동 준비</span>';
      if (fx.trap) chips += '<span class="chip">함정 설치 준비</span>';
      if (view.traps[who]) chips += '<span class="chip">함정 ' + view.traps[who].turns + '턴</span>';
      if (view.vehAct[who] > 0) chips += '<span class="chip veh"><img src="img/icon_vehicle.png" alt="">탈 것 ' + view.vehAct[who] + '턴</span>';
      if (fx.atkDie) chips += '<span class="chip">공격 +' + fx.atkDie + '개</span>';
      if (fx.nextBonus) chips += '<span class="chip">판정 +' + fx.nextBonus + '</span>';
      if (fx.fightPlus) chips += '<span class="chip">화약 +' + fx.fightPlus + '</span>';
      if (fx.adv) chips += '<span class="chip">판정 2회</span>';
      if (fx.guard) chips += '<span class="chip">방호 -' + fx.guard + '</span>';
      if (fx.foeMinus) chips += '<span class="chip">방패 -' + fx.foeMinus + '</span>';
      var BI = { atk: [0, '공격'], def: [1, '방어'], int: [2, '지원'], move: [3, '이동'], charge: [4, '돌격'] }, dd = view.dur[who] || {};
      for (var bk in BI) if (dd[bk] && dd[bk].t > 0) chips += '<span class="chip"><i class="bicon" style="background-position:-' + BI[bk][0] * 16 + 'px 0"></i>' + BI[bk][1] + (bk === 'charge' ? '' : ' +' + dd[bk].n) + ' · ' + dd[bk].t + '턴</span>';
      if (view.ring[who] > 0) chips += '<span class="chip"><i class="bicon" style="background-position:-80px 0"></i>누적 +' + view.ring[who] + '</span>';
      if (dd.rollback && dd.rollback.t > 0) chips += '<span class="chip">롤백 ' + dd.rollback.t + '턴</span>';
      if (dd.counter && dd.counter.t > 0) chips += '<span class="chip">카운터 ' + dd.counter.t + '턴</span>';
      if (view.curse[who]) chips += '<span class="chip">' + (view.curse[who].par ? '홀수' : '짝수') + ' 바이러스 ' + view.curse[who].t + '턴</span>';
      if (view.truce > 0) chips += '<span class="chip">휴전 ' + Math.ceil(view.truce / 2) + '턴</span>';
      if (fx.twin) chips += '<span class="chip">주사위 +' + fx.twin + '개</span>';
      if (fx.jet) chips += '<span class="chip">제트 부스터</span>';
      if (fx.swap) chips += '<span class="chip">데이터 스왑</span>';
      chips += '<span class="chip cr"><img src="img/ui_credit.png" alt="">' + (view.credits[who] || 0) + '</span>';
      if (view.gang[who]) chips += '<span class="chip gg" title="' + D.GANGS[view.gang[who].k].desc + '">' + D.GANGS[view.gang[who].k].name + ' · ' + view.gang[who].turns + '턴</span>';
      if (who !== ME && view.cards[who].length) chips += '<span class="chip">카드 ' + view.cards[who].length + '장</span>';
      el.className = 'panel ' + CLS[who] + (S.players.length > 2 ? ' mini' : '') + (active === who ? ' active' : '');
      el.innerHTML = '<h3>' + (who === ME && (humanCount === 1 || OL) ? WHO[ME] + ' (나)' : WHO[who]) + '<small title="순서: 공격 → 지원 → 방어">골까지 ' + Math.max(0, Math.ceil(D.GOAL - lead)) + '칸</small></h3><div class="prog"><i style="width:' + Math.min(100, lead / D.GOAL * 100) + '%"></i></div>' +
        (D.CFG.HP_ON ? '<div class="hpbar"><i class="' + (pct <= 30 ? 'low' : '') + '" style="width:' + pct + '%"></i></div>' : '') +
        '<div class="roles">' + rows + '</div><div class="chips">' + chips + '</div>';
      Array.prototype.forEach.call(el.querySelectorAll('.hn'), function (n) { bindTip(n, [n.getAttribute('data-h')]); });
    });
  }
  function vst(who, sid) { var l = view.stacks[who]; for (var i = 0; i < l.length; i++) if (l[i].id === sid) return l[i]; return null; }
  var selSid = 1;                                  // 내가 고른 말
  function pickSel() {                             // 선택한 말이 사라졌거나 쉬는 중이면 첫 번째 움직일 수 있는 말로
    var st = vst(ME, selSid);
    if (!st || st.skip > 0) { var l = view.stacks[ME].filter(function (x) { return x.skip === 0; }); st = l[0] || view.stacks[ME][0]; selSid = st.id; }
    return st;
  }
  var lastActive = 0;
  function refresh(active) { if (active !== undefined) lastActive = active; board.active = lastActive; if (lastActive === ME && view) { pickSel(); board.sel = { who: ME, sid: selSid }; } renderPanels(lastActive); updateAttrBar(); }
  function updateAttrBar() {
    var a = view.mapAttr, el = $('attrbar');
    if (D.CFG.TIME_ATTR) {
      var ti = TIME_INFO[a];
      el.innerHTML = ti ? '<b style="color:' + ti.color + '">' + ti.icon + ' ' + ti.name + '</b> — ' + ti.text : '시간대: 곧 시작합니다';
      return;
    }
    el.innerHTML = a ? '맵 속성: <b style="color:' + UI_ATTR[a] + '">' + aic(a) + D.ATTRS[a].name + '</b> — ' + ATTR_TEXT[a]
                     : '맵 속성: 없음 (깃발 타일을 밟으면 바뀝니다)';
  }

  // ───────── 전투 풍선 ─────────
  function sideSub(s) {
    var t = '주사위 ' + s.dice.reduce(function (a, b) { return a + b; }, 0);
    if (s.support) t += ' + 지원 ' + s.support;
    if (s.mod) t += (s.mod > 0 ? ' + ' : ' - ') + '속성 ' + Math.abs(s.mod);
    if (s.buff) t += ' + 북 ' + s.buff;
    if (s.extra) t += ' + 능력·화약 ' + s.extra;
    if (s.shield) t += ' - 방패 ' + s.shield;
    if (s.adv) t += ' (2회 중 높은 쪽)';
    return t;
  }
  function sumOf(a) { return a.reduce(function (x, y) { return x + y; }, 0); }
  // 전투 연출(battle.js)에 넘길 문구와 구성
  function fightOpts(e) {
    var who = e.who, o = { needClick: isLocalSeat(who) };
    if (e.kind === 'mob') {
      o.leftTeam = TEAM[who]; o.mob = { name: e.mob, boss: e.boss, grade: e.mob === D.MOB_TYPES.B.name ? 'B' : 'C' };
      o.title = (e.boss ? '보스전! ' : '전투! ') + WHO[who] + ' ' + e.atk.hero + ' vs ' + e.mob;
      o.subAtk = sideSub(e.atk);
      o.subDef = '주사위 ' + sumOf(e.def.dice) + (e.def.bonus ? ' + 방비 ' + e.def.bonus : '') + (e.def.wear ? ' - 지침 ' + e.def.wear : '') + (e.def.shield ? ' - 방패 ' + e.def.shield : '');
      o.btnLabel = e.boss ? '보스에게 도전! 주사위 굴리기' : '주사위 굴리기!';
      if (e.win) { o.dmgText = ''; o.resultText = who === ME && humanCount === 1 ? '승리! ' + e.mob + ' 격파' : WHO[who] + (humanCount > 1 ? ' ' : '이(가) ') + e.mob + ' 격파'; o.good = who === ME; }
      else { o.dmgText = e.hpLoss ? '-' + e.hpLoss + ' HP' : ''; o.resultText = (who === ME && humanCount === 1 ? '패배… ' : WHO[who] + '이(가) 막혔다! ') + (e.rout ? '시작점으로 귀환!' : (e.push ? e.push + '칸 후퇴' : '버텼다! 후퇴 없음') + (e.guard ? ' (지연 -' + e.guard + ')' : '')); o.good = who !== ME; }
    } else {
      o.leftTeam = TEAM[who]; o.rightTeam = TEAM[e.foe];
      o.title = '교전! ' + WHO[who] + ' 공격 vs ' + WHO[e.foe] + ' 방어';
      o.subAtk = sideSub(e.atk); o.subDef = sideSub(e.def);
      o.btnLabel = '교전! 주사위 굴리기';
      o.dmgText = D.CFG.HP_ON ? '-' + e.dmg + ' HP' : '';
      o.resultText = WHO[e.winner] + ' 승리! ' + WHO[e.winner === who ? e.foe : who] + ' ' + (e.rout ? '시작점으로 귀환!' : (e.push ? e.push + '칸 후퇴' : '버텼다! 후퇴 없음') + (e.guard ? ' (지연 -' + e.guard + ')' : ''));
      o.good = e.winner === ME || (who !== ME && e.foe !== ME);
    }
    return o;
  }

  // 예/아니오 질문 (게임판 위 풍선)
  function askYesNo(q, sub, yesL, noL) {
    return new Promise(function (resolve) {
      var box = $('askBox'); box.querySelector('.aq').textContent = q; box.querySelector('.as').textContent = sub || '';
      var y0 = $('askYes').textContent, n0 = $('askNo').textContent; if (yesL) $('askYes').textContent = yesL; if (noL) $('askNo').textContent = noL;
      var done = function (v) { $('askYes').textContent = y0; $('askNo').textContent = n0; box.classList.remove('show'); $('askYes').onclick = $('askNo').onclick = null; document.removeEventListener('keydown', key); setTimeout(function () { resolve(v); }, 180); };
      var key = function (ev) { if (ev.key === 'y' || ev.key === 'Y' || ev.key === 'Enter') done(true); else if (ev.key === 'n' || ev.key === 'N' || ev.key === 'Escape') done(false); };
      $('askYes').onclick = function () { done(true); }; $('askNo').onclick = function () { done(false); };
      document.addEventListener('keydown', key);
      box.classList.add('show');
    });
  }

  // 갱단 고용 창: 카드를 팔아 크레딧을 모으고 고용한다. 결과 {hire, sell:[손패 번호]}
  function askGang(e) {
    return new Promise(function (resolve) {
      var g = D.GANGS[e.k], pop = $('gangPop'), cards = view.cards[e.who].slice(), sold = {}, base = view.credits[e.who] || 0;
      pop.querySelector('.gp-title').textContent = '갱단 거점 · ' + g.name;
      pop.querySelector('.gcard').innerHTML = '<img class="gart" src="img/ui_gang_' + e.k + '.png" alt=""><div class="gdesc">' + g.desc + '</div><div class="gname">' + g.name + '</div><div class="ptag price"><img src="img/ui_credit.png" alt=""><span>' + g.price + '</span></div>';
      var right = pop.querySelector('.gp-right');
      function total() { var t = base; for (var k in sold) t += D.SELL[cards[k]] || 0; return t; }
      function draw() {
        var tt = total(), ok = tt >= e.price;
        var html = '<div class="gcredit"><img src="img/ui_credit.png" alt=""><b>' + tt + '</b><span>크레딧' + (tt !== base ? ' (카드 판매 +' + (tt - base) + ')' : '') + '</span></div>' +
          '<div class="gsub">내 아이템 카드 <small>누르면 팔기 / 다시 누르면 취소</small></div><div class="gsell">';
        for (var i = 0; i < D.CFG.HAND_MAX; i++) {
          var id = cards[i];
          if (!id) { html += '<div class="gs empty"></div>'; continue; }
          html += '<button class="gs' + (sold[i] ? ' on' : '') + '" data-i="' + i + '"><img src="img/card_' + id + '.png" alt=""><b>' + D.CARDS[id].name + '</b><span class="ptag"><img src="img/ui_credit.png" alt=""><span>+' + (D.SELL[id] || 0) + '</span></span></button>';
        }
        html += '</div><div class="gnote">' + (ok ? '고용하면 크레딧 ' + (tt - e.price) + ' 남아요' : '크레딧이 ' + (e.price - tt) + ' 모자라요') + '</div>' +
          '<div class="gbtns"><button class="pill" id="gpHire"' + (ok ? '' : ' disabled') + '>고용하기</button><button class="pill ghost" id="gpPass">그냥 지나가기</button></div>';
        right.innerHTML = html;
        right.querySelectorAll('.gs[data-i]').forEach(function (b) { b.onclick = function () { var i = +b.getAttribute('data-i'); if (sold[i]) delete sold[i]; else sold[i] = true; draw(); }; });
        $('gpHire').onclick = function () { done(true); }; $('gpPass').onclick = function () { done(false); };
      }
      var key = function (ev) { if (ev.key === 'Enter' && total() >= e.price) done(true); else if (ev.key === 'Escape' || ev.key === 'n' || ev.key === 'N') done(false); };
      function done(hire) {
        var sell = []; for (var k in sold) sell.push(+k);
        pop.classList.remove('show'); document.removeEventListener('keydown', key);
        setTimeout(function () { resolve({ hire: hire, sell: hire ? sell : [] }); }, 220);
      }
      draw(); document.addEventListener('keydown', key); pop.classList.add('show');
    });
  }

  // ───────── 이벤트 재생 ─────────
  // 주사위가 게임판 오른쪽에서 날아와 판 위에서 구른 뒤 숫자가 나온다
  var fadeTok = 0;
  async function rollAnim(who, dice) {
    if (FAST) return;
    var layer = $('diceLayer'), n = dice.length, W = layer.clientWidth || 600, H = layer.clientHeight || 400, SZ = 64;
    var dur = 1550 / speed, tok = ++fadeTok;
    layer.innerHTML = '';
    G.Sfx.play('dice_shake', 0.8);
    var els = [], shs = [], rnd = function (a, b) { return a + Math.random() * (b - a); };
    for (var i = 0; i < n; i++) {
      var el = document.createElement('div'); el.className = 'fdie';
      el.innerHTML = dieHTML(1 + Math.floor(Math.random() * 6), 'lg');
      layer.appendChild(el); els.push(el);
      var fx = W * 0.5 + (i - (n - 1) / 2) * (SZ + 22) + rnd(-14, 14) - SZ / 2, fy = H * 0.52 + rnd(-26, 26) - SZ / 2;
      var sx = W + 90, sy = fy - rnd(80, 170), mx = fx + rnd(60, 120), my = fy - rnd(10, 30), spin = (Math.random() < .5 ? -1 : 1) * rnd(540, 900);
      var T = function (x, y, r, s) { return 'translate(' + x + 'px,' + y + 'px) rotate(' + r + 'deg) scale(' + s + ')'; };
      var sh = document.createElement('div'); sh.className = 'dshadow'; layer.insertBefore(sh, layer.firstChild); shs.push(sh);
      var gy = fy + SZ - 10, SX = 14, TS = function (x, s) { return 'translate(' + (x + SX) + 'px,' + gy + 'px) scale(' + s + ')'; };
      sh.animate([
        { transform: TS(sx, .5), opacity: 0, offset: 0 },
        { transform: TS(sx - 60, .5), opacity: .18, offset: .08 },
        { transform: TS(mx, .72), opacity: .26, offset: .6 },
        { transform: TS(fx + 8, 1), opacity: .55, offset: .78 },
        { transform: TS(fx - 6, .82), opacity: .32, offset: .88 },
        { transform: TS(fx, 1), opacity: .5, offset: 1 }
      ], { duration: dur, easing: 'cubic-bezier(.3,.6,.25,1)', fill: 'forwards', delay: i * 70 / speed });
      el.animate([
        { transform: T(sx, sy, 0, 1.25), opacity: 0, offset: 0 },
        { transform: T(sx - 60, sy + 10, spin * .1, 1.25), opacity: 1, offset: .08 },
        { transform: T(mx, my, spin * .62, 1.05), offset: .6 },
        { transform: T(fx + 8, fy + 4, spin * .86, 1), offset: .78 },
        { transform: T(fx - 6, fy - 16, spin * .95, 1.04), offset: .88 },
        { transform: T(fx, fy, spin, 1), offset: 1 }
      ], { duration: dur, easing: 'cubic-bezier(.3,.6,.25,1)', fill: 'forwards', delay: i * 110 / speed });
    }
    var t0 = Date.now();
    while (Date.now() - t0 < dur * 0.8) {
      els.forEach(function (e) { e.innerHTML = dieHTML(1 + Math.floor(Math.random() * 6), 'lg'); });
      await new Promise(function (r) { setTimeout(r, 75); });
    }
    els.forEach(function (e, k) { e.innerHTML = dieHTML(dice[k], 'lg'); });
    await new Promise(function (r) { setTimeout(r, Math.max(0, dur * 0.2 + n * 110 / speed)); });
    G.Sfx.play('dice_land', 0.9);
    els.forEach(function (e) { e.classList.add('landed'); });
    setTimeout(function () { if (tok === fadeTok) els.concat(shs).forEach(function (e) { e.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 450, fill: 'forwards' }); }); }, 1100 / speed);
    setTimeout(function () { if (tok === fadeTok) layer.innerHTML = ''; }, 1600 / speed);
  }

  var lastTile = [0, 0, 0, 0];
  async function playOne(e) {
    var who = e.who;
    switch (e.t) {
      case 'turn':
        view.turn = who; refresh(who); showTurnTag(who);
        addLog('▶ ' + WHO[who] + ' 차례', 'sys');
        if (S.players[who].ai || (OL && who !== ME)) { G.Sfx.play('turn', 0.6); await balloon('<div class="bt" style="color:' + TEAM[who] + '">' + WHO[who] + ' 차례</div>', 500); }
        break;
      case 'skip':
        view.stacks[who].forEach(function (x) { x.skip = 0; }); refresh();
        addLog(WHO[who] + ': 매복에서 빠져나오느라 한 턴 쉼', CLS[who]);
        await balloon('<div class="bt">' + WHO[who] + ' 매복 중…</div><div class="sub">이번 턴은 쉽니다</div>', 1100);
        break;
      case 'roll': {
        board.sel = { who: who, sid: e.sid };
        if (who === 1) { /* 상대가 고른 말 */ }
        view.stacks[who].forEach(function (x) { if (x.id !== e.sid && x.skip > 0) x.skip = 0; });
        await rollAnim(who, e.dice);
        var s = e.dice.join(' + ') + (e.bonus ? (e.bonus > 0 ? ' + ' : ' - ') + Math.abs(e.bonus) : '') + (e.charm ? ' + 부적 ' + e.charm : '') + (e.adv ? ' (2회 중 높은 쪽)' : '') + (e.kind === 2 ? ' [4면×2]' : '') + (e.dbl ? ' + 같은 눈! ' + e.dbl : '') + (e.gang ? ' - 용역깡패 ' + e.gang : '');
        if (e.veh && view.vehAct[who] > 0) view.vehAct[who]--;
        if (e.veh) s += ' (탈 것 주사위 포함)';
        addLog(WHO[who] + ' 이동 ' + e.total + '칸 (' + s + ')', CLS[who]);
        await balloon('<div class="bt">' + e.total + '칸 전진!</div><div class="sub">' + s + (e.bonus ? ' (속성 보정 포함)' : '') + '</div>', 650);
        break;
      }
      case 'step':
        vst(who, e.sid).pos = e.to; refresh();
        await board.moveTo(who, e.sid, e.to, 300 / speed);
        board.tileFx('land', Math.round(e.to)); lastTile[who] = Math.round(e.to);
        break;
      case 'fight':
        view.buff[who] = 0; if (e.kind === 'pvp') view.buff[e.foe] = 0;
        [who].concat(e.kind === 'pvp' ? [e.foe] : []).forEach(function (w) {      // 전투에 쓰인 능력/카드 표시를 지운다
          var f = view.fx[w]; if (!f) return;
          f.nextBonus = 0; f.fightPlus = 0; f.adv = false; f.foeMinus = 0; if (w === who) f.atkDie = 0;
        });
        addLog(e.kind === 'mob' ? (WHO[who] + ' vs ' + e.mob + ': ' + e.atk.total + ' 대 ' + e.def.total + (e.win ? ' 승' : ' 패'))
                                : ('교전: ' + e.atk.total + ' 대 ' + e.def.total + ' → ' + WHO[e.winner] + ' 승'), CLS[who]);
        if (e.atk.snipe || (e.def && e.def.snipe)) addLog('저격수 효과: 상대 합계 -' + (e.atk.snipe || e.def.snipe), 'sys');
        refresh();
        hideBalloon();
        if (e.kind === 'mob') { var ft = D.MAP[lastTile[who]]; board.tileFx(ft && ft.type === 'boss' ? 'boss' : 'mob', lastTile[who]); G.Sfx.play('mob'); }
        G.Bgm.play(e.boss ? 'bgm_boss' : battleBgm()); if (e.boss) G.Sfx.play('boss_appear');
        var fo = fightOpts(e);
        if (!FAST) await battle.play(e, fo);
        G.Sfx.play(fo.good ? 'win_battle' : 'lose_battle');
        G.Bgm.play(theme().bgm);
        {   // 진 쪽이 있으면 전투 화면을 나온 뒤 1초짜리 짧은 문구만 띄운다
          var lw = e.kind === 'mob' ? (e.win ? -1 : who) : (e.winner === who ? e.foe : who);
          if (lw >= 0) {
            var pm = e.rout ? '시작점으로 이동' : (e.push ? e.push + '칸 후퇴' : '후퇴 없음');
            await balloon('<div class="bt" style="color:' + (lw === ME ? '#ff9a8c' : '#ffd27a') + '">' + (lw === ME && humanCount === 1 ? '패배' : WHO[lw] + ' 패배') + ': ' + pm + '</div>', 1000);
          }
        }
        break;
      case 'mobdown':
        delete view.mobs[e.tile]; refresh();
        break;
      case 'push':
        vst(who, e.sid).pos = e.to; refresh();
        if (e.reason === 'rout') {
          addLog(WHO[who] + ' 대패! 시작점으로 귀환', CLS[who]);
          await board.teleport(who, e.sid, e.to);
          break;
        }
        addLog(WHO[who] + ' ' + (e.from - e.to) + '칸 후퇴', CLS[who]);
        if (e.reason === 'cliff') { board.tileFx('cliff', e.from); G.Sfx.play('cliff'); }
        if (e.reason === 'cliff') await balloon('<div class="bt">ICE!</div><div class="sub">' + (e.from - e.to) + '칸 밀려났다 (방화벽)</div>', 800);
        await board.moveTo(who, e.sid, e.to, 720 / speed);
        break;
      case 'warp':
        if (e.kind === 'transfer') { addLog(WHO[who] + ' 환승! ' + e.from + ' → ' + e.to, CLS[who]); await balloon('<div class="bt">환승!</div><div class="sub">' + (e.to - e.from) + '칸 앞으로 이동</div>', 900); }
        else if (e.kind === 'manhole') { addLog(WHO[who] + ' 맨홀로 이동 ' + e.from + ' → ' + e.to, CLS[who]); await balloon('<div class="bt">맨홀!</div><div class="sub">' + (e.to > e.from ? (e.to - e.from) + '칸 앞' : (e.from - e.to) + '칸 뒤') + '로 튀어나왔다</div>', 900); }
        else if (e.secret) { view.secretSeen = true; addLog(WHO[who] + ' 비밀 구역 발견!', CLS[who]); await balloon('<div class="bt">비밀 구역!</div><div class="sub">숨겨진 샛길로 떨어졌다</div>', 1000); }
        else if (e.back) { addLog(WHO[who] + ' 비밀 구역 탈출 → ' + e.to + '번 칸', CLS[who]); await balloon('<div class="bt">출구!</div><div class="sub">본선으로 복귀했다</div>', 900); }
        else { addLog(WHO[who] + ' 지름길 이용! ' + e.from + ' → ' + e.to, CLS[who]); await balloon('<div class="bt">지름길!</div><div class="sub">샛길로 ' + (e.to - e.from) + '칸 건너뜀</div>', 900); }
        board.tileFx('warp', e.from, { from: 0, count: 6 }); G.Sfx.play('warp');
        await sleep(420);
        vst(who, e.sid).pos = e.to; refresh();
        await board.teleport(who, e.sid, e.to);
        board.tileFx('warp', e.to, { from: 6, count: 6 });
        await sleep(420);
        break;
      case 'treasure':
        board.tileFx('treasure', e.tile); G.Sfx.play('treasure');
        addLog(WHO[who] + ' 보급상자 획득! ' + (D.CFG.HP_ON ? 'HP +' + D.CFG.TREASURE_HEAL + ', ' : '') + '다음 전투 +' + D.CFG.TREASURE_BUFF, CLS[who]);
        view.taken[e.tile] = true; refresh();
        await balloon('<div class="bt">보급상자!</div><div class="sub">' + (D.CFG.HP_ON ? 'HP +' + D.CFG.TREASURE_HEAL + ' · ' : '') + '다음 전투 +' + D.CFG.TREASURE_BUFF + '</div>', 900);
        break;
      case 'hp':
        view.hp[who] = e.hp; refresh();
        if (e.delta) board.floatText(who, (e.delta > 0 ? '+' : '') + e.delta, e.delta > 0 ? '#7fe08a' : '#ff7b6b');
        await sleep(350);
        break;
      case 'respawn':
        view.hp[who] = e.hp; view.buff[who] = 0; vst(who, e.sid).pos = 0; refresh();
        addLog(WHO[who] + ' 쓰러져 시작점으로 귀환', CLS[who]);
        await balloon('<div class="bt">' + WHO[who] + ' 쓰러짐!</div><div class="sub">시작점으로 돌아가 HP ' + e.hp + '로 회복</div>', 1200);
        if (D.MAP[e.from].blk >= 0) await board.teleport(who, e.sid, 0); else await board.moveTo(who, e.sid, 0, 900 / speed);
        break;
      case 'phase': {
        var ti = TIME_INFO[e.phase], first = view.mapAttr == null;
        view.mapAttr = e.phase; refresh();
        if (board.setPhase) board.setPhase(e.phase);
        if (e.tile != null) { board.tileFx('flag', e.tile); }
        G.Sfx.play(first ? 'turn' : 'flag', 0.7);
        addLog((first ? '시간대: ' : (e.tile != null ? '시간 조작! ' : '시간이 흘러 ')) + ti.name + (first ? '' : '이(가) 되었다') + ' — ' + ti.text, 'sys');
        if (first) { await balloon('<div class="bt" style="color:' + ti.color + '">' + ti.icon + ' ' + ti.name + '</div><div class="sub">' + ti.text + '</div>', 1300); }
        else await balloon('<div class="bt" style="color:' + ti.color + '">' + (e.tile != null ? '시간 조작! ' : '') + ti.icon + ' ' + ti.name + '이 되었다</div><div class="sub">' + ti.text + '</div>', 1800);
        break;
      }
      case 'attr':
        view.mapAttr = e.attr; refresh();
        if (e.tile != null) { board.tileFx('flag_' + e.attr, e.tile); board.tileFx('attrchg_' + e.attr, e.tile, { delay: 200 }); } G.Sfx.play('flag');
        addLog('맵 속성이 ' + D.ATTRS[e.attr].sym + ' ' + D.ATTRS[e.attr].name + '(으)로 바뀜', 'sys');
        await balloon('<div class="bt" style="color:#8a1f12">맵 속성 변경 ' + D.ATTRS[e.attr].sym + ' ' + D.ATTRS[e.attr].name + '</div><div class="sub">' + ATTR_TEXT[e.attr] + '</div>', 1500);
        break;
      case 'supply':
        board.tileFx('supply', e.tile); G.Sfx.play('supply');
        view.taken[e.tile] = true; refresh();
        addLog(WHO[who] + ' 아이템 칸! 카드 획득 기회', CLS[who]);
        break;
      case 'buff':
        if (D.MAP[lastTile[who]] && D.MAP[lastTile[who]].type === 'drum') { board.tileFx('drum', lastTile[who]); G.Sfx.play('drum'); }
        view.buff[who] = e.v; refresh();
        addLog(WHO[who] + ' 전투강화! 다음 전투 +' + e.v, CLS[who]);
        await balloon('<div class="bt">전투강화!</div><div class="sub">다음 전투 +' + e.v + '</div>', 800);
        break;
      case 'parcel':
        board.tileFx('parcel', e.tile); G.Sfx.play('parcel');
        addLog(WHO[who] + ' 슬라이드 +3칸', CLS[who]);
        await balloon('<div class="bt">슬라이드!</div><div class="sub">3칸 더 전진</div>', 800);
        break;
      case 'ambush':
        board.tileFx('ambush', vst(who, e.sid).pos); G.Sfx.play('ambush');
        vst(who, e.sid).skip = 1; refresh();
        addLog(WHO[who] + ' 매복에 걸림! 다음 턴 쉼', CLS[who]);
        await balloon('<div class="bt">매복!</div><div class="sub">이 체스맨은 다음 턴을 쉽니다</div>', 1000);
        break;
      case 'event': {
        board.tileFx('event', lastTile[who]); G.Sfx.play('event');
        var tx = { card: ['랜덤 이벤트!', '아이템 카드 발견'], fwd: ['랜덤 이벤트!', '지름길 정보, 2칸 전진'], back: ['랜덤 이벤트…', '2칸 후퇴'], heal: ['랜덤 이벤트!', '약초 발견, HP +3'], hurt: ['안개 속 습격…', 'HP -2'], guard: ['랜덤 이벤트!', '지연 감소 획득, 다음 전투에서 지면 후퇴 2칸 줄임'] }[e.kind];
        addLog(WHO[who] + ' 랜덤: ' + tx[1], CLS[who]);
        await balloon('<div class="bt">' + tx[0] + '</div><div class="sub">' + tx[1] + '</div>', 1000);
        break;
      }
      case 'tileBias':
        board.tileFx(e.bias === 'hi' ? 'clover' : 'spade', e.tile); G.Sfx.play(e.bias === 'hi' ? 'clover' : 'spade');
        addLog(WHO[who] + (e.bias === 'hi' ? ' 클로버! 다음 이동 주사위가 높게 나옵니다' : ' 스페이드… 다음 이동 주사위가 낮게 나옵니다'), CLS[who]);
        await balloon('<div class="bt">' + (e.bias === 'hi' ? '♣ 클로버!' : '♠ 스페이드…') + '</div><div class="sub">다음 이동 주사위 ' + (e.bias === 'hi' ? '높은 눈만' : '낮은 눈만') + '</div>', 1000);
        break;
      case 'bless':
        board.tileFx('bless', e.tile); G.Sfx.play('bless');
        addLog(WHO[who] + ' 신의 축복! 아이템 카드를 가득 채움', CLS[who]);
        await balloon('<div class="bt">✦ 신의 축복!</div><div class="sub">아이템 카드를 가득 채웁니다</div>', 1000);
        break;
      case 'curse':
        board.tileFx('curse', e.tile); G.Sfx.play('curse_tile');
        addLog(WHO[who] + ' 신의 저주… 아이템 카드 ' + e.lost + '장 잃음', CLS[who]);
        await balloon('<div class="bt">☠ 신의 저주…</div><div class="sub">아이템 카드를 모두 잃습니다</div>', 1000);
        break;
      case 'arena':
        board.tileFx('arena', e.tile); G.Sfx.play('arena');
        addLog(WHO[who] + ' 아레나! 지나가는 말도 싸워야 합니다', CLS[who]);
        await balloon('<div class="bt">⚔ 아레나!</div><div class="sub">이 칸을 지나는 말은 멈춰서 싸웁니다</div>', 900);
        break;
      case 'split': {
        var ps = vst(who, e.sid); ps.heroes = e.heroes.slice();
        view.stacks[who].push({ id: e.newSid, heroes: [e.hero], pos: e.pos, skip: ps.skip });
        board.copyDisp(who, e.sid, e.newSid);
        if (who === ME) selSid = e.newSid;
        addLog(WHO[who] + ' ' + D.HERO_BY_ID[e.hero].name + ' 파티에서 분리', CLS[who]);
        refresh(); renderActions();
        await sleep(250);
        break;
      }
      case 'rerollUse': { addLog((who === ME && humanCount === 1 ? '내' : WHO[who]) + ' 거위발 사용! 전투 주사위를 두 번 굴립니다', CLS[e.who]); G.Sfx.play('card_use', 0.8); break; }
      case 'rerollAsk': case 'rerollNo': case 'passAsk': case 'passNo': case 'forkAsk': case 'gangAsk': case 'specialAsk': break;
      case 'stall': {
        view.taken[e.tile] = true; board.tileFx(D.MAPID + '_special', e.tile);
        addLog(WHO[who] + ' 포장마차에서 한 끼!', CLS[who]);
        if (who === ME) await balloon('<div class="bt">포장마차!</div><div class="sub">카드를 하나 얻는다</div>', 800);
        break;
      }
      case 'stallCredit':
        view.credits[who] = e.credits; refresh(); renderActions();
        addLog(WHO[who] + ' 손패가 가득 차 크레딧 +' + e.v, CLS[who]);
        if (who === ME) await balloon('<div class="bt">크레딧 +' + e.v + '</div><div class="sub">손패가 가득 차서 대신 받았다</div>', 1000);
        break;
      case 'tideStuck': {
        var vt = vst(who, e.sid); if (vt) vt.tideAt = e.tile;
        board.tileFx(D.MAPID + '_special', e.tile); refresh(); renderActions();
        addLog(WHO[who] + ' 만조에 갇힘! 주사위 2개가 같은 눈이어야 탈출', CLS[who]);
        await balloon('<div class="bt">만조!</div><div class="sub">물에 갇혔다. 다음 차례부터 주사위 2개가 같은 눈이면 탈출</div>', 1500);
        break;
      }
      case 'tideTry': {
        board.sel = { who: who, sid: e.sid };
        await rollAnim(who, e.dice);
        if (e.ok) {
          var vt2 = vst(who, e.sid); if (vt2) vt2.tideAt = null; refresh(); renderActions();
          addLog(WHO[who] + ' 같은 눈(' + e.dice.join('·') + ')! 만조 탈출', CLS[who]);
          await balloon('<div class="bt">탈출!</div><div class="sub">' + e.dice.join(' · ') + ' — 같은 눈이 나왔다</div>', 900);
        } else {
          addLog(WHO[who] + ' 탈출 실패 (' + e.dice.join('·') + ') ' + e.n + '/3', CLS[who]);
          await balloon('<div class="bt">못 나왔다</div><div class="sub">' + e.dice.join(' · ') + ' — 시도 ' + e.n + '/' + D.CFG.TIDE_TRIES + (e.n >= D.CFG.TIDE_TRIES ? ' (다음 차례는 그냥 나갈 수 있어요)' : '') + '</div>', 1200);
        }
        break;
      }
      case 'tideFree': {
        var vt3 = vst(who, e.sid); if (vt3) vt3.tideAt = null; refresh(); renderActions();
        addLog(WHO[who] + ' 물이 빠졌다! 이동 가능', CLS[who]);
        await balloon('<div class="bt">물이 빠졌다!</div><div class="sub">이번 차례는 그대로 이동할 수 있다</div>', 1000);
        break;
      }
      case 'cardSell': {
        view.credits[who] = e.credits; refresh(); renderActions();
        addLog(WHO[who] + ' ' + D.CARDS[e.card].name + ' 카드를 팔아 크레딧 +' + e.v, CLS[who]);
        break;
      }
      case 'gangHire': {
        var gg = D.GANGS[e.k];
        view.credits[who] = e.credits; view.gang[who] = { k: e.k, turns: e.turns, pos: e.pos }; refresh(); renderActions();
        board.tileFx('event', e.pos);
        addLog(WHO[who] + ' ' + gg.name + ' 고용! (' + e.turns + '턴, ' + gg.short + ')', CLS[who]);
        await balloon('<div class="bt">' + (who === ME && humanCount === 1 ? '' : WHO[who] + ' ') + gg.name + ' 고용!</div><div class="sub">' + gg.desc + '</div>', 1500);
        break;
      }
      case 'gangBusy':
        if (who === ME) await balloon('<div class="bt">이미 갱단을 고용 중</div><div class="sub">한 번에 한 팀만 쓸 수 있어요</div>', 1000);
        break;
      case 'gangPoor':
        if (who === ME) await balloon('<div class="bt">크레딧이 모자라요</div><div class="sub">' + D.GANGS[e.k].name + ' ' + e.price + ' · 보유 ' + e.credits + ' (카드를 다 팔아도 ' + (e.credits + e.sell) + ')</div>', 1300);
        break;
      case 'turret': {
        var tv = e.victim;
        board.tileFx('cliff', e.tile); addLog(WHO[who] + ' 포탑 사격! 2칸 밀려남', CLS[who]);
        await balloon('<div class="bt">포탑 사격!</div><div class="sub">' + WHO[tv] + ' 말이 2칸 밀려났다</div>', 1000);
        break;
      }
      case 'gangFreeze': {
        var vf = vst(e.victim, e.sid); if (vf) vf.skip = 1;
        board.tileFx('ambush', e.tile); refresh();
        addLog('사이버 암살단! ' + WHO[e.victim] + ' 선두 말이 한 턴 쉼', CLS[who]);
        await balloon('<div class="bt">암살단 제압!</div><div class="sub">' + WHO[e.victim] + '의 선두 말이 한 턴 쉽니다</div>', 1000);
        break;
      }
      case 'gangEnd':
        view.gang[who] = null; refresh();
        addLog(D.GANGS[e.k].name + ' 계약 종료 (' + WHO[who] + ')', CLS[who]);
        break;
      case 'route': if (e.alt && !S.players[e.who].ai) addLog('갈래 길로 진입', CLS[e.who]); break;
      case 'passYes': addLog(WHO[who] + ' 같은 편을 만나 멈춤', CLS[who]); break;
      case 'mergeAsk': {
        board.sel = { who: who, sid: e.sid }; board.setFollow(true); refresh();
        var names = e.heroes.map(function (id, i) { return ROLE_NAMES[i] + ' ' + D.HERO_BY_ID[id].name; }).join(' → ');
        var rm = mergeRec(who);                                                           // 기록에 이미 있는 결정(재접속)
        if (!rm && OL && who !== ME) {                                                    // 온라인: 다른 사람의 결정은 올라온 기록에서 받는다
          if (olGone(who)) rm = { y: false, fr: false };
          else { var men = await olRecv(who, 'merge'); rm = men ? men.d : { y: false, fr: false }; }
        }
        var yes = rm ? rm.y : (e.pre ? true : await askYesNo('파티를 맺을까요?', names));
        if (yes) {
          // 순서 고르기: 묶음끼리 합칠 때는 두 덩이 중 어느 쪽이 앞(공격 자리)에 설지만 고른다
          var nm = function (arr) { return arr.map(function (id) { return D.HERO_BY_ID[id].name; }).join('·'); };
          var fr = false;
          if (e.a && e.b) {
            var one = e.a.length === 1 && e.b.length === 1;
            var q2 = one ? '누가 앞(공격)에 설까요?' : '어느 쪽이 맨 앞에 설까요?';
            var optA = e.a.concat(e.b), optB = e.b.concat(e.a);
            var lab = function (arr) { return arr.map(function (id, i) { return ROLE_NAMES[i] + ' ' + D.HERO_BY_ID[id].name; }).join(' → '); };
            // 예 = 기존 파티가 앞, 아니오 = 도착한 말이 앞
            var pickA = rm ? !rm.fr : await askYesNo(q2, '앞에서부터 공격 → 지원 → 방어 순서예요', lab(optA), lab(optB));
            fr = !pickA;
          }
          if (OL && !rm) Net.post(ME, { k: 'merge', y: true, fr: fr });
          await play(R.mergeNow(S, who, e.sid, e.into, fr));
        }
        else { if (OL && !rm) Net.post(ME, { k: 'merge', y: false, fr: false }); R.refuseMerge(S, who, e.sid, e.into); addLog('따로 진행합니다', CLS[who]); }
        break;
      }
      case 'merge': {
        var into = vst(who, e.into); into.heroes = e.heroes.slice();
        view.stacks[who] = view.stacks[who].filter(function (x) { return x.id !== e.sid; });
        board.dropDisp(who, e.sid);
        if (who === ME && selSid === e.sid) selSid = e.into;
        board.sel = { who: who, sid: e.into };
        addLog(WHO[who] + ' 합류! 순서: ' + e.heroes.map(function (id, i) { return ROLE_NAMES[i] + ' ' + D.HERO_BY_ID[id].name; }).join(' → '), CLS[who]);
        refresh(); renderActions();
        await balloon('<div class="bt">합류!</div><div class="sub">' + e.heroes.map(function (id, i) { return ROLE_NAMES[i] + ' ' + D.HERO_BY_ID[id].name; }).join(' → ') + '</div>', 1100);
        break;
      }
      case 'hand':
        view.cards[who] = e.cards; view.dur[who] = e.dur || {}; view.ring[who] = e.ring || 0; view.curse[who] = e.curse || null; view.truce = e.truce || 0; view.cd[who] = e.cd; view.fx[who] = e.fx; view.credits[who] = e.credits || 0; view.gang[who] = e.gang || null; view.traps[who] = e.trap || null; refresh(); renderActions();
        break;
      case 'ability': {
        var ab = D.ABILITIES[e.hero], hn = D.HERO_BY_ID[e.hero].name;
        addLog((WHO[who] === hn ? '' : WHO[who] + ' ') + hn + ' 능력 발동: ' + ab.name + ' (' + ab.short + ')', CLS[who]);
        castCard('ab', e.hero);
        abilityFx(e.hero, who, ab);
        await sleep(900);
        break;
      }
      case 'card': {
        var cd0 = D.CARDS[e.card];
        addLog(WHO[who] + ' 카드 사용: ' + cd0.name + ' (' + cd0.desc + ')', CLS[who]);
        cardPopup(e.card);
        cardFx(e.card, who, e.foe);
        await sleep(760);
        break;
      }
      case 'cardWipe': {
        addLog(WHO[who] + ' 시스템 포맷! 내 카드 ' + (e.mine ? 1 : 0) + '장, 상대 카드 ' + e.theirs.length + '장 삭제', CLS[who]);
        break;
      }
      case 'coord': {
        addLog(WHO[who] + ' 좌표 보정: ' + e.from + ' → ' + e.to + '칸', CLS[who]);
        board.stackFx('fx_use_tele', who, e.sid, { scale: 0.9 });
        await sleep(300);
        vst(who, e.sid).pos = e.to; board.setDisp(who, e.sid, e.to); refresh(); lastTile[who] = e.to;
        board.stackFx('fx_use_tele', who, e.sid, { scale: 0.9 });
        await sleep(500);
        break;
      }
      case 'blastUse': {
        addLog(WHO[who] + ' 자폭 프로토콜 발동!', CLS[who]);
        cardPopup('selfdestruct'); cardFx('selfdestruct', who);
        await sleep(1500);
        break;
      }
      case 'blast': {
        addLog('자폭! 두 말 모두 시작점으로', CLS[who]);
        var bs = [[who, e.sid], [e.foe, e.oid]];
        bs.forEach(function (q) { var vv = vst(q[0], q[1]); if (vv) vv.pos = 0; board.setDisp(q[0], q[1], 0); });
        refresh();
        await balloon('<div class="bt">자폭!</div><div class="sub">두 말이 시작점으로 돌아갔다</div>', 1000);
        break;
      }
      case 'rollback': {
        addLog(WHO[who] + ' 롤백 패치! 진 전투를 무효로 하고 다시 붙는다', CLS[who]);
        G.Sfx.play('card_rollback', 0.9);
        board.stackFx('fx_card_rollback', who, (view.stacks[who][0] || {}).id);
        await balloon('<div class="bt">롤백 패치!</div><div class="sub">진 전투를 되감고 다시 붙는다</div>', 1000);
        break;
      }
      case 'counter': {
        addLog(WHO[who] + ' 카운터 해킹! 이긴 상대도 후퇴', CLS[who]);
        break;
      }
      case 'truceEnd': addLog('휴전 종료', CLS[0]); break;
      case 'blastAsk': break;
      case 'cardget': {
        var cg = D.CARDS[e.card];
        addLog(WHO[who] + ' 카드 획득: ' + cg.name, CLS[who]);
        if (who === ME) await balloon('<div class="bt">카드 획득!</div><div class="sub">' + cg.name + ' · ' + cg.desc + '</div>', 1000);
        break;
      }
      case 'cardfull':
        addLog(WHO[who] + ' 손패가 가득 차 카드를 못 받음', CLS[who]);
        break;
      case 'teleport': {
        addLog(WHO[who] + ' 순간이동! ' + e.from + ' → ' + e.to + (e.cands.length > 1 ? ' (후보 ' + e.cands.length + '곳 중 가장 먼 곳)' : ' (무작위)'), CLS[who]);
        await balloon('<div class="bt">순간이동!</div><div class="sub">' + (e.cands.length > 1 ? '후보 ' + e.cands.length + '곳 중 가장 앞쪽' : '무작위 칸으로') + '</div>', 900);
        board.tileFx('teleport_out', e.from); G.Sfx.play('warp');
        await sleep(520);
        vst(who, e.sid).pos = e.to; refresh();
        await board.teleport(who, e.sid, e.to);
        board.tileFx('teleport_in', e.to); lastTile[who] = e.to;
        await sleep(520);
        break;
      }
      case 'trapSet':
        view.traps[who] = { pos: e.tile, turns: D.CFG.TRAP_TURNS }; refresh();
        board.tileFx('trap_set', e.tile); G.Sfx.play('card_use', 0.8);
        addLog(WHO[who] + ' 함정 설치! (' + D.CFG.TRAP_TURNS + '턴 유지)', CLS[who]);
        await sleep(450);
        break;
      case 'trapHit': {
        var vict = who; if (vst(e.victim, e.sid)) vst(e.victim, e.sid).pos = e.tile; refresh();
        board.tileFx('trap_hit', e.tile); G.Sfx.play('mob');
        addLog(WHO[e.victim] + ' 함정에 걸림! ' + D.CFG.TRAP_SKIP + '턴 쉼', CLS[e.victim]);
        view.traps[vict] = null; refresh();
        await balloon('<div class="bt">함정!</div><div class="sub">' + D.CFG.TRAP_SKIP + '턴 쉽니다</div>', 1000);
        break;
      }
      case 'trapEnd':
        view.traps[who] = null; board.tileFx('trap_end', e.pos); refresh();
        addLog(WHO[who] + ' 함정이 사라짐', 'sys');
        break;
      case 'passFight':
        addLog(WHO[who] + ' 지나가다 상대와 마주침! 교전', CLS[who]);
        await balloon('<div class="bt">마주쳤다!</div><div class="sub">지나가던 길에서 교전</div>', 700);
        break;
      case 'vehicle':
        view.vehShown = true; view.vehAct[who] = D.CFG.VEHICLE_TURNS; refresh();
        board.tileFx('vehicle_get', e.tile); G.Sfx.play('treasure');
        addLog(WHO[who] + ' 탈 것 발견! ' + D.CFG.VEHICLE_TURNS + '턴 동안 이동 주사위 +1', CLS[who]);
        await balloon('<div class="bt">탈 것 발견!</div><div class="sub">호버 택시 · ' + D.CFG.VEHICLE_TURNS + '턴 동안 이동 주사위 +1개</div>', 1300);
        break;
      case 'vehicleEnd':
        view.vehAct[who] = 0; refresh();
        addLog(WHO[who] + ' 탈 것 효과 끝', 'sys');
        break;
      case 'win':
        board.tileFx('goal', D.GOAL); G.Sfx.play('goal');
        refresh();
        break;
    }
  }

  async function play(events) {
    for (var i = 0; i < events.length; i++) await playOne(events[i]);
  }

  // ───────── 대전 진행 ─────────
  function setRoll(on) { $('btnRoll').disabled = !on; renderActions(); }

  // 내 능력/카드 버튼 (내 차례이고 연출 중이 아닐 때만 누를 수 있다)
  function renderActions() {
    var ab = $('abRow'), cr = $('cdRow'), sr = $('stRow'), sp = $('spRow');
    if (!S || !view) { ab.innerHTML = ''; cr.innerHTML = ''; sr.innerHTML = ''; sp.innerHTML = ''; return; }
    $('items').querySelector('.ttl').innerHTML = '내 아이템 카드<span class="ttlcr" title="크레딧: 갱단 거점에서 카드를 팔아 모읍니다"><img src="img/ui_credit.png" alt="">' + (view.credits[ME] || 0) + '</span>';
    var can = !busy && S.winner === null && S.turn === ME && !$('btnRoll').disabled && R.usable(S, ME).length > 0;
    ab.innerHTML = ''; cr.innerHTML = ''; sr.innerHTML = ''; sp.innerHTML = '';
    var cur = pickSel();
    renderPieces(can);
    // 파티 풀기: 고른 말이 2명 이상일 때 한 명씩 떼어낸다
    if (cur.heroes.length > 1) {
      var l = document.createElement('span'); l.className = 'lbl'; l.textContent = '떼어내기'; sp.appendChild(l);
      cur.heroes.forEach(function (id) {
        var h = D.HERO_BY_ID[id], b = document.createElement('button');
        b.className = 'abtn mini'; b.innerHTML = '<b style="color:' + UI_ATTR[h.attr] + '">' + aic(h.attr) + h.name + '</b>';
        b.title = h.name + '만 따로 떼어 체스맨으로 만든다';
        b.disabled = !can;
        b.onclick = function () { act(function () { return R.splitOff(S, ME, cur.id, id); }, { o: 'split', sid: cur.id, hid: id }); };
        sp.appendChild(b);
      });
    }
    ROLE_KEYS.forEach(function (rk) {
      var hid = S.players[ME].party[rk], h = D.HERO_BY_ID[hid], a = D.ABILITIES[hid], cd = view.cd[ME][hid] || 0;
      var b = document.createElement('button'); b.className = 'abtn';
      b.innerHTML = '<b style="color:' + UI_ATTR[h.attr] + '">' + aic(h.attr) + a.name + '</b><small>' + (cd > 0 ? '대기 ' + cd + '턴' : a.short) + '</small>';
      b.title = h.name + ': ' + a.desc;
      b.disabled = !can || cd > 0;
      b.onclick = function () { act(function () { return R.useAbility(S, ME, hid); }, { o: 'ab', hid: hid }); };
      ab.appendChild(b);
    });
    for (var i = 0; i < D.CFG.HAND_MAX; i++) {
      var id = view.cards[ME][i], c = document.createElement('button');
      if (id) {
        var atFight = id === 'reroll' || id === 'selfdestruct';          // 거위발·자폭은 전투 화면(굴리기 전)에서 카드를 눌러 쓴다
        var fwOn = !!(fightWin && fightWin.cid === id);
        c.className = 'abtn card' + ((atFight ? fwOn : can) ? ' ready' : '') + (atFight ? ' fightonly' : '');
        c.innerHTML = '<img src="img/ui_item_' + id + '.png" alt=""><b>' + D.CARDS[id].name + '</b>' + (atFight ? '<small>전투 때</small>' : '');
        c.disabled = atFight ? false : !can;
        if (atFight && !fwOn) { c.style.cursor = 'help'; }
        (function (idx, cid) { c.onclick = function () {
          if (cid === 'reroll' || cid === 'selfdestruct') { if (fightWin && fightWin.cid === cid) fightWin.pick(true); return; }
          if (cid === 'coord') { pickCoord().then(function (arg) { if (arg) act(function () { return R.useCard(S, ME, idx, arg); }, { o: 'card', idx: idx, arg: arg }); }); return; }
          act(function () { return R.useCard(S, ME, idx); }, { o: 'card', idx: idx }); }; })(i, id);
      } else { c.className = 'abtn empty'; c.innerHTML = ''; c.disabled = true; }
      var slot = document.createElement('div'); slot.className = 'cslot'; slot.appendChild(c);
      if (id) slot.dataset.cid = id;
      if (id) (function (cid) { slot.onmouseenter = function () { showCardTip(slot, cid); }; slot.onmouseleave = hideTip; })(id);
      cr.appendChild(slot);
    }
  }
  // 내 말 카드: 누르면 그 말로 시점을 옮기고 곧바로 주사위를 굴린다
  function renderPieces(can) {
    var el = $('pieces'); if (!el) return; el.innerHTML = '';
    if (!view) return;
    var cur = pickSel();
    view.stacks[ME].forEach(function (st) {
      var b = document.createElement('button'), lead = D.HERO_BY_ID[st.heroes[0]];
      b.className = 'pcard' + (st.id === cur.id ? ' on' : '') + (st.skip > 0 ? ' rest' : '');
      var faces = st.heroes.slice(0, 3).map(function (id) { return '<img src="img/hero_' + id + '_portrait.png" alt="">'; }).join('');
      b.innerHTML = '<div class="pf n' + Math.min(3, st.heroes.length) + '">' + faces + '</div><b>' + (st.heroes.length > 1 ? lead.name + ' 외 ' + (st.heroes.length - 1) : lead.name) + '</b><small>' + (st.tideAt === st.pos ? '만조에 갇힘' : st.skip > 0 ? '쉬는 중' : D.MAP[st.pos].blk >= 0 ? '갈래 길' : st.pos + '칸') + '</small>';
      b.title = st.heroes.map(function (id, k) { return ROLE_NAMES[k] + ' ' + D.HERO_BY_ID[id].name; }).join(' → ') + (can ? ' — 누르면 이 말을 고릅니다(굴리기 버튼이나 스페이스로 출발)' : '');
      bindTip(b, st.heroes.slice()); b.removeAttribute('title');
      b.onclick = function () {
        selSid = st.id; board.sel = { who: ME, sid: st.id }; board.setFollow(true); renderActions();
      };
      // 영웅 슬롯 오른쪽 아래에 그 영웅의 특수능력 칩(누르면 사용, 올리면 이름·효과)
      var wr = document.createElement('div'); wr.className = 'pwrap'; wr.appendChild(b);
      var chips = document.createElement('div'); chips.className = 'pabs n' + Math.min(3, st.heroes.length);
      st.heroes.slice(0, 3).forEach(function (hid) {
        var h = D.HERO_BY_ID[hid], a = D.ABILITIES[hid]; if (!a) return;
        var cd = view.cd[ME][hid] || 0, c = document.createElement('button');
        c.className = 'pab' + (cd > 0 ? ' cd' : '') + (can && cd <= 0 ? ' ready' : '');
        c.style.setProperty('--ac', UI_ATTR[h.attr] || '#fff');
        c.innerHTML = aic(h.attr) + (cd > 0 ? '<i>' + cd + '</i>' : '');
        c.disabled = !can || cd > 0;
        c.onclick = function (ev) { ev.stopPropagation(); hideTip(); act(function () { return R.useAbility(S, ME, hid); }, { o: 'ab', hid: hid }); };
        c.onmouseenter = function () { showAbTip(c, hid, cd); }; c.onmouseleave = hideTip;
        chips.appendChild(c);
      });
      wr.appendChild(chips);
      el.appendChild(wr);
    });
  }
  async function act(fn, op) {
    if (busy || !S) return;
    var ev = fn(); if (!ev) return;
    if (OL && op) Net.post(ME, { k: 'act', op: op });                      // 온라인: 내 행동을 기록에 올린다
    busy = true; renderActions();
    await play(ev);
    busy = false; renderActions();
  }

  // ── 온라인: 다른 사람의 결정은 서버 기록에서 받고, 내 결정은 기록에 올린다 ──
  async function olNext(kind) {
    var en = await Net.next();
    if (!en.d || en.d.k !== kind) throw new Error('desync: ' + kind + ' 를 기다렸는데 ' + JSON.stringify(en.d) + ' 가 왔어요');
    return en;
  }
  // ── 접속이 끊긴 사람 자리를 AI가 대신하기 ──
  // 기록에 {k:'ai', s:자리} 가 올라오면 그 자리는 그때부터 AI. 모두 같은 순서로 읽으므로 모든 기기가 같은 시점에 바꾼다.
  function waitMs() { var v = 0; try { v = +localStorage.getItem('dicepunk_waitms') || 0; } catch (e) {} return v || 90000; }
  function olGone(seat) { return !!(OL && OL.gone && OL.gone[seat]); }
  function markGone(seat) { if (OL && !OL.gone[seat]) { OL.gone[seat] = true; if (S && S.players[seat]) addLog(WHO[seat] + ' 자리를 AI가 대신합니다', 'sys'); } }
  function defaultDec(e) {                                    // 자리를 비운 사람의 질문에 대한 기본 답(모든 기기가 같게)
    switch (e.t) { case 'forkAsk': return 'main'; case 'gangAsk': return { hire: false, sell: [] }; default: return false; }
  }
  function takeoverPoster(excl) { for (var s = 0; s < OL.humans; s++) if (s !== excl && !OL.gone[s]) return s; return -1; }
  function showGone(seat, el) {
    var g = $('gonePrompt'); if (!g) return;
    var poster = takeoverPoster(seat) === OL.me;
    g.querySelector('.gtxt').textContent = WHO[seat] + '님 응답이 없어요 · ' + Math.floor(el / 1000) + '초';
    g.querySelector('button').style.display = poster ? '' : 'none';
    g.querySelector('button').onclick = function () { OL.forceTake = seat; };
    g.classList.add('show');
  }
  function hideGone() { var g = $('gonePrompt'); if (g) g.classList.remove('show'); }
  // seat 의 다음 기록을 기다린다. 오래 안 오면 안내를 띄우고, 정해진 사람이 AI로 바꾼다. 바뀌면 null.
  async function olRecv(seat, kind) {
    var t0 = Date.now();
    try {
      for (;;) {
        var en = await Net.nextWithin(1000);
        if (en) {
          if (en.d && en.d.k === 'ai') { markGone(en.d.s); if (en.d.s === seat) return null; continue; }
          if (OL.gone[en.seat]) continue;                     // 이미 AI가 된 자리의 늦은 기록은 버린다
          if (kind && (!en.d || en.d.k !== kind)) throw new Error('desync: ' + kind + ' 를 기다렸는데 ' + JSON.stringify(en.d) + ' 가 왔어요');
          return en;
        }
        var el = Date.now() - t0;
        if (el > 20000) showGone(seat, el);
        if ((el > waitMs() || OL.forceTake === seat) && takeoverPoster(seat) === OL.me && Net.unread() === 0) {
          OL.forceTake = null;
          Net.post(OL.me, { k: 'ai', s: seat }); markGone(seat);
          return null;
        }
      }
    } finally { hideGone(); }
  }
  function mergeRec(who) {
    if (!OL) return null;
    if (OL.fastM && OL.fastM.length) return OL.fastM.shift();
    if (FAST) { if (who != null && olGone(who)) return { y: false, fr: false }; throw new Error('desync: 기록에 없는 파티 결정'); }
    return null;
  }
  async function decide(e, tid, ui) {
    if (OL && OL.fastDec && (e.n in OL.fastDec)) return OL.fastDec[e.n];
    if (OL && e.who !== ME && olGone(e.who)) return defaultDec(e);
    if (FAST) throw new Error('desync: 기록에 없는 결정');
    if (OL && e.who !== ME) {
      var en = await olRecv(e.who, 'dec');
      if (!en) return defaultDec(e);
      if (en.d.t !== tid || en.d.n !== e.n) throw new Error('desync: 결정 번호가 맞지 않아요');
      return en.d.v;
    }
    var v = await ui();
    if (OL) Net.post(ME, { k: 'dec', t: tid, n: e.n, v: v });
    return v;
  }
  function applyAct(seat, op) {
    if (op.o === 'split') return R.splitOff(S, seat, op.sid, op.hid);
    if (op.o === 'ab') return R.useAbility(S, seat, op.hid);
    if (op.o === 'card') return R.useCard(S, seat, op.idx, op.arg);
    return null;
  }

  // 한 턴 진행. 전투 직전에 거위발을 물어보면(rerollAsk) 답을 받고, '예'면 같은 주사위로 되감아 그 전투부터 다시 계산한다.
  // tid: 온라인에서 이 턴의 기록 번호(결정을 이 번호에 묶어 올린다)
  var fightWin = null;           // 전투 화면이 굴리기 전에 열려 있을 때, 쓸 수 있는 전투용 카드({cid, pick})
  function fightWinReg(cid) { return function (fn) { fightWin = fn ? { cid: cid, pick: fn } : null; renderActions(); }; }
  async function doTurn(sid, tid) {
    var snap = R.snapshot(S), dec = {}, ev = R.takeTurn(S, sid, dec);
    for (var i = 0; i < ev.length; i++) {
      var e = ev[i];
      if (e.t === 'passAsk') {
        board.sel = { who: e.who, sid: e.sid }; board.setFollow(true); refresh();
        var nm = e.heroes.map(function (id, k) { return ROLE_NAMES[k] + ' ' + D.HERO_BY_ID[id].name; }).join(' → ');
        var yes2 = await decide(e, tid, function () { return askYesNo('지나가다 만났어요! 파티를 맺을까요?', nm + ' · 예: 여기서 멈추고 합류 / 아니오: 계속 이동'); });
        dec[e.n] = yes2;
        if (yes2) { R.restore(S, snap); ev = R.takeTurn(S, sid, dec); e = ev[i]; }
      } else if (e.t === 'forkAsk') {
        board.sel = { who: e.who, sid: e.sid }; board.setFollow(true); refresh();
        var fk = D.FORKS.filter(function (f) { return f.f === e.tile; })[0], mainLen = fk.r - fk.f - 1, save = mainLen - fk.m;
        var fe = e;
        dec[e.n] = await decide(e, tid, async function () {
          showHint('갈림길! 가고 싶은 방향의 화살표를 누르세요 (방향키 가능)');
          var chosen = await board.askFork({ tile: fe.tile, to: fe.to, labels: ['정석길 ' + mainLen + '칸', (save > 0 ? '지름길 ' + fk.m + '칸 (−' + save + ')' : '샛길 ' + fk.m + '칸')] });
          showHint('');
          return chosen === fe.to[1] ? 'alt' : 'main';
        });
        R.restore(S, snap); ev = R.takeTurn(S, sid, dec); e = ev[i];
      } else if (e.t === 'specialAsk') {
        board.sel = { who: e.who, sid: e.sid }; board.setFollow(true); refresh();
        var se = e;
        var yesS = await decide(e, tid, function () { return askYesNo(se.kind === 'transfer' ? '환승할까요?' : '맨홀에 들어갈까요?', se.kind === 'transfer' ? se.to - se.tile + '칸 앞의 같은 색 칸으로 이동합니다' : '12칸 안의 다른 맨홀로 무작위 이동합니다(앞일 수도 뒤일 수도 있어요)'); });
        dec[e.n] = yesS;
        if (yesS) { R.restore(S, snap); ev = R.takeTurn(S, sid, dec); e = ev[i]; }
      } else if (e.t === 'gangAsk') {
        board.sel = { who: e.who, sid: e.sid }; board.setFollow(true); refresh();
        var ge = e;
        var gans = await decide(e, tid, function () { return askGang(ge); });
        dec[e.n] = gans;
        R.restore(S, snap); ev = R.takeTurn(S, sid, dec); e = ev[i];
      } else if (e.t === 'blastAsk' && !S.players[e.who].ai) {
        var bfj = -1; for (var bk = i + 1; bk < ev.length; bk++) if (ev[bk].t === 'fight') { bfj = bk; break; }
        var bev = ev, bfi = bfj;
        var yesB = await decide(e, tid, async function () {
          if (bfi >= 0) { var bfe = bev[bfi]; hideBalloon(); G.Bgm.play(bfe.boss ? 'bgm_boss' : battleBgm()); return await battle.preChoose(bfe, fightOpts(bfe), fightWinReg('selfdestruct')); }
          return false;
        });
        dec[e.n] = yesB;
        R.restore(S, snap); ev = R.takeTurn(S, sid, dec); e = ev[i];
      } else if (e.t === 'rerollAsk' && !S.players[e.who].ai) {
        var fj = -1; for (var kk = i + 1; kk < ev.length; kk++) if (ev[kk].t === 'fight') { fj = kk; break; }
        var rev = ev, rfj = fj;
        var yes = await decide(e, tid, async function () {
          if (rfj >= 0) {                                  // 전투 화면을 먼저 열고, 굴리기 전에 거위발을 고른다
            var fev = rev[rfj]; hideBalloon();
            G.Bgm.play(fev.boss ? 'bgm_boss' : battleBgm());
            return await battle.preChoose(fev, fightOpts(fev), fightWinReg('reroll'));
          }
          return false;
        });
        dec[e.n] = yes;
        if (yes) { R.restore(S, snap); ev = R.takeTurn(S, sid, dec); e = ev[i]; }
      }
      await playOne(e);
    }
  }

  // 온라인: 다른 사람 차례. 그 사람이 올린 행동(능력·카드·턴)을 순서대로 받아 똑같이 재생한다.
  async function remoteTurn() {
    var seat = S.turn;
    showHint(WHO[seat] + ' 차례를 기다리는 중…');
    try {
      for (;;) {
        var en = await olRecv(seat); if (!en) return; var d = en.d;                      // null = 이 자리를 AI가 대신하게 됨
        if (en.seat !== seat) throw new Error('desync: 차례가 아닌 자리(' + en.seat + ')의 기록이 왔어요');
        if (d.k === 'act') {
          var ev = applyAct(seat, d.op);
          if (!ev) throw new Error('desync: 행동을 적용할 수 없어요');
          showHint(''); await play(ev); showHint(WHO[seat] + ' 차례를 기다리는 중…');
        } else if (d.k === 'turn') { showHint(''); await doTurn(d.sid, en.idx); return; }
        else throw new Error('desync: 예상 밖의 기록 ' + d.k);
      }
    } finally { showHint(''); }
  }
  // AI·자동 턴은 모든 기기가 똑같이 계산하고, 다른 사람(온라인) 차례는 기록을 재생한다. 내 차례(핫시트는 다음 사람 차례)가 되면 멈춘다.
  async function advance() {
    while (S.winner === null) {
      if (OL) for (var gs in OL.gone) S.players[gs].ai = true;               // 자리를 비운 사람은 AI로
      var pl = S.players[S.turn];
      if (pl.ai || R.usable(S, S.turn).length === 0) { await sleep(400); await doTurn(); continue; }
      if (OL && S.turn !== ME) { await remoteTurn(); continue; }
      break;
    }
  }
  function olFail(err) {
    if (err && err.message === 'closed') return;
    console.error(err);
    hideBalloon(); busy = true; setRoll(false);
    balloon('<div class="bt">연결이 어긋났어요</div><div class="sub">' + String(err && err.message || err).replace(/</g, '&lt;') + '<br>메인 메뉴로 나가 주세요</div>', 600000);
    $('btnReset').disabled = false;
  }

  // 핫시트: 다음 사람에게 넘기는 가림막. 누르기 전에는 화면(손패 등)이 보이지 않는다.
  function handoff(seat, first) {
    return new Promise(function (resolve) {
      ME = seat; selSid = view.stacks[seat][0].id;
      var el = $('hotCover'), c = TEAM[seat];
      $('hcName').textContent = WHO[seat]; $('hcName').style.color = c;
      $('hcSub').textContent = first ? '게임 시작 · 먼저 하는 사람' : '다음 차례';
      $('hcBtn').textContent = WHO[seat] + ' 차례 시작';
      $('hcBtn').style.borderColor = c;
      el.classList.remove('hidden');
      G.Sfx.play('turn', 0.6);
      $('hcBtn').onclick = function () { el.classList.add('hidden'); G.Sfx.play('ui_confirm', 0.7); resolve(); };
    });
  }
  async function afterAdvance() {
    busy = false; $('btnReset').disabled = false;
    if (S.winner !== null) return finish();
    if (!OL && S.turn !== ME) { busy = true; await handoff(S.turn); busy = false; }
    refresh(ME);
    setRoll(true);
  }
  async function round() {
    if (busy || !S || S.winner !== null || S.turn !== ME) return;
    if (OL && OL.gone[ME]) return;
    busy = true; setRoll(false); if (!OL) $('btnReset').disabled = true;
    try {
      var tid = OL ? Net.post(ME, { k: 'turn', sid: selSid }) : null;
      await doTurn(selSid, tid);
      await advance();
    } catch (err) { return olFail(err); }
    await afterAdvance();
  }

  async function finish() {
    await sleep(700);
    hideBalloon();
    var hot = humanCount > 1, draw = S.winner === -1;
    var win = OL ? S.winner === ME : hot ? (!draw && !S.players[S.winner].ai) : S.winner === 0;
    if (!draw && !hot) addRec(win);
    var r = getRec();
    $('resTitle').textContent = draw ? '무승부' : hot ? WHO[S.winner] + ' 돌파! 승리' : win ? theme().name + ' 돌파! 승리' : '패배… ' + WHO[S.winner] + '이(가) 먼저 골에 닿았다';
    G.Sfx.play(win ? 'victory' : 'defeat'); G.Bgm.play(win ? 'bgm_result_win' : 'bgm_result_lose');
    $('resTitle').style.color = win ? '#f3d46a' : '#ff9a8c'; $('result').classList.toggle('win', win); $('result').classList.toggle('lose', !win && !draw);
    $('btnAgain').style.display = OL ? 'none' : '';
    $('resText').textContent = hot ? (OL ? '온라인 대전 · 사람 ' + humanCount + '명이 함께 했어요' : '핫시트 대전 · ' + humanCount + '명이 함께 했어요') : '전적 ' + r.w + '승 ' + r.l + '패';
    $('result').classList.remove('hidden');
  }

  if (location.hash === '#debug') window.__dbg2 = { play: function (e) { return playOne(e); }, view: function () { return view; }, S: function () { return S; } };

  async function startGame(ol) {
    G.MenuBg.stop(); board.paused = false;
    OL = ol || null;
    layoutPanels();
    if (OL) { OL.gone = {}; OL.forceTake = null; }
    if (OL) { humanCount = OL.humans; foeCount = OL.ais; themeId = OL.map; budget = OL.budget; hParties = OL.parties; hNames = OL.names; }
    var seed = OL ? OL.seed : ((Date.now() & 0x7fffffff) || 1);
    var aps = []; for (var ai = 0; ai < foeCount; ai++) aps.push(AIM.aiParty(R.mulberry32((seed ^ 0x5bd1e995) + ai * 7919), budget));
    var ap = hParties.length > 1 ? hParties[1] : aps[0];
    var T = theme();
    D.MOB_TYPES.C.name = T.mobs.C; D.MOB_TYPES.B.name = T.mobs.B; D.MOB_TYPES.BOSS.name = T.mobs.S;
    D.useMap(themeId); G.MapGeo.setCity(themeId); if (board) board.terrain = null;
    await G.Dio.enter(themeId);
    var seats = hParties.concat(aps);                                      // 자리 순서: 사람들 → AI들
    var more = seats.slice(2).map(function (q, k) { return { party: q, ai: k + 2 >= humanCount }; });
    S = R.createGame(seats[0], seats[1], seed, [false, humanCount < 2], more, hNames.slice());
    humans = []; for (var hh = 0; hh < humanCount; hh++) humans.push(hh);
    for (var wi = 0; wi < S.players.length; wi++) {                       // 같은 이름이면 번호를 붙여 구분
      var nm = S.players[wi].name, dup = false; for (var wj = 0; wj < S.players.length; wj++) if (wj !== wi && S.players[wj].name === nm) dup = true;
      WHO[wi] = dup ? nm + (wi + 1) : nm; S.players[wi].name = WHO[wi];
    }
    // 이 판에 나오는 영웅 6명의 전투 시트를 읽는다
    $('btnStart').disabled = true; $('btnStart').textContent = '불러오는 중…';
    await window.Assets.ensure([].concat.apply([], seats.map(function (q) { return [q.atk, q.int, q.def]; })).map(function (id) { return 'hero_' + id + '_battle'; }).concat(window.Assets.themeFiles(themeId)));
    window.Assets.useTheme(themeId);
    G.Bgm.play(T.bgm);
    $('btnStart').textContent = '게임 시작!';
    view = makeView();
    selSid = 1;
    board.setView(view);
    $('diceLayer').innerHTML = '';
    $('log').innerHTML = ''; $('boardLog').innerHTML = ''; $('turnTag').classList.remove('show');
    ME = OL ? OL.me : 0; selSid = view.stacks[ME][0].id; lastActive = 0; refresh(0);
    addLog(T.name + ' 전투 시작! ' + (S.players.length > 2 ? S.players.length + '인 각자 싸움, ' : '') + '먼저 골에 닿는 쪽이 승리', 'sys');
    $('select').classList.add('hidden');
    $('result').classList.add('hidden');
    busy = false;
    if (humanCount > 1 && !OL) { busy = true; setRoll(false); await handoff(0, true); busy = false; refresh(0); }
    setRoll(true);
    balloon('<div class="bt">게임 시작!</div><div class="sub">' + (S.players.length > 2 ? S.players.length + '인전 · 각자 싸웁니다 · ' : '') + WHO[0] + ' 선공 · ' + (OL && ME !== 0 ? '차례를 기다려 주세요' : '주사위를 굴리세요') + '</div>', 1300);
    if (OL) {                                                    // 온라인: 내 차례가 아니면 다른 사람의 기록을 재생하며 기다린다
      busy = true; setRoll(false);
      try {
        if (OL.resume) await fastForward();
        if (OL.redoTurn) { var rt = OL.redoTurn; OL.redoTurn = null; OL.fastDec = rt.decs; OL.fastM = rt.merges.slice(); await doTurn(rt.sid, rt.tid); OL.fastDec = null; OL.fastM = null; }
        await advance();
      } catch (err) { return olFail(err); }
      await afterAdvance();
    }
  }

  function toSelect() {
    G.MenuBg.stop(); LBPICK = false; $('matchopts').style.display = '';
    hideBalloon(); S = null; busy = false; setRoll(false);
    sel = [null, null, null]; hIdx = 0; hParties = []; hNames = []; $('userName').value = userName; $('userName').placeholder = '내 이름'; renderSelect();
    $('result').classList.add('hidden'); $('mapsel').classList.add('hidden'); $('menu').classList.add('hidden');
    $('select').classList.remove('hidden');
    G.Bgm.play('bgm_title');
  }
  // ── 메인 메뉴 / 맵 고르기 / 설정 ──
  function olQuit() { if (OL) { try { Net.closeLog(); } catch (e) {} OL = null; } chatStop(); layoutPanels(); $('btnAgain').style.display = ''; showHint(''); }
  // 온라인이면: 기록은 아래 한 줄 패널로, 옆 칸은 채팅으로. 혼자 하기면 기록이 옆 칸에 그대로 있다.
  function updTabBadge() { var i = $('stBadge'); if (!i) return; var n = CH.unread | 0; i.textContent = n > 9 ? '9+' : n; i.style.display = n > 0 && OL ? '' : 'none'; }
  function sideTab(t) {
    var st = $('sideTabs'); if (!st) return; if (t === 'chat' && !OL) t = 'log';
    st.dataset.t = t;
    [].forEach.call(st.querySelectorAll('.stabs button'), function (b) { b.classList.toggle('on', b.dataset.t === t); });
    if (OL) {
      CH.open = t === 'chat'; $('chat').classList.toggle('open', CH.open); try { Net.chatFast(CH.open); } catch (e) {}
      if (CH.open) { CH.unread = 0; $('chatBadge').classList.add('hidden'); setTimeout(function () { var l = $('chatLog'); l.scrollTop = l.scrollHeight; }, 60); }
    }
    updTabBadge();
  }
  [].forEach.call(document.querySelectorAll('#sideTabs .stabs button'), function (b) { b.onclick = function () { sideTab(b.dataset.t); }; });
  G.relayoutPanels = function () { layoutPanels(); };
  function layoutPanels() {
    var on = !!OL, log = $('log'), chat = $('chat'), side = $('side'), dock = $('dock');
    if (G.isCompact && G.isCompact()) {                                // 폰·태블릿 가로: 기록·채팅을 옆 칸의 탭 상자 하나에 담는다
      var body = $('sideTabsBody');
      if (log.parentNode !== body) body.appendChild(log);
      if (on) { if (chat.parentNode !== body) body.appendChild(chat); chat.classList.add('docked'); }
      else { if (chat.parentNode !== document.body) document.body.appendChild(chat); chat.classList.remove('docked'); CH.open = false; chat.classList.remove('open'); }
      side.classList.remove('chatside'); $('stChat').style.display = on ? '' : 'none';
      sideTab(on ? ($('sideTabs').dataset.t || 'log') : 'log'); return;
    }
    if (on) { if (log.parentNode !== dock) dock.appendChild(log); if (chat.parentNode !== side) side.appendChild(chat); chat.classList.add('docked'); CH.open = true; $('chat').classList.add('open'); try { Net.chatFast(true); } catch (e) {} CH.unread = 0; $('chatBadge').classList.add('hidden'); }
    else { if (log.parentNode !== side) side.appendChild(log); if (chat.parentNode !== document.body) document.body.appendChild(chat); chat.classList.remove('docked'); }
    side.classList.toggle('chatside', on);
  }
  function toMenu() {
    board.paused = true;
    olQuit(); lbStop(); LBPICK = false; $('matchopts').style.display = '';
    hideBalloon(); S = null; busy = false; setRoll(false); ME = 0; $('hotCover').classList.add('hidden');
    ['select', 'result', 'mapsel', 'olHome', 'lobby'].forEach(function (id) { $(id).classList.add('hidden'); });
    $('menu').classList.remove('hidden'); $('setPop').classList.remove('show'); G.MenuBg.start();
    var r = getRec(); $('menuRec').textContent = '전적 ' + r.w + '승 ' + r.l + '패';
    G.Bgm.play('bgm_title');
  }
  function toMapSel() {
    G.MenuBg.stop();
    $('menu').classList.add('hidden'); $('select').classList.add('hidden'); $('result').classList.add('hidden');
    var box = $('mapCards'); box.innerHTML = '';
    D.THEME_ORDER.forEach(function (id) {
      var T = D.THEMES[id], c = document.createElement('div'), locked = D.CFG.OPEN_MAPS && D.CFG.OPEN_MAPS.indexOf(id) < 0;
      c.className = 'mcard' + (id === themeId ? ' on' : '') + (locked ? ' lock' : '');
      c.innerHTML = '<div class="mimg" style="background-image:url(img/' + T.card + '.png)"></div><img class="micon" src="img/' + T.icon + '.png" alt="">' +
        '<div class="mname">' + T.name + '</div><div class="msub">' + T.sub + '</div><div class="mspec">고유 칸 · ' + T.special + '</div>' + (locked ? '<div class="mlock">준비 중</div>' : '');
      c.onclick = function () { if (locked) { G.Sfx.play('ui_cancel'); balloon('<div class="bt">준비 중</div><div class="sub">이 도시는 새 모습으로 다듬는 중이에요</div>', 1400); return; } G.Sfx.play('ui_confirm'); themeId = id; toSelect(); };
      box.appendChild(c);
    });
    $('mapsel').classList.remove('hidden');
  }
  // ───────── 채팅 (온라인: 로비·영웅 고르기·게임 중) ─────────
  var CH = { code: null, seat: 0, name: '', unread: 0, open: false, last: 0, toastT: 0 };
  function chatShow(on) { $('chat').classList.toggle('hidden', !on); if (!on) { CH.open = false; $('chat').classList.remove('open'); } }
  function chatAdd(m, mine) {
    var lg = $('chatLog'), d = document.createElement('div');
    d.className = 'm' + (mine || (m.seat === CH.seat && m.name === CH.name) ? ' me' : '');
    var b = document.createElement('b'); b.textContent = m.name || '플레이어'; b.style.color = TEAM[(m.seat | 0) % 4];
    var t = document.createElement('span'); t.textContent = m.text;
    d.appendChild(b); d.appendChild(t); lg.appendChild(d);
    while (lg.children.length > 120) lg.removeChild(lg.firstChild);
    lg.scrollTop = lg.scrollHeight;
    if (!mine && !CH.open && CH.live) {                                   // 닫혀 있으면 배지 + 잠깐 풍선
      CH.unread++; $('chatBadge').textContent = CH.unread > 9 ? '9+' : CH.unread; $('chatBadge').classList.remove('hidden'); updTabBadge();
      var tt = $('chatToast'); tt.textContent = (m.name || '') + ': ' + m.text; tt.classList.add('show');
      clearTimeout(CH.toastT); CH.toastT = setTimeout(function () { tt.classList.remove('show'); }, 4200);
      G.Sfx.play('ui_click', 0.35);
    }
  }
  function chatStart(code, seat, name) {
    CH.seat = seat; CH.name = name;
    if (CH.code === code && Net.chatCode() === code) { chatShow(true); return; }
    CH.code = code; CH.unread = 0; CH.live = false; $('chatLog').innerHTML = ''; $('chatBadge').classList.add('hidden');
    chatShow(true);
    Net.chatOpen(code, function (m, mine) { chatAdd(m, mine); });
    setTimeout(function () { CH.live = true; }, 1800);                      // 처음에 불러오는 지난 글에는 알림을 울리지 않는다
  }
  function chatStop() { CH.code = null; CH.live = false; try { Net.chatClose(); } catch (e) {} chatShow(false); }
  function chatToggle(on) {
    CH.open = on === undefined ? !CH.open : on;
    $('chat').classList.toggle('open', CH.open); Net.chatFast(CH.open);
    if (CH.open) { CH.unread = 0; $('chatBadge').classList.add('hidden'); $('chatToast').classList.remove('show'); setTimeout(function () { $('chatInp').focus(); $('chatLog').scrollTop = $('chatLog').scrollHeight; }, 120); }
  }
  var chatLastSend = 0;
  async function chatSendText(t) {
    t = (t || '').trim(); if (!t || !CH.code) return;
    var now = Date.now(); if (now - chatLastSend < 600) return; chatLastSend = now;
    try { await Net.chatSend(CH.seat, CH.name, t); } catch (e) { chatAdd({ seat: 0, name: '', text: '⚠ ' + e.message }, true); }
  }
  function chatInit() {
    $('chatBtn').onclick = function () { G.Sfx.play('ui_click', 0.5); chatToggle(); };
    $('chatClose').onclick = function () { chatToggle(false); };
    $('chatSend').onclick = function () { var i = $('chatInp'); chatSendText(i.value); i.value = ''; i.focus(); };
    $('chatInp').onkeydown = function (ev) { ev.stopPropagation(); if (ev.key === 'Enter' && !ev.isComposing) { chatSendText(this.value); this.value = ''; } else if (ev.key === 'Escape') chatToggle(false); };
    $('chatPanel').querySelectorAll('.cemo button').forEach(function (b) { b.onclick = function () { chatSendText(b.textContent); }; });
  }

  // ───────── 온라인 로비 ─────────
  function olTxt(id, t, bad) { var el = $(id); el.textContent = t || ''; el.style.color = bad ? '#ffb4a8' : '#fff'; }
  var myName = '';
  function olName() { var v = ($('olName').value || '').trim(); if (v) { userName = v; try { localStorage.setItem('dicepunk_name', v); } catch (e) {} } myName = v || '플레이어'; return myName; }
  function olHome() {
    ['menu', 'select', 'mapsel', 'result', 'lobby'].forEach(function (id) { $(id).classList.add('hidden'); });
    $('olHome').classList.remove('hidden');
    $('olName').value = userName || ''; $('olCode').value = '';
    var saved = null; try { saved = localStorage.getItem('dicepunk_olroom'); } catch (e) {}
    $('olResume').style.display = saved ? '' : 'none'; $('olResume').textContent = '이어하기 · 방 ' + saved;
    olTxt('olMsg', Net.ready() ? '' : '서버 주소가 설정되지 않았어요 (netcfg.js)', !Net.ready());
  }
  function olBusy(on) { ['olCreate', 'olJoin', 'olResume'].forEach(function (id) { $(id).disabled = on; }); }
  async function olCreate() {
    if (!Net.ready()) return;
    olBusy(true); olTxt('olMsg', '방을 만드는 중…');
    try { var r = await Net.createRoom(olName(), { map: themeId, ais: 0, budget: D.CFG.BUDGET_DEFAULT }); enterLobby(r.code, r.seat); }
    catch (e) { olTxt('olMsg', e.message || '연결할 수 없어요', true); }
    olBusy(false);
  }
  async function olJoin() {
    if (!Net.ready()) return;
    var code = Net.cleanCode($('olCode').value);
    if (code.length < 5) { olTxt('olMsg', '방 코드 5글자를 넣어 주세요', true); return; }
    olBusy(true); olTxt('olMsg', '방에 들어가는 중…');
    try { var r = await Net.joinRoom(code, olName()); enterLobby(r.code, r.seat); }
    catch (e) { olTxt('olMsg', e.message || '연결할 수 없어요', true); }
    olBusy(false);
  }
  async function olResume() {
    var code = null; try { code = localStorage.getItem('dicepunk_olroom'); } catch (e) {}
    if (!code) return;
    olBusy(true); olTxt('olMsg', '방을 찾는 중…');
    try {
      var r = await Net.joinRoom(code, olName());
      var room = await Net.getRoom(code), seats = await Net.getSeats(code);
      if (room.status === 'playing') { $('olHome').classList.add('hidden'); await startFromRoom(room, seats, true); }
      else enterLobby(r.code, r.seat);
    } catch (e) { olTxt('olMsg', e.message || '연결할 수 없어요', true); try { localStorage.removeItem('dicepunk_olroom'); } catch (x) {} $('olResume').style.display = 'none'; }
    olBusy(false);
  }
  function enterLobby(code, seat) {
    lbStop(); LB = { code: code, seat: seat, host: false, room: null, seats: [], tok: 0, picking: false };
    $('olHome').classList.add('hidden'); $('lobby').classList.remove('hidden');
    $('lbCode').textContent = code; olTxt('lbMsg', '');
    chatStart(code, seat, myName || olName());
    lbTick(LB.tok);
  }
  function lbStop() { if (LB) { LB.tok++; clearTimeout(LB.timer); } }
  async function lbTick(tok) {
    if (!LB || tok !== LB.tok) return;
    try {
      var room = await Net.getRoom(LB.code), seats = await Net.getSeats(LB.code);
      if (!LB || tok !== LB.tok) return;
      var pid = Net.pid(), mine = seats.filter(function (x) { return x.player === pid; })[0];
      if (!room || !mine) { lbLeave('방이 닫혔어요'); return; }
      LB.room = room; LB.seats = seats; LB.seat = mine.seat; LB.host = room.host === pid;
      if (room.status === 'playing') { await startFromRoom(room, seats, false); return; }
      lbRender();
    } catch (e) { LB.sig = null; olTxt('lbMsg', '서버와 연결이 끊겼어요. 다시 연결하는 중…', true); }
    if (LB && tok === LB.tok) LB.timer = setTimeout(function () { lbTick(tok); }, 1200);
  }
  function lbCfg() { var c = (LB && LB.room && LB.room.config) || {}; return { map: c.map || 'seoul', ais: c.ais | 0, budget: c.budget || D.CFG.BUDGET_DEFAULT }; }
  function lbRender() {
    var cfg = lbCfg(), seats = LB.seats, host = LB.host;
    var sig = JSON.stringify([cfg, host, seats.map(function (x) { return [x.seat, x.player, x.name, x.party && x.party.atk]; }), LB.room.host]);
    if (sig === LB.sig) return; LB.sig = sig;
    var el = $('lbSeats'); el.innerHTML = '';
    for (var i = 0; i < 4; i++) {
      var r = seats[i] || null, d = document.createElement('div');
      if (i < seats.length) { r = seats[i]; d.className = 'lbseat' + (r.party ? ' ok' : ''); d.innerHTML = (r.party ? '<img class="pt" src="img/hero_' + r.party.atk + '_portrait.png" alt="">' : '<b style="color:' + TEAM[i] + '">●</b>') + '<span class="n"></span><em>' + (r.player === LB.room.host ? '방장' : '') + (r.player === Net.pid() ? ' (나)' : '') + '</em><u>' + (r.party ? '준비 완료' : '영웅 고르는 중') + '</u>'; d.querySelector('.n').textContent = r.name || '플레이어'; }
      else if (i - seats.length < cfg.ais) { d.className = 'lbseat ai'; d.innerHTML = '<b style="color:' + TEAM[i] + '">●</b><span class="n">AI</span><em></em><u>자동 편성</u>'; }
      else { d.className = 'lbseat empty'; d.innerHTML = '<b>○</b><span class="n">비어 있음</span><em></em><u></u>'; }
      el.appendChild(d);
    }
    var mk = function (box, items, cur, onpick) {
      box.innerHTML = '';
      items.forEach(function (it) {
        var b = document.createElement('button'); b.className = 'fchip' + (it.v === cur ? ' on' : ''); b.textContent = it.t; b.style.marginRight = '6px';
        if (host) b.onclick = function () { G.Sfx.play('ui_click', 0.6); onpick(it.v); }; else { b.disabled = true; if (it.v !== cur) b.style.display = 'none'; }
        box.appendChild(b);
      });
    };
    var patch = function (o) { var c = lbCfg(); for (var k in o) c[k] = o[k]; var pre = LB.room.config || {}; for (var k2 in pre) if (!(k2 in c)) c[k2] = pre[k2]; return Net.patchRoom(LB.code, { config: c }).then(function () { LB.room.config = c; lbRender(); }).catch(function (e) { olTxt('lbMsg', e.message, true); }); };
    mk($('lbMap'), D.THEME_ORDER.map(function (id) { return { v: id, t: D.THEMES[id].name }; }), cfg.map, function (v) { patch({ map: v }); });
    mk($('lbAi'), [0, 1, 2, 3].map(function (n) { return { v: n, t: n + '명' }; }), cfg.ais, function (v) { patch({ ais: v }); });
    mk($('lbBud'), D.CFG.BUDGETS.map(function (B) { return { v: B, t: B + '점' }; }), cfg.budget, function (v) {
      if (v === cfg.budget) return;
      patch({ budget: v }).then(function () { return Net.clearParties(LB.code); });                 // 예산이 바뀌면 모두 다시 고른다
    });
    var humans = seats.length, total = humans + cfg.ais, allReady = seats.length > 0 && seats.every(function (x) { return !!x.party; });
    var mine = seats.filter(function (x) { return x.player === Net.pid(); })[0];
    $('lbPick').textContent = mine && mine.party ? '영웅 다시 고르기' : '영웅 고르기';
    var why = total < 2 ? '2명 이상이 필요해요 (친구를 기다리거나 AI를 넣어 주세요)' : total > 4 ? '사람 ' + humans + '명 + AI ' + cfg.ais + '명 = ' + total + '명 · 4명까지만 돼요' : !allReady ? '아직 영웅을 고르지 않은 사람이 있어요' : '';
    $('lbStart').style.display = host ? '' : 'none';
    $('lbStart').disabled = !!why;
    olTxt('lbMsg', host ? (why || '모두 준비됐어요! 시작하세요') : (allReady && total >= 2 && total <= 4 ? '방장이 시작하기를 기다리는 중…' : '친구들이 모이는 중이에요'), host && !!why);
    $('lbHostBox').style.display = ''; $('lbHostNote').textContent = host ? '방장 설정' : '방 설정 (방장이 정해요)';
  }
  async function lbPickHeroes() {
    var cfg = lbCfg(); themeId = cfg.map; budget = cfg.budget;
    var mine = LB.seats.filter(function (x) { return x.player === Net.pid(); })[0];
    sel = mine && mine.party && spentOf(mine.party) <= budget ? [mine.party.atk, mine.party.int, mine.party.def] : [null, null, null];
    humanCount = 1; foeCount = 0; hIdx = 0; LBPICK = true;
    lbStop(); LB.tok++;                                              // 고르는 동안은 로비 갱신을 멈춘다
    $('lobby').classList.add('hidden'); $('matchopts').style.display = 'none';
    renderSelect(); $('select').classList.remove('hidden');
  }
  function spentOf(p) { return [p.atk, p.int, p.def].reduce(function (a, id) { return a + (D.HERO_BY_ID[id] ? D.HERO_BY_ID[id].cost : 99); }, 0); }
  async function lbReady() {
    var party = { atk: sel[0], int: sel[1], def: sel[2] };
    $('btnStart').disabled = true;
    try { await Net.putSeat(LB.code, LB.seat, { party: party }); } catch (e) { $('btnStart').disabled = false; balloon('<div class="bt">저장 실패</div><div class="sub">' + e.message + '</div>', 1500); return; }
    G.Sfx.play('ui_confirm', 0.7); lbBackToRoom();
  }
  function lbBackToRoom() {
    LBPICK = false; $('matchopts').style.display = ''; $('select').classList.add('hidden'); $('lobby').classList.remove('hidden');
    enterLobby(LB.code, LB.seat);
  }
  async function lbStart() {
    var cfg = lbCfg(), seats = LB.seats;
    $('lbStart').disabled = true;
    try {
      var c = {}; var pre = LB.room.config || {}; for (var k in pre) c[k] = pre[k];
      c.map = cfg.map; c.ais = cfg.ais; c.budget = cfg.budget;
      c.seed = (Date.now() & 0x7fffffff) || 1; c.order = seats.map(function (x) { return x.player; });
      await Net.patchRoom(LB.code, { status: 'playing', config: c });
    } catch (e) { olTxt('lbMsg', e.message, true); $('lbStart').disabled = false; }
  }
  async function lbLeave(msg) {
    var code = LB && LB.code, seat = LB && LB.seat, host = LB && LB.host;
    lbStop();
    if (code) { if (host) await Net.deleteRoom(code); else await Net.leaveSeat(code, seat); }
    LB = null; chatStop(); $('lobby').classList.add('hidden'); olHome(); if (msg) olTxt('olMsg', msg, true);
  }
  // 방이 'playing'이 되면 모두 같은 씨앗·같은 파티로 게임을 만든다
  async function startFromRoom(room, seats, resume) {
    lbStop();
    var cfg = room.config || {}, order = cfg.order || [], me = order.indexOf(Net.pid());
    var rows = order.map(function (pid) { return seats.filter(function (x) { return x.player === pid; })[0]; });
    if (me < 0 || rows.some(function (r) { return !r || !r.party; })) { LB = null; $('lobby').classList.add('hidden'); olHome(); olTxt('olMsg', me < 0 ? '이 방에는 자리가 없어요' : '방 정보가 올바르지 않아요', true); return; }
    Net.openLog(room.code); Net.setOnFatal(function (m) { olFail(new Error(m)); });
    try { localStorage.setItem('dicepunk_olroom', room.code); } catch (e) {}
    chatStart(room.code, rows[me].seat, rows[me].name || '플레이어');
    $('lobby').classList.add('hidden'); $('olHome').classList.add('hidden');
    LB = null;
    await startGame({ code: room.code, me: me, humans: order.length, ais: cfg.ais | 0, map: cfg.map, budget: cfg.budget, seed: cfg.seed, parties: rows.map(function (r) { return r.party; }), names: rows.map(function (r) { return r.name || '플레이어'; }), resume: !!resume });
  }
  // 재접속: 서버에 쌓인 기록을 규칙만으로 되감아 판을 복구한다 (연출 없음)
  function rawAuto() { while (S.winner === null && (S.players[S.turn].ai || R.usable(S, S.turn).length === 0)) R.takeTurn(S, undefined, {}); }
  function rawTurn(sid, decs, merges) {                         // 한 턴을 규칙만으로 돌려 본다. 기록이 모자라면 false (자리를 비운 사람의 질문은 기본 답으로 채운다)
    var dec = {}; for (var k in decs) dec[k] = decs[k];
    var snapT = R.snapshot(S);
    for (var pass = 0; pass < 16; pass++) {
      var ev = R.takeTurn(S, sid, dec), mi = 0, redo = false;
      for (var i = 0; i < ev.length; i++) {
        var e = ev[i], t = e.t;
        if (t === 'passAsk' || t === 'forkAsk' || t === 'specialAsk' || t === 'gangAsk' || ((t === 'blastAsk' || t === 'rerollAsk') && !S.players[e.who].ai)) {
          if (!(e.n in dec)) { if (olGone(e.who)) { dec[e.n] = defaultDec(e); redo = true; break; } return false; }
        } else if (t === 'mergeAsk') {
          var m = merges[mi++]; if (!m && olGone(e.who)) m = { y: false, fr: false }; if (!m) return false;
          if (m.y) R.mergeNow(S, e.who, e.sid, e.into, !!m.fr); else R.refuseMerge(S, e.who, e.sid, e.into);
        }
      }
      if (!redo) return true;
      R.restore(S, snapT);
    }
    return false;
  }
  async function fastForward() {
    var ents = await Net.drain();
    if (!ents.length) return;
    var snap0 = R.snapshot(S), plan = [], tail = null, i = 0;
    rawAuto();
    while (i < ents.length) {                                    // 1) 끝난 턴까지만 규칙으로 확인
      var en = ents[i], d = en.d;
      if (d.k === 'ai') { OL.gone[d.s] = true; S.players[d.s].ai = true; plan.push({ gone: d.s }); i++; rawAuto(); continue; }
      if (OL.gone[en.seat]) { i++; continue; }                   // 이미 AI가 된 자리의 늦은 기록은 버린다
      if (en.seat !== S.turn) throw new Error('desync(재접속): 차례가 어긋났어요');
      if (d.k === 'act') { if (!applyAct(en.seat, d.op)) throw new Error('desync(재접속): 행동을 적용할 수 없어요'); plan.push({ act: en }); i++; continue; }
      if (d.k !== 'turn') throw new Error('desync(재접속): 예상 밖의 기록 ' + d.k);
      var j = i + 1, decs = {}, merges = [];
      for (; j < ents.length && (ents[j].d.k === 'dec' || ents[j].d.k === 'merge'); j++) { var dj = ents[j].d; if (dj.k === 'dec') decs[dj.n] = dj.v; else merges.push({ y: dj.y, fr: dj.fr }); }
      var early = (j < ents.length && ents[j].d.k === 'ai' && ents[j].d.s === en.seat) ? en.seat : -1;   // 이 턴 도중에 AI로 바뀐 자리
      if (early >= 0) OL.gone[early] = true;
      var snap = R.snapshot(S);
      if (!rawTurn(d.sid, decs, merges)) { R.restore(S, snap); tail = { en: en, decs: decs, merges: merges, j: j }; break; }
      plan.push({ turn: en, decs: decs, merges: merges, early: early }); i = j; rawAuto();
    }
    R.restore(S, snap0); OL.gone = {};                           // 2) 처음으로 돌려 연출 없이 다시 재생하며 화면(view)을 만든다
    var sfxP = G.Sfx.play, bgmP = G.Bgm.play, mv = board.moveTo, tp = board.teleport, bp = battle.play;
    G.Sfx.play = function () {}; G.Bgm.play = function () {};
    board.moveTo = function (w, sid, to) { board.setDisp(w, sid, to); return Promise.resolve(); };
    board.teleport = function (w, sid, to) { board.setDisp(w, sid, to); return Promise.resolve(); };
    FAST = true;
    try {
      var auto = async function () { while (S.winner === null && (S.players[S.turn].ai || R.usable(S, S.turn).length === 0)) await doTurn(); };
      await auto();
      for (var k = 0; k < plan.length; k++) {
        var st = plan[k];
        if (st.act) { await play(applyAct(st.act.seat, st.act.d.op)); continue; }
        if (st.gone != null) { OL.gone[st.gone] = true; S.players[st.gone].ai = true; await auto(); continue; }
        if (st.early >= 0) OL.gone[st.early] = true;
        OL.fastDec = st.decs; OL.fastM = st.merges.slice();
        await doTurn(st.turn.d.sid, st.turn.idx);
        OL.fastDec = null; OL.fastM = null;
        await auto();
      }
    } finally {
      FAST = false; OL.fastDec = null; OL.fastM = null;
      G.Sfx.play = sfxP; G.Bgm.play = bgmP; board.moveTo = mv; board.teleport = tp;
    }
    if (tail) {
      if (tail.en.seat === OL.me) { OL.redoTurn = { sid: tail.en.d.sid, tid: tail.en.idx, decs: tail.decs, merges: tail.merges }; }   // 내가 하던 턴: 기록된 결정까지는 그대로 쓰고 이어서 한다
      else Net.rc(tail.en.idx);                                  // 다른 사람이 하던 턴: 그 턴 기록부터 보통대로 재생한다
    }
    $('log').innerHTML = ''; $('boardLog').innerHTML = ''; $('turnTag').classList.remove('show'); hideBalloon(); showHint('');
    addLog('다시 접속했어요 · 지금까지의 판을 불러왔어요', 'sys');
    board.setFollow(true); refresh(S.turn);
  }


  function setupMenu() {
    var click = function (id, fn) { $(id).onclick = function () { G.Sfx.play('ui_click'); G.Bgm.retry(); fn(); }; };
    click('mnSolo', toMapSel);
    click('mnMulti', olHome);
    click('mnSet', function () { $('setPop').classList.toggle('show'); });
    click('mapBack', toMenu);
    click('olBack', toMenu); click('olCreate', olCreate); click('olJoin', olJoin); click('olResume', olResume);
    click('lbPick', lbPickHeroes); click('lbStart', lbStart); click('lbLeave', function () { lbLeave(); });
    $('olCode').onkeydown = function (ev) { ev.stopPropagation(); if (ev.key === 'Enter') olJoin(); }; $('olName').onkeydown = function (ev) { ev.stopPropagation(); };
    $('olCode').oninput = function () { this.value = this.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); };
    click('selBack', function () { if (LBPICK) lbBackToRoom(); else toMapSel(); });
    click('setClose', function () { $('setPop').classList.remove('show'); });
    var bind = function (id, getter, setter, test) {
      var el = $(id); el.value = Math.round(getter() * 100); $(id + 'V').textContent = el.value;
      el.oninput = function () { setter(el.value / 100); $(id + 'V').textContent = el.value; el.style.setProperty('--p', el.value + '%'); };
      el.onchange = function () { if (test) test(); }; el.style.setProperty('--p', el.value + '%');
    };
    bind('setBgm', function () { return G.Bgm.vol(); }, function (v) { G.Bgm.vol(v); });
    bind('setSfx', function () { return G.Sfx.vol(); }, function (v) { G.Sfx.vol(v); }, function () { G.Sfx.play('ui_confirm'); });
    ['pointerdown', 'pointerup', 'click', 'keydown', 'touchend'].forEach(function (ev) { document.addEventListener(ev, function () { G.Bgm.retry(); }, { once: false, capture: true }); });
  }

  // ───────── 초기화 ─────────
  function init() {
    board = new Board($('board'), TEAM);
    battle = new Battle($('battle'), function () { return speed; });
    (function () { var cb = $('cube'), F = { 1: 'f1', 6: 'f6', 3: 'f3', 4: 'f4', 5: 'f5', 2: 'f2' }; for (var v in F) { var f = document.createElement('div'); f.className = 'face ' + F[v]; for (var q = 0; q < 9; q++) f.innerHTML += '<i' + (PIPS[v].indexOf(q) >= 0 ? ' class="on"' : '') + '></i>'; cb.appendChild(f); } })();
    $('btnRoll').onclick = round;
    $('btnStart').onclick = function () {
      if (sel.indexOf(null) >= 0) return;
      if (LBPICK) { lbReady(); return; }
      hParties[hIdx] = { atk: sel[0], int: sel[1], def: sel[2] };
      var nmv = (hIdx === 0 ? userName : $('userName').value) || '';
      hNames[hIdx] = nmv.trim() || (humanCount > 1 ? '플레이어' + (hIdx + 1) : '아군');
      if (hIdx < humanCount - 1) {                                   // 다음 사람 영웅 고르기
        hIdx++; sel = [null, null, null]; $('userName').value = ''; $('userName').placeholder = '플레이어 ' + (hIdx + 1) + ' 이름';
        G.Sfx.play('ui_confirm', 0.7); renderSelect(); return;
      }
      startGame();
    };
    try { userName = localStorage.getItem('dicepunk_name') || ''; foeCount = Math.min(3, Math.max(0, isNaN(+localStorage.getItem('dicepunk_foes')) ? 1 : (localStorage.getItem('dicepunk_foes') === null ? 1 : +localStorage.getItem('dicepunk_foes')))); humanCount = Math.min(4, Math.max(1, +localStorage.getItem('dicepunk_humans') || 1)); } catch (e) {}
    $('userName').value = userName;
    $('userName').oninput = function () { if (hIdx > 0) return; userName = this.value; try { localStorage.setItem('dicepunk_name', userName); } catch (e) {} };
    $('userName').onkeydown = function (ev) { ev.stopPropagation(); };
    function clampSeats() { if (humanCount + foeCount > 4) foeCount = 4 - humanCount; if (humanCount + foeCount < 2) foeCount = 2 - humanCount; foeCount = Math.max(0, foeCount); }
    function drawFoeChips() {
      clampSeats();
      var hb = $('humChips'); hb.innerHTML = '';
      [1, 2, 3, 4].forEach(function (n) {
        var b = document.createElement('button'); b.className = 'fchip' + (n === humanCount ? ' on' : ''); b.textContent = n + '명'; b.style.marginRight = '6px';
        b.onclick = function () { humanCount = n; hIdx = 0; hParties = []; hNames = []; sel = [null, null, null]; $('userName').value = userName; $('userName').placeholder = '내 이름'; try { localStorage.setItem('dicepunk_humans', n); } catch (e) {} drawFoeChips(); renderSelect(); }; hb.appendChild(b);
      });
      var box = $('foeChips'); box.innerHTML = '';
      [0, 1, 2, 3].forEach(function (n) {
        var ok = humanCount + n >= 2 && humanCount + n <= 4;
        var b = document.createElement('button'); b.className = 'fchip' + (n === foeCount ? ' on' : ''); b.textContent = n + '명'; b.style.marginRight = '6px';
        b.disabled = !ok; if (!ok) b.style.opacity = '.35';
        b.onclick = function () { foeCount = n; try { localStorage.setItem('dicepunk_foes', n); } catch (e) {} drawFoeChips(); renderSelect(); }; box.appendChild(b);
      });
    }
    drawFoeChips();
    $('btnRandom').onclick = function () { var p = AIM.randomParty(Math.random, budget); sel = [p.atk, p.int, p.def]; renderSelect(); };
    $('btnAgain').onclick = toSelect;
    $('btnMenu').onclick = toMenu;
    $('btnReset').onclick = function () {
      if ((OL || humanCount > 1) && S && S.winner === null) {
        askYesNo('게임에서 나갈까요?', OL ? '나가면 이 판은 멈춰요. 같은 방으로 다시 들어오면 이어서 할 수 있어요' : '지금까지의 판은 사라져요').then(function (y) { if (y) toMenu(); });
      } else toMenu();
    };
    $('btnCam').onclick = function () { board.setFollow(!board.follow); };
    $('btnSpeed').onclick = function () { speed = speed < 1 ? 2 : speed === 2 ? 3 : 0.85; $('btnSpeed').textContent = '속도 ×' + (speed < 1 ? 1 : speed); };
    document.addEventListener('keydown', function (ev) {
      if (ev.code === 'Space' && !$('btnRoll').disabled) { ev.preventDefault(); round(); }
    });
    setRoll(false);
    setupMenu(); chatInit();
    renderSelect();
    G.MenuBg.init($('menu'), Board, TEAM);
    toMenu();
  }
  window.addEventListener('error', function (e) { try { addLog('오류: ' + e.message, 'sys'); } catch (x) {} });
  window.Assets.load().then(init);
  G.__dbg = { cast: function (k, id) { castCard(k, id); }, get S() { return S; }, get view() { return view; }, get board() { return board; }, get OL() { return OL; }, refresh: function () { refresh(); renderActions(); } };   // 테스트용
})();
