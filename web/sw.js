/* 주령구의 속사정 서비스워커: 한 번 불러온 파일을 저장해 두고(그림·소리는 처음 쓸 때 저장) 오프라인에서도 켜진다.
   코드(html/js/css)는 인터넷이 되면 항상 최신을 받고, 안 되면 저장본을 쓴다. 서버(Supabase) 요청과 소리 파일은 건드리지 않는다. */
var VER = 'dp-v0.56.0';
var SHELL = ['./', './index.html', './css/style.css', './manifest.webmanifest', './pwa/icon-192.png', './pwa/icon-512.png'];
self.addEventListener('install', function (e) { e.waitUntil(caches.open(VER).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); })); });
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k !== VER; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin) return;                         // 서버 통신 등 다른 주소는 그대로
  if (r.headers.has('range') || r.destination === 'audio' || r.destination === 'video') return;   // 소리는 브라우저가 직접(Range 요청 문제 방지)
  var code = /\.(html|js|css|webmanifest)$/.test(u.pathname) || u.pathname.endsWith('/');
  if (code) {                                                                               // 코드: 네트워크 우선, 실패하면 저장본
    e.respondWith(fetch(r).then(function (res) { if (res.ok) { var cp = res.clone(); caches.open(VER).then(function (c) { c.put(r, cp); }); } return res; }).catch(function () { return caches.match(r, { ignoreSearch: true }); }));
  } else {                                                                                  // 그림·글꼴: 저장본 우선, 없으면 받아서 저장
    e.respondWith(caches.match(r).then(function (hit) { return hit || fetch(r).then(function (res) { if (res.ok) { var cp = res.clone(); caches.open(VER).then(function (c) { c.put(r, cp); }); } return res; }); }));
  }
});
