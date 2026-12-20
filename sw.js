// 只保存不會變動的大檔案（字型、PDF 程式）；其他檔案一律向網路要最新版
const CACHE = 'lyrics-big-1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('lyrics-big-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url), base = new URL(self.registration.scope).pathname;
  if (u.origin !== location.origin || !/^(fonts|lib)\//.test(u.pathname.slice(base.length))) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE), hit = await c.match(u.pathname); if (hit) return hit;
    const r = await fetch(e.request); if (r.status === 200) e.waitUntil(c.put(u.pathname, r.clone()).catch(() => {}));
    return r;
  })());
});
