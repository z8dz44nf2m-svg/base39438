/* 39438進数変換器 Service Worker
   オフラインでも開けるようにアプリ本体をプリキャッシュする。
   更新するときは VERSION を上げること（古いキャッシュは activate で削除）。 */
"use strict";

var VERSION = "v2";
var STATIC_CACHE = "base39438-static-" + VERSION;
var RUNTIME_CACHE = "base39438-runtime-" + VERSION;

var PRECACHE_URLS = [
  "./",
  "./index.html",
  "./favicon.svg",
  "./apple-touch-icon.png",
  "./icon-192.png",
  "./icon-512.png",
  "./manifest.webmanifest"
];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then(function (cache) {
        return cache.addAll(PRECACHE_URLS);
      })
      .then(function () {
        return self.skipWaiting();
      })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches
      .keys()
      .then(function (keys) {
        return Promise.all(
          keys.map(function (key) {
            if (key !== STATIC_CACHE && key !== RUNTIME_CACHE) {
              return caches.delete(key);
            }
            return Promise.resolve(false);
          })
        );
      })
      .then(function () {
        return self.clients.claim();
      })
  );
});

function isCacheable(response) {
  return response && (response.status === 200 || response.type === "opaque");
}

/* キャッシュ優先 + 裏で更新（stale-while-revalidate） */
function staleWhileRevalidate(request, cacheName) {
  return caches.open(cacheName).then(function (cache) {
    return cache.match(request).then(function (cached) {
      var network = fetch(request)
        .then(function (response) {
          if (isCacheable(response)) {
            cache.put(request, response.clone());
          }
          return response;
        })
        .catch(function () {
          return cached;
        });
      return cached || network;
    });
  });
}

self.addEventListener("fetch", function (event) {
  var request = event.request;
  if (request.method !== "GET") return;

  var url = new URL(request.url);

  /* ページ遷移: ネットワーク優先 → 失敗時はキャッシュの index.html */
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then(function (response) {
          if (isCacheable(response)) {
            var copy = response.clone();
            caches.open(STATIC_CACHE).then(function (cache) {
              cache.put("./index.html", copy);
            });
          }
          return response;
        })
        .catch(function () {
          return caches
            .match("./index.html", { ignoreSearch: true })
            .then(function (cached) {
              return cached || caches.match("./", { ignoreSearch: true });
            });
        })
    );
    return;
  }

  /* 同一オリジンの静的ファイル: キャッシュ優先 + 裏で更新 */
  if (url.origin === self.location.origin) {
    event.respondWith(staleWhileRevalidate(request, STATIC_CACHE));
    return;
  }

  /* Tailwind CDN / Google Fonts 等: 実行時キャッシュ（失敗しても本体は壊れない） */
  if (
    url.hostname === "cdn.tailwindcss.com" ||
    url.hostname === "fonts.googleapis.com" ||
    url.hostname === "fonts.gstatic.com"
  ) {
    event.respondWith(staleWhileRevalidate(request, RUNTIME_CACHE));
  }
});
