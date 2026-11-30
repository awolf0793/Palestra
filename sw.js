// A ogni pubblicazione aumentare VERSION, altrimenti il telefono tiene i file vecchi.
const VERSION = 'palestra-v1';
const FILES = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/app.css',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './js/app.js',
  './js/backup.js',
  './js/db.js',
  './js/format.js',
  './js/main.js',
  './js/sets.js',
  './js/store.js',
  './js/ui/backup.js',
  './js/ui/dom.js',
  './js/ui/edit-workout.js',
  './js/ui/exercise.js',
  './js/ui/group.js',
  './js/ui/home.js',
  './js/ui/set-editor.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION)
    // `reload`: scarica dal server, non dalla cache HTTP del browser.
    .then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    // Lo stesso indirizzo può ospitare altri siti: si toccano solo le cache di questa app.
    .then((keys) => Promise.all(keys
      .filter((key) => key.startsWith('palestra-') && key !== VERSION)
      .map((key) => caches.delete(key))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  const navigation = request.mode === 'navigate';
  event.respondWith(caches.open(VERSION).then(async (cache) => (
    (await cache.match(request, { ignoreSearch: navigation }))
    ?? (navigation ? await cache.match('./index.html') : undefined)
    ?? fetch(request))));
});
