const CACHE = 'speakup-v12';

const PRECACHE = [
  '/',
  '/index.html',
  '/manifest.json',
  '/js/app.js',
  '/js/audio.js',
  '/js/asr.js',
  '/js/asr-worker.js',
  '/js/vosk.js',
  '/js/scorer.js',
  '/lessons/beginner.json',
  '/icons/icon.svg',
  // vosk model — large file, cached on first load, served offline after
  '/models/vosk-model-small-en-us-0.15.tar.gz',
];

// Install: cache core assets
self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE)
      .then(c => c.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  );
});

// Activate: remove old caches
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Fetch: cache-first, fall back to network, cache new responses
self.addEventListener('fetch', e => {
  // Only handle http/https — skip chrome-extension://, data:, etc.
  if (e.request.method !== 'GET') return;
  if (!e.request.url.startsWith('http')) return;

  e.respondWith(
    caches.match(e.request).then(cached => {
      if (cached) return cached;

      return fetch(e.request).then(res => {
        // Only cache successful same-origin or cors responses
        if (res && res.status === 200 && (res.type === 'basic' || res.type === 'cors')) {
          const clone = res.clone();
          caches.open(CACHE).then(c => c.put(e.request, clone));
        }
        return res;
      }).catch(() => {
        // Offline + not cached: return index.html for navigate requests
        if (e.request.mode === 'navigate') return caches.match('/index.html');
      });
    })
  );
});
