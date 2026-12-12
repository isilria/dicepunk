/* AI: 프로토에서는 파티 구성만 판단한다. (턴 중 선택지는 아직 없음) */
(function (G) {
  'use strict';
  var D = G.DATA;

  function shuffle(a, rng) {
    a = a.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rng() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }

  // 영웅 4명 중 3명을 무작위로 뽑고, 공격은 공격값이 높은 순, 방어는 방어값이 높은 순으로 배치
  function supScore(h) { return h.stats.int + (h.fac === '넷러너' ? D.CFG.NET_ATK_SUP : h.fac === '덱커' ? D.CFG.DECK_SUP * 2 : 0); }
  function smartParty(rng) {                       // 3명을 뽑아 지원(보조값 최고) → 공격(공격력 높은 쪽) → 방어로 세운다
    var pick = ['피지컬', '넷러너', '덱커'].map(function (f) { return shuffle(D.HEROES.filter(function (h) { return h.fac === f; }), rng)[0]; });   // 클래스마다 한 명씩
    pick.sort(function (a, b) { return supScore(b) - supScore(a); });
    var int = pick.shift();
    pick.sort(function (a, b) { return b.stats.atk - a.stats.atk; });
    var atk = pick.shift(), def = pick.shift();
    return { atk: atk.id, def: def.id, int: int.id };
  }
  // 예산 안에서 무작위로 3명을 뽑는다 (예산을 거의 다 쓰는 조합 우선, 고비용 3명은 금지)
  function budgetParty(rng, B) {
    var H = D.HEROES, best = null;
    for (var t = 0; t < 4000; t++) {
      var a = shuffle(H, rng).slice(0, 3), s = a[0].cost + a[1].cost + a[2].cost;
      if (s > B || s < B - (t < 2500 ? 1 : 3)) continue;
      if (a.filter(function (h) { return h.cost >= D.CFG.HIGH_COST; }).length > D.CFG.MAX_HIGH) continue;
      best = a; break;
    }
    if (!best) best = shuffle(H.filter(function (h) { return h.cost <= 6; }), rng).slice(0, 3);
    var pick = best.slice();
    pick.sort(function (x, y) { return supScore(y) - supScore(x); });
    var int = pick.shift();
    pick.sort(function (x, y) { return y.stats.atk - x.stats.atk; });
    var atk = pick.shift(), def = pick.shift();
    return { atk: atk.id, def: def.id, int: int.id };
  }
  function aiParty(rng, B) { return budgetParty(rng, B || D.CFG.BUDGET_DEFAULT); }
  function randomParty(rng, B) { return budgetParty(rng, B || D.CFG.BUDGET_DEFAULT); }

  G.AI = { aiParty: aiParty, randomParty: randomParty };
})(typeof globalThis !== 'undefined' ? globalThis : window);
