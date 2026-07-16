// 서비스워커 — 페이지 셸 캐싱(신호 약한 지하/기계실에서도 화면이 뜨게)
// 백엔드(script.google.com) 호출은 캐시하지 않고 항상 네트워크로 보낸다.
var CACHE = 'sohwagi-v4';
var ASSETS = ['./', './index.html', './app.js', './config.js', './manifest.webmanifest', './icon.svg'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(ASSETS); }));
  self.skipWaiting();
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.map(function (k) { if (k !== CACHE) return caches.delete(k); }));
  }));
  self.clients.claim();
});

self.addEventListener('fetch', function (e) {
  var url = new URL(e.request.url);
  if (url.origin !== location.origin) return; // 외부(백엔드 JSONP 등)는 건드리지 않음
  // 네트워크 우선(코드 갱신 즉시 반영), 실패하면 캐시로 폴백
  e.respondWith(
    fetch(e.request).then(function (res) {
      var copy = res.clone();
      caches.open(CACHE).then(function (c) { c.put(e.request, copy); });
      return res;
    }).catch(function () {
      return caches.match(e.request).then(function (m) { return m || caches.match('./index.html'); });
    })
  );
});
