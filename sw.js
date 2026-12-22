// Keeps a copy of the iPad pages on the device (Home since 8 Dec 2026, all six pages later that day), so they
// open when the Mac can't be reached (Tailscale off, or the Mac asleep). Only the files listed here.
// Each file is asked from the Mac first (3 seconds), so edits on the Mac still show; the kept copy is the fallback.
// The week, patient and research data are not kept here: the pages already keep those themselves and send
// edits to the Mac when it is back (ipad.js).
var NAME = 'home-public-v7';
var FILES = ['index.html', 'home.html', 'week.html', 'patients.html', 'research.html', 'hep.html', 'money.html', 'health.html', 'ipad.js', 'ipad.css', 'ttc-stops.json', 'hep-data.json', 'home-icon.png', 'week-icon.png', 'patients-icon.png', 'research-icon.png', 'hep-icon.png', 'money-icon.png', 'health-icon.png'];
var BASE = new URL('./', self.location.href).pathname; // the folder this file is served from

// Fetch and keep any listed file that is not kept yet. One at a time, so a single failure does not stop the rest.
// Run at install and again whenever a page is opened, so a file missed once (a dropped connection) is picked up later.
function topUp() {
  return caches.open(NAME).then(function (c) {
    return Promise.all(FILES.map(function (f) {
      return c.match(f).then(function (kept) { return kept || c.add(f).catch(function () {}); });
    }));
  });
}

self.addEventListener('install', function (e) {
  e.waitUntil(topUp().then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return /^(home|pages)-/.test(k) && k !== NAME; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  var u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== self.location.origin || u.pathname.indexOf(BASE) !== 0) return;
  var file = u.pathname.slice(BASE.length) || 'index.html';
  // The scrambled photos (p/*.bin, 22 Dec 2026): a photo's file never changes, so the kept copy is used first and
  // each one is fetched once. The list of photos (p/index.bin) is asked for afresh, with the kept copy as fallback.
  if (/^p\/[\w-]+\.bin$/.test(file)) {
    e.respondWith(caches.open('photos-v1').then(function (cache) {
      var get = function () { return fetch(e.request).then(function (r) { if (r.ok) cache.put(file, r.clone()); return r; }); };
      return cache.match(file).then(function (kept) {
        if (file === 'p/index.bin') return get().catch(function () { return kept || Response.error(); });
        return kept || get();
      });
    }));
    return;
  }
  if (FILES.indexOf(file) < 0) return;
  if (e.request.mode === 'navigate') e.waitUntil(topUp());
  e.respondWith(caches.open(NAME).then(function (cache) {
    return cache.match(file).then(function (kept) {
      // 'no-cache': always check with the site, so a page changed there shows at once (the site lets browsers hold a file 10 minutes).
      var fresh = fetch(u.href, { cache: 'no-cache' }).then(function (r) { if (r.ok) cache.put(file, r.clone()); return r; });
      if (!kept) return fresh;
      var slow = new Promise(function (done) { setTimeout(function () { done(kept); }, 3000); });
      return Promise.race([fresh.catch(function () { return kept; }), slow]);
    });
  }));
});
