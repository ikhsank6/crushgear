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
  if (request.mode === 'navigate' && url.href.startsWith(scope)) {
    event.respondWith(caches.open(cacheName).then(async cache => await cache.match(index, { ignoreVary: true }) ?? fetch(request)));
  } else if (assets.has(url.href)) {
    // One cached representation per static URL, shared by preload and render requests.
    event.respondWith(caches.open(cacheName).then(async cache => await cache.match(url.href, { ignoreVary: true }) ?? fetch(request)));
  }
});
