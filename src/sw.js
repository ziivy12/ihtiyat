/* عامل الخدمة: فتح التطبيق فورًا من النسخة المحفوظة (وبلا اتصال)، وإشعارات حصص الاحتياط */
/* global __FILES__, __BUILD__ */
const NAME = 'ihtiyat-' + __BUILD__, FILES = __FILES__, SCOPE = self.registration.scope;
self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(NAME).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'no-cache' })))));
});
// الأصل ziivy12.github.io مشترك بين مواقع، فلا تُحذف إلا نسخ هذا التطبيق
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x.startsWith('ihtiyat-') && x !== NAME).map((x) => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const r = e.request;
  if (r.method !== 'GET' || !r.url.startsWith(SCOPE)) return;
  e.respondWith(caches.open(NAME).then((c) => c.match(r.mode === 'navigate' ? './' : r, { ignoreSearch: r.mode === 'navigate' })).then((hit) => hit || fetch(r)));
});
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data.json(); } catch { /* رسالة بلا محتوى */ }
  e.waitUntil(self.registration.showNotification(d.title || 'الاحتياط الإلكتروني', {
    body: d.body || '', dir: 'rtl', lang: 'ar', icon: 'icons/icon-192.png', badge: 'icons/badge-72.png', tag: d.tag || 'zbm', renotify: true, requireInteraction: true, data: { link: d.link }
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const m = /^\/?(#\/[\w\-/?=&]*)$/.exec(e.notification.data?.link || ''), hash = m ? m[1] : '#/my';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (list) => {
    const w = list.find((c) => c.url.startsWith(SCOPE));
    if (w) { w.postMessage({ type: 'open', hash }); try { await w.focus(); return; } catch { /* نفتح نافذة جديدة */ } }
    await self.clients.openWindow(SCOPE + hash);
  }));
});
