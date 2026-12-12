/* 임시 도트 스프라이트(12x12). 문자 하나가 한 픽셀이고 팔레트로 색을 입힌다.
   최종 아트가 나오면 이 파일 대신 PNG 시트로 교체하면 된다. */
(function (G) {
  'use strict';
  var PAL = { k: '#2b2118', w: '#f7f1e1', r: '#c0392b', b: '#2e6fb7', g: '#3f8f4a', p: '#7a4fb0',
              y: '#e0b030', n: '#8a5a2b', s: '#f0c8a0', e: '#9a9a9a', d: '#5a3a22', x: '#8e2a2a' };

  function flag(c, m) {
    var rows = ['..kn........', '..knkkkkkkk.'];
    m.forEach(function (r) { rows.push('..kn' + r.replace(/#/g, 'w').replace(/\./g, c) + 'k'); });
    rows.push('..knkkkkkkk.', '..kn........', '..kn........', 'kkkkkk......');
    return rows;
  }
  var SQ  = ['.......', '..####.', '..####.', '..####.', '..####.', '.......'];
  var TRI = ['.......', '...#...', '..###..', '.#####.', '#######', '.......'];
  var DIA = ['.......', '...#...', '..###..', '.#####.', '..###..', '...#...'];
  var CIR = ['.......', '..###..', '.#####.', '.#####.', '..###..', '.......'];

  function hero(c) {
    var R = function (n) { return new Array(n + 1).join(c); };
    return ['....kkkk....', '..kkkkkkkk..', '.kkkkkkkkkk.', '..kssssssk..', '..kskssksk..', '..kssssssk..',
            '...kkkkkk...',
            '..k' + R(6) + 'k..',
            '.k' + R(3) + 'yy' + R(3) + 'k.',
            '.k' + R(8) + 'k.',
            '..k' + R(6) + 'k..',
            '..kk....kk..'];
  }

  var ROWS = {
    flag_mu: flag('r', SQ), flag_seong: flag('b', TRI), flag_pung: flag('g', DIA), flag_chaek: flag('p', CIR),
    hero_mu: hero('r'), hero_seong: hero('b'), hero_pung: hero('g'), hero_chaek: hero('p'),
    supply: ['....kyyk....', '.....kk.....', '...kkkkkk...', '..knnnnnnk..', '.knnnnnnnnk.', '.knnnwwnnnk.',
             '.knnwnnwnnk.', '.knnnnnnnnk.', '.knnnnnnnnk.', '..knnnnnnk..', '...kkkkkk...', '............'],
    drum: ['............', '..kkkkkkkk..', '.kwwwwwwwwk.', '.kwwwwwwwwk.', '..kkkkkkkk..', '..krrrrrrk..',
           '..krrrrrrk..', '..krrrrrrk..', '..krrrrrrk..', '..kkkkkkkk..', '.kn......nk.', '............'],
    helmet: ['.k........k.', '.ky......yk.', '..kyk..kyk..', '..kkkkkkkk..', '.kxxxxxxxxk.', '.kxxxxxxxxk.',
             '.kkkkkkkkkk.', '.kssssssssk.', '.kskssssksk.', '.kssssssssk.', '..kkkkkkkk..', '............'],
    gate: ['kk.kk.kk.kk.', 'keeeeeeeeeek', 'keeeeeeeeeek', 'keeekkkkeeek', 'keekddddkeek', 'keekddddkeek',
           'keekddddkeek', 'keekddddkeek', 'keekddddkeek', 'keekddddkeek', 'keeeeeeeeeek', 'kkkkkkkkkkkk']
  };

  var cache = {};
  function get(name) {
    if (cache[name]) return cache[name];
    var rows = ROWS[name];
    var cv = document.createElement('canvas');
    cv.width = 12; cv.height = 12;
    var x = cv.getContext('2d');
    rows.forEach(function (r, y) {
      for (var i = 0; i < 12; i++) {
        var ch = r.charAt(i);
        if (ch && ch !== '.' && PAL[ch]) { x.fillStyle = PAL[ch]; x.fillRect(i, y, 1, 1); }
      }
    });
    cache[name] = cv;
    return cv;
  }
  function draw(ctx, name, cx, cy, scale) {
    var cv = get(name), s = 12 * scale;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(cv, Math.round(cx - s / 2), Math.round(cy - s / 2), s, s);
  }

  G.Sprites = { get: get, draw: draw };
})(window);
