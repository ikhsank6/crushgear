/* Build replaces the version and asset manifest. */
const scope = self.registration.scope;
const prefix = 'gear-bentur:' + scope + ':';
const cacheName = prefix + '__VERSION__';
const manifest = /* ASSET_MANIFEST */ [];
const index = new URL('index.html', scope).href;
const urls = manifest.map(file => new URL(file, scope).href);
const assets = new Set(urls);
let cachePreparation;

async function cacheAssets() {
  const cache = await caches.open(cacheName);
  const needed = (await Promise.all(urls.map(async url => await cache.match(url, { ignoreVary: true }) ? null : url))).filter(Boolean);
  if (needed.length) await cache.addAll(needed.map(url => new Request(url, { cache: 'reload' })));
}

function prepare() {
  cachePreparation ??= cacheAssets().finally(() => { cachePreparation = undefined; });
  return cachePreparation;
}

// Aset tanpa hash (HTML, manifest, audio, model) selalu utamakan jaringan agar perubahan langsung
// terdeteksi di browser, lalu jatuh ke cache saat offline.
function isNetworkFirst(url) {
  const rel = url.href.slice(scope.length).split('?')[0];
  return rel === '' || rel === 'index.html' || rel === 'manifest.webmanifest' || rel.startsWith('audio/') || rel.startsWith('models/');
}

async function networkFirst(request, fallbackUrl) {
  const cache = await caches.open(cacheName);
  try {
    const fresh = await fetch(new Request(request.url, { cache: 'no-cache' }));
    if (fresh.ok) cache.put(fallbackUrl, fresh.clone());
    return fresh;
  } catch {
    return (await cache.match(fallbackUrl, { ignoreSearch: true, ignoreVary: true }))
      ?? (await cache.match(request, { ignoreSearch: true, ignoreVary: true }));
  }
}

self.addEventListener('install', event => {
  event.waitUntil(prepare().then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(prefix) && key !== cacheName).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (event.data !== 'prepare-offline' || !event.ports[0]) return;
  event.waitUntil(prepare().then(
    () => event.ports[0].postMessage({ ready: true }),
    () => event.ports[0].postMessage({ ready: false }),
  ));
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (!url.href.startsWith(scope)) return;
  const cleanUrl = url.origin + url.pathname;
  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request, index));
  } else if (isNetworkFirst(url)) {
    event.respondWith(networkFirst(request, cleanUrl));
  } else if (assets.has(cleanUrl)) {
    // Aset di folder assets/ sudah diberi hash oleh Vite, jadi aman disajikan cepat dari cache.
    event.respondWith(caches.open(cacheName).then(async cache => await cache.match(cleanUrl, { ignoreVary: true }) ?? fetch(request)));
  }
});
