// Uygulama dosyalarını önbelleğe alır: internet yokken de açılır.
// Önce ağ denenir (güncellemeler hemen gelsin), ağ yoksa önbellek kullanılır.
// Notalar tarayıcı deposunda (IndexedDB) durur; bu dosya onlara dokunmaz.
const CACHE = 'piyano-takip-v2';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e =>
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  ),
);

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  // Sayfanın kendisi her seferinde sunucuya sorularak alınır (eski sürüm takılı kalmasın).
  const fresh = req.mode === 'navigate' ? fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }) : fetch(req);
  e.respondWith(
    fresh
      .then(res => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req).then(r => r || caches.match('/piyano-takip/'))),
  );
});
