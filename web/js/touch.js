/* 터치: 마우스를 올려야 나오는 설명(말풍선 툴팁)을 '길게 누르기'로도 볼 수 있게 한다.
   - 0.45초 이상 누르고 있으면 그 칸/카드의 설명이 뜨고, 손을 떼면 잠시 뒤 사라진다. 이때는 선택·클릭이 일어나지 않는다. */
(function () {
  'use strict';
  var timer = null, target = null, fired = false, sx = 0, sy = 0;
  function holder(el) { while (el && el !== document.body) { if (typeof el.onmouseenter === 'function') return el; el = el.parentNode; } return null; }
  document.addEventListener('touchstart', function (e) {
    var t = e.touches[0]; if (!t || e.touches.length > 1) return;
    fired = false; target = holder(e.target); if (!target) return;
    sx = t.clientX; sy = t.clientY;
    timer = setTimeout(function () {
      fired = true;
      try {
        var cid = target.dataset && target.dataset.cid;
        if (cid && window.castCardPreview) window.castCardPreview(cid); else target.onmouseenter(new MouseEvent('mouseenter'));
      } catch (x) {}
    }, 450);
  }, { passive: true, capture: true });
  document.addEventListener('touchmove', function (e) {
    var t = e.touches[0]; if (!t || !timer) return;
    if (Math.abs(t.clientX - sx) > 10 || Math.abs(t.clientY - sy) > 10) { clearTimeout(timer); timer = null; }
  }, { passive: true, capture: true });
  function end(e) {
    if (timer) { clearTimeout(timer); timer = null; }
    if (fired && target) {
      var tg = target; fired = false;
      if (e.cancelable) e.preventDefault();                              // 길게 눌렀을 때는 클릭으로 이어지지 않게
      setTimeout(function () { try { if (tg.onmouseleave) tg.onmouseleave(new MouseEvent('mouseleave')); } catch (x) {} }, 1800);
    }
  }
  document.addEventListener('touchend', end, { passive: false, capture: true });
  document.addEventListener('touchcancel', end, { passive: false, capture: true });

  // 폰·태블릿 가로 화면: 아이템 카드 칸을 보드 오른쪽 아래로 옮기고, 그 밖의 화면에서는 원래 자리(옆 칸)로 되돌린다
  var Q = '(max-height: 560px) and (orientation: landscape), (pointer: coarse) and (max-height: 760px) and (orientation: landscape)';
  var mq = window.matchMedia ? window.matchMedia(Q) : null, phs = {};
  window.isCompact = function () { return !!(mq && mq.matches); };
  function placeItems() {
    var bw = document.getElementById('boardWrap'); if (!bw) return;
    var side = document.getElementById('side'), roll = document.getElementById('btnRoll');
    ['items', 'miniBox'].forEach(function (id) {
      var el = document.getElementById(id); if (!el) return;
      if (!phs[id]) { phs[id] = document.createComment(id); el.parentNode.insertBefore(phs[id], el); }
      var to = id === 'items' ? bw : side;                                  // 아이템 카드: 보드 구석 / 미니맵: 옆 칸(굴리기 버튼 위)
      if (mq && mq.matches) { if (el.parentNode !== to) { if (id === 'miniBox' && roll && roll.parentNode === side) side.insertBefore(el, roll); else to.appendChild(el); } }
      else if (phs[id].parentNode && el.parentNode !== phs[id].parentNode) phs[id].parentNode.insertBefore(el, phs[id].nextSibling);
    });
  }
  document.addEventListener('DOMContentLoaded', placeItems);
  if (document.readyState !== 'loading') placeItems();
  function onMq() { placeItems(); if (window.relayoutPanels) try { window.relayoutPanels(); } catch (e) {} }
  if (mq) { if (mq.addEventListener) mq.addEventListener('change', onMq); else if (mq.addListener) mq.addListener(onMq); }
})();
