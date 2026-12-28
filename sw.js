/* 구도 카메라 (gudo-cam) v6 service worker
 * - App shell: network-first for page navigation (fresh updates), cache-first for icons/manifest.
 * - Google MediaPipe CDN/model assets: safe cache-first runtime caching so AI coaching can start offline.
 * - Photos never leave the device; this worker only stores app files.
 */
var CACHE_NAME = "gudo-cam-v6-1228";
var APP_SHELL = [
  "./",
  "./index.html",
  "./manifest.json",
  "./icon-192.png",
  "./icon-512.png",
  "./apple-touch-icon.png"
];
var CDN_HOSTS = ["cdn.jsdelivr.net", "storage.googleapis.com"];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return cache.addAll(APP_SHELL);
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        if (key.indexOf("gudo-cam-") === 0 && key !== CACHE_NAME) {
          return caches.delete(key);
        }
        return null;
      }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

function putCopy(cacheKey, response) {
  try {
    var copy = response.clone();
    return caches.open(CACHE_NAME).then(function (cache) {
      return cache.put(cacheKey, copy);
    }).catch(function () {});
  } catch (e) {
    return Promise.resolve();
  }
}

function networkFirstNav(request) {
  return fetch(request).then(function (response) {
    if (response && response.ok) {
      putCopy("./index.html", response);
    }
    return response;
  }).catch(function () {
    return caches.match("./index.html").then(function (hit) {
      if (hit) return hit;
      return caches.match("./");
    }).then(function (hit) {
      if (hit) return hit;
      return caches.match(request, { ignoreSearch: true });
    });
  });
}

function cacheFirstSameOrigin(request) {
  return caches.match(request, { ignoreSearch: true }).then(function (cached) {
    if (cached) return cached;
    return fetch(request).then(function (response) {
      if (response && response.ok && response.status === 200 && response.type === "basic") {
        putCopy(request, response);
      }
      return response;
    });
  });
}

function runtimeCacheCdn(request) {
  // Partial (Range) requests must always reach the network to stay valid.
  if (request.headers && request.headers.has("range")) return fetch(request);
  return caches.match(request).then(function (cached) {
    if (cached) return cached;
    return fetch(request).then(function (response) {
      // Only store full, readable responses. Opaque/error responses still go to the page but are not cached.
      if (response && response.status === 200 && (response.type === "basic" || response.type === "cors")) {
        putCopy(request, response);
      }
      return response;
    });
  });
}

self.addEventListener("fetch", function (event) {
  var request = event.request;
  if (request.method !== "GET") return;
  var url;
  try { url = new URL(request.url); } catch (e) { return; }
  if (url.protocol !== "http:" && url.protocol !== "https:") return;

  if (url.origin === self.location.origin) {
    if (request.mode === "navigate" || url.pathname.slice(-1) === "/" || url.pathname.slice(-5) === ".html") {
      event.respondWith(networkFirstNav(request));
      return;
    }
    event.respondWith(cacheFirstSameOrigin(request));
    return;
  }

  if (CDN_HOSTS.indexOf(url.hostname) !== -1) {
    event.respondWith(runtimeCacheCdn(request));
    return;
  }
  // Everything else (unrelated origins) goes straight to the network untouched.
});
