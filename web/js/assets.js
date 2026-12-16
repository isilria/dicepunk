/* PNG 애셋 로더. 모든 그림을 미리 읽어 두고, 못 읽은 파일은 null로 둔다(그 경우 임시 도트로 대신 그림). */
(function (G) {
  'use strict';
  var FILES = ['bg_board', 'bg_battle_dongnae', 'bg_battle_boss', 'fx_hit', 'fx_slash',
    'tile_base', 'tile_start', 'tile_goal', 'tile_flag_mu', 'tile_flag_seong', 'tile_flag_pung', 'tile_flag_chaek',
    'tile_mob_c', 'tile_mob_b', 'tile_mob_boss', 'tile_supply', 'tile_drum', 'tile_parcel', 'tile_ambush', 'tile_cliff', 'tile_warp', 'tile_event',
    'tile_treasure', 'tile_exit', 'bg_battle_dongnae_far', 'bg_battle_dongnae_mid', 'bg_battle_dongnae_floor',
    'mob_drone_battle', 'mob_guard_battle', 'boss_gate_battle',
    'tile_hex_base', 'tile_hex_active', 'tile_hex_visited', 'tile_link', 'tile_grade_pips',
    'tile_p_fork', 'arrow_fork_main', 'arrow_fork_alt', 'tile_p_start', 'tile_p_goal', 'tile_p_supply', 'tile_p_drum', 'tile_p_parcel', 'tile_p_ambush', 'tile_p_cliff', 'tile_p_warp', 'tile_p_event', 'tile_p_clover', 'tile_p_spade', 'tile_p_bless', 'tile_p_curse', 'tile_p_arena',
    'tile_p_mob_c', 'tile_p_mob_b', 'tile_p_mob_boss', 'tile_p_treasure', 'tile_p_exit', 'tile_p_secret', 'ui_effect_icons',
    'fx_tile_land', 'fx_tile_supply', 'fx_tile_drum', 'fx_tile_parcel', 'fx_tile_ambush', 'fx_tile_cliff', 'fx_tile_warp', 'fx_tile_event', 'fx_tile_clover', 'fx_tile_spade', 'fx_tile_bless', 'fx_tile_curse', 'fx_tile_arena',
    'fx_tile_flag', 'fx_tile_mob', 'fx_tile_boss', 'fx_tile_treasure', 'fx_tile_goal', 'fx_tile_start', 'fx_tile_exit', 'fx_tile_visited',
    'ter_stain_wet', 'ter_stain_cable', 'ter_stain_crack', 'ter_stain_oil', 'ter_canal_v', 'ter_canal_end', 'ter_bridge_h', 'ter_bridge_v',
    'ter_hill_container', 'ter_hill_debris', 'ter_hill_scrap', 'ter_tree_antenna', 'ter_tree_vent', 'ter_tree_holotree', 'ter_dense_pipes',
    'tile_hex_gang', 'tile_p_gang_yongyeok', 'tile_p_gang_sniper', 'tile_p_gang_turret', 'tile_p_gang_assassin', 'gang_active_yongyeok', 'gang_active_sniper', 'gang_active_turret', 'gang_active_assassin',
    'ui_credit', 'ui_price_tag', 'ui_gang_card_frame', 'ui_gang_turns', 'ui_hire_popup', 'ui_gang_yongyeok', 'ui_gang_sniper', 'ui_gang_turret', 'ui_gang_assassin',
    'tile_p_seoul_special', 'tile_p_tokyo_special', 'tile_p_singapore_special', 'tile_p_newyork_special', 'tile_p_prague_special',
    'fx_tile_seoul_special', 'fx_tile_tokyo_special', 'fx_tile_singapore_special', 'fx_tile_newyork_special', 'fx_tile_prague_special',
    'tile_p_trap', 'tile_p_vehicle', 'vehicle_piece', 'icon_vehicle', 'fx_tile_trap_set', 'fx_tile_trap_hit', 'fx_tile_trap_end', 'fx_tile_vehicle_get', 'fx_tile_teleport_out', 'fx_tile_teleport_in',
    'ter_rock_a', 'ter_rock_b', 'ter_rock_c', 'ter_rock_d'];
  // 영웅 id가 곧 애셋 코드명(hero_<id>_battle/_chip/_portrait). 칩(작은 말 그림)만 미리 읽고, 전투 시트는 출정할 때 필요한 영웅 것만 읽는다.
  var ART = {};
  if (G.DATA) G.DATA.HEROES.forEach(function (h) { FILES.push('hero_' + h.id + '_chip'); });
  ['fx_aura_loop', 'fx_use_adv', 'fx_use_bonus', 'fx_use_dice', 'fx_use_foe', 'fx_use_guard', 'fx_use_move', 'fx_use_tele', 'fx_use_charge', 'fx_use_ring', 'fx_card_popup_in', 'fx_card_popup_out',
    'fx_card_counter', 'fx_card_format', 'fx_card_jet', 'fx_card_rollback', 'fx_card_selfdestruct', 'fx_card_swap', 'fx_card_truce', 'fx_card_virus_even', 'fx_card_virus_odd',
    'ui_item_card_frame', 'ui_buff_icons'].forEach(function (n) { FILES.push(n); });
  ['charm', 'ration', 'powder', 'shield', 'reroll', 'trap', 'twin', 'jet', 'coord', 'odd', 'even', 'rollback', 'swap', 'counter', 'format', 'truce', 'selfdestruct'].forEach(function (n) { FILES.push('ui_item_' + n); });
  ['mu', 'chaek', 'seong', 'pung'].forEach(function (k) { FILES.push('fx_tile_flag_' + k, 'fx_attr_change_' + k); });
  FILES.push('hero_chungmu_chip_walk'); FILES.push('hero_pomi_chip_walk'); FILES.push('hero_pomi3_chip_walk'); FILES.push('hero_pomi2_chip_walk'); for (var pi = 4; pi <= 30; pi++) FILES.push('hero_pomi' + pi + '_chip_walk');   // 걷기 전용 6프레임(지금은 충무만. 다른 영웅은 기본 칩의 이동 프레임을 쓴다)
  var img = {}, white = {};

  // 전투 시트 규격: 15프레임 [대기0-3 / 준비4 / 공격5-9 / 피격10-11 / 쓰러짐12-14] (+명장 승리15-16)
  var ANIM = { idle: [0, 1, 2, 3], ready: [4], attack: [5, 6, 7, 8, 9], hit: [10, 11], down: [12, 13, 14], win: [15, 16] };

  function load() {
    return Promise.all(FILES.map(function (n) {
      return new Promise(function (res) {
        var im = new Image();
        im.onload = function () { img[n] = im; res(); };
        im.onerror = function () { img[n] = null; res(); };
        im.src = 'img/' + n + '.png';
      });
    }));
  }
  function get(n) { return img[n] || null; }
  // 필요한 시트를 읽어 둔다(이미 읽은 것은 건너뜀). 끝나면 resolve
  function ensure(names) {
    return Promise.all(names.filter(function (n) { return img[n] === undefined; }).map(function (n) {
      return new Promise(function (res) {
        var im = new Image();
        im.onload = function () { img[n] = im; res(); };
        im.onerror = function () { img[n] = null; res(); };
        im.src = 'img/' + n + '.png';
      });
    }));
  }
  // 프레임 하나를 그린다. (sx,sy는 시트 안 위치). 가운데 아래(발) 기준 정렬.
  function frame(ctx, n, fi, fw, fh, x, y, w, h) {
    var im = img[n]; if (!im) return false;
    ctx.drawImage(im, fi * fw, 0, fw, fh, x, y, w, h);
    return true;
  }
  // 흰색 실루엣 시트(피격 번쩍임용)
  function whiteOf(n) {
    if (!white[n] && img[n]) {
      var c = document.createElement('canvas'); c.width = img[n].width; c.height = img[n].height;
      var x = c.getContext('2d'); x.drawImage(img[n], 0, 0);
      x.globalCompositeOperation = 'source-atop'; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
      white[n] = c;
    }
    return white[n] || null;
  }
  function art(id) { return ART[id] || id; }
  // ── 도시 테마: 게임 코드가 쓰는 기본 이름에 도시 그림을 겹쳐 쓴다(서울은 원래 그림) ──
  var orig = {}, curTheme = 'seoul';
  function themeKeys() {
    var ks = {}; Object.keys(G.DATA.THEMES).forEach(function (t) { var a = G.DATA.THEMES[t].alias; if (a) Object.keys(a).forEach(function (k) { ks[k] = 1; }); });
    return Object.keys(ks);
  }
  function themeFiles(id) {
    var T = G.DATA.THEMES[id], out = [];
    if (T.alias) Object.keys(T.alias).forEach(function (k) { out.push(T.alias[k]); });
    return out.concat(T.landmarks || []);
  }
  function useTheme(id) {
    var T = G.DATA.THEMES[id] || G.DATA.THEMES.seoul;
    themeKeys().forEach(function (k) {
      if (!(k in orig)) orig[k] = img[k] || null;
      var src = T.alias && T.alias[k];
      img[k] = src ? (img[src] || orig[k]) : orig[k];
      delete white[k];
    });
    curTheme = T.id;
  }
  function themeId() { return curTheme; }
  // 전투 배경 한 장(far | mid | floor | boss). 도시 테마가 덮어쓴 그림을 돌려준다
  function bg(kind) { return img[kind === 'boss' ? 'bg_battle_boss' : 'bg_battle_dongnae_' + kind] || null; }

  // ── 소리: 효과음(sfx/*.wav)과 배경음(bgm/*.ogg). 못 읽거나 브라우저가 막으면 조용히 넘어간다 ──
  var settings = { sfx: 0.7, bgm: 0.5 };
  try { var st = JSON.parse(localStorage.getItem('dp_audio') || 'null'); if (st) { settings.sfx = +st.sfx; settings.bgm = +st.bgm; } } catch (e) {}
  function saveSettings() { try { localStorage.setItem('dp_audio', JSON.stringify(settings)); } catch (e) {} }
  var sfxCache = {};
  var NEWSFX = { card_slam: 1, card_slam_ab: 1, ability: 1, atk_hit: 1, atk_swing: 1, balloon: 1, block: 1, boss_appear: 1, buff: 1, card_pick: 1, card_use: 1, curse: 1, defeat: 1, dice_land: 1, dice_shake: 1, down: 1, heal: 1,
    hit_big: 1, lose_battle: 1, merge: 1, move_step: 1, move_step_b: 1, move_step_c: 1, rout: 1, split: 1, turn: 1, ui_cancel: 1, ui_click: 1, ui_confirm: 1, victory: 1, win_battle: 1, aura_off: 1, aura_on: 1, card_atkdie: 1, card_charm: 1, card_coord: 1, card_counter: 1, card_defdie: 1, card_even: 1, card_format: 1, card_jet: 1, card_odd: 1, card_popup_in: 1, card_popup_out: 1, card_powder: 1, card_ration: 1, card_reroll: 1, card_rollback: 1, card_selfdestruct: 1, card_shield: 1, card_swap: 1, card_trap: 1, card_truce: 1, card_twin: 1, charge_through: 1, gang_end: 1, gang_hire: 1, order_pick: 1, pass_fight: 1, phase_dusk: 1, phase_morning: 1, phase_night: 1, ring_level: 1, ring_level2: 1, skill_adv: 1, skill_bonus: 1, skill_buff_atk: 1, skill_buff_def: 1, skill_buff_int: 1, skill_buff_move: 1, skill_charge: 1, skill_dice: 1, skill_foe: 1, skill_guard: 1, skill_move: 1, skill_ring: 1, skill_tele: 1, sniper_shot: 1, tide_free: 1, tide_try: 1, trap_hit: 1, trap_set: 1, turret_fire: 1, vehicle_off: 1, vehicle_on: 1 };
  var Sfx = {
    play: function (n, vol) {
      if (settings.sfx <= 0) return;
      try {
        var file = n === 'curse_tile' ? 'sfx/sfx_tile_curse.wav' : NEWSFX[n] ? 'sfx/sfx_' + n + '.wav' : 'sfx/sfx_tile_' + n + '.wav';
        var a = sfxCache[n]; if (!a) { a = sfxCache[n] = new Audio(file); a.preload = 'auto'; }
        var c = a.cloneNode(); c.volume = Math.max(0, Math.min(1, (vol == null ? 1 : vol) * settings.sfx)); var pr = c.play(); if (pr && pr.catch) pr.catch(function () {});
      } catch (e) {}
    },
    set: function (on) { settings.sfx = on ? 0.7 : 0; saveSettings(); },
    vol: function (v) { if (v != null) { settings.sfx = Math.max(0, Math.min(1, v)); saveSettings(); } return settings.sfx; }
  };
  // 배경음: 곡이 바뀔 때 스르륵 이어진다. 파일 안에 이음매 처리가 되어 있어 loop로 반복한다.
  var bgmEl = null, bgmName = null, bgmTimer = null, bgmWant = null;
  var Bgm = {
    play: function (name) {
      bgmWant = name;
      if (name === bgmName && bgmEl && !bgmEl.paused) return;
      var old = bgmEl; bgmName = name;
      try {
        var a = new Audio('bgm/' + name + '.ogg'); a.loop = true; a.volume = 0; bgmEl = a;
        var pr = a.play(); if (pr && pr.catch) pr.catch(function () { if (bgmEl === a) bgmName = null; });
      } catch (e) { bgmName = null; return; }
      if (old) fade(old, 0, 900, function () { old.pause(); });
      fade(bgmEl, settings.bgm, 1100);
    },
    stop: function () { bgmWant = null; if (bgmEl) { var o = bgmEl; fade(o, 0, 600, function () { o.pause(); }); } bgmEl = null; bgmName = null; },
    vol: function (v) { if (v != null) { settings.bgm = Math.max(0, Math.min(1, v)); saveSettings(); if (bgmEl) bgmEl.volume = settings.bgm; } return settings.bgm; },
    retry: function () { if (bgmEl && bgmName && !bgmEl.paused) return; if (bgmWant) Bgm.play(bgmWant); }
  };
  function fade(a, to, ms, done) {
    var from = a.volume, t0 = performance.now();
    (function step() {
      var k = Math.min(1, (performance.now() - t0) / ms); a.volume = Math.max(0, Math.min(1, from + (to - from) * k));
      if (k < 1) requestAnimationFrame(step); else if (done) done();
    })();
  }
  G.Sfx = Sfx; G.Bgm = Bgm;
  G.Assets = { art: art, load: load, ensure: ensure, get: get, frame: frame, whiteOf: whiteOf, ANIM: ANIM, ok: function () { return true; }, useTheme: useTheme, themeFiles: themeFiles, themeId: themeId, bg: bg };
})(window);
