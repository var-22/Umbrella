// Service worker: makes the app installable, keeps the app shell available offline,
// and shows phone notifications (pop-up + notification tray), even when the app is closed.
const CACHE = 'umbrella-shell-v7';
const SHELL = ['/', '/guide.html', '/guide.js', '/manifest.webmanifest', '/app-icon-192.png', '/favicon.svg',
  '/sounds/crystal.mp3', '/sounds/bubble.mp3', '/sounds/marimba.mp3', '/sounds/aurora.mp3'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

const save = (key, res) => {
  if (res && res.ok && res.type === 'basic') { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(key, copy)).catch(() => {}); }
  return res;
};

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  // only this site's own files; the API, uploads and other sites always go live
  if (req.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/') || url.pathname.startsWith('/media/')) return;

  if (req.mode === 'navigate') {
    // pages: newest from the network, the saved copy when offline. The guide and the app are saved separately.
    const key = url.pathname === '/guide.html' ? '/guide.html' : '/';
    e.respondWith(fetch(req).then((res) => save(key, res)).catch(() => caches.match(key)));
    return;
  }
  if (url.pathname.startsWith('/assets/')) {
    // built app files have a unique name per version: keep them, so the app opens offline
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => save(req, res))));
    return;
  }
  // icons, sounds, guide script: show the saved copy at once and refresh it in the background
  e.respondWith(caches.match(req).then((hit) => {
    const live = fetch(req).then((res) => save(req, res)).catch(() => hit);
    return hit || live;
  }));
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
