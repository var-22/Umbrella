// Service worker: makes the app installable, keeps the app shell available offline,
// and shows phone notifications (pop-up + notification tray), even when the app is closed.
const CACHE = 'umbrella-shell-v6';

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['/', '/manifest.webmanifest', '/app-icon-192.png', '/sounds/crystal.mp3', '/sounds/bubble.mp3', '/sounds/marimba.mp3', '/sounds/aurora.mp3'])).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).pathname.startsWith('/api/')) return; // API always live
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req).then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put('/', copy)).catch(() => {});
        return res;
      }).catch(() => caches.match('/'))
    );
  }
});

// ---------- phone notifications ----------
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : '' }; }
  const title = d.title || 'The Learning Umbrella';
  const options = {
    body: d.body || 'You have a new update',
    icon: '/app-icon-192.png',
    badge: '/badge-96.png',
    tag: d.tag || 'learning-umbrella',
    image: d.image || undefined,            // large picture banner in the expanded notification
    actions: (d.actions || []).slice(0, 2), // e.g. "Review now" / "Later"
    renotify: true,
    requireInteraction: d.type === 'approval' || d.type === 'approved', // approvals stay on screen until handled
    vibrate: [90, 50, 90, 50, 220], // our own "ta-ta-taaa" vibration pattern
    data: { url: d.url || '/', type: d.type || 'general', actionToken: d.actionToken },
    timestamp: Date.now(),
  };
  e.waitUntil((async () => {
    await self.registration.showNotification(title, options);
    // if the app is open, ask it to play the Learning Umbrella chime
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    wins.forEach((w) => w.postMessage({ type: 'lu-push', kind: d.type || 'general', title, body: options.body, url: options.data.url }));
  })());
});

const openUrl = async (path) => {
  const url = new URL(path || '/', self.location.origin).href;
  const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const w of wins) {
    if (w.url.startsWith(self.location.origin)) { await w.focus(); w.navigate?.(url); return; }
  }
  await self.clients.openWindow(url);
};

self.addEventListener('notificationclick', (e) => {
  const n = e.notification;
  const data = n.data || {};
  n.close();
  if (e.action === 'later') return; // "Later" just dismisses

  // One-tap buttons (Approve & send, Retry failed): do it in the background, no need to open the app
  if (['approve', 'retry', 'send'].includes(e.action) && data.actionToken) {
    e.waitUntil((async () => {
      let r;
      try {
        const res = await fetch('/api/push/act', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include', body: JSON.stringify({ token: data.actionToken, action: e.action }) });
        r = await res.json();
      } catch { r = { ok: false, title: '📶 No connection', body: 'Could not reach the school app. Tap to open it and try again.' }; }
      await self.registration.showNotification(r.title, {
        body: r.body, icon: '/app-icon-192.png', badge: '/badge-96.png',
        tag: n.tag + '-done', vibrate: r.ok ? [60, 40, 60] : [200],
        actions: [{ action: 'open', title: r.ok ? '📊 Track delivery' : 'Open app' }],
        data: { url: r.url || data.url || '/', type: 'general' }, timestamp: Date.now(),
      });
    })());
    return;
  }
  e.waitUntil(openUrl(data.url));
});
