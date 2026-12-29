/* baeblove service worker: keeps the app's own files so it opens without a connection.
   Data is not handled here; see src/lib/offlineQueue.ts. Cache name mirrors
   APP_CONFIG.storage.offline.shellCacheName. */
const SHELL = 'bae-shell-v1';

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((n) => n.startsWith('bae-shell-') && n !== SHELL).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

  // Pages: try the network first so a new version shows at once. On a weak signal the saved
  // copy opens after a short wait instead of a long blank screen; without a connection it
  // opens straight away.
  if (req.mode === 'navigate') {
    event.respondWith(openPage(req, event));
    return;
  }

  // Built files carry a hash in their name, so a cached copy is always the right one.
  const isStatic =
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/icons/') ||
    /\.(?:js|css|woff2?|png|svg|webmanifest|ico)$/.test(url.pathname);
  if (!isStatic) return;
  event.respondWith(
    caches.match(req).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(SHELL).then((c) => c.put(req, copy));
          }
          return res;
        })
    )
  );
});

const PAGE_WAIT_MS = 4000;
const OLD_FILE_DAYS = 14;

async function openPage(req, event) {
  const saved = await caches.match('/');
  const fresh = fetch(req).then((res) => {
    if (res.ok) {
      const copy = res.clone();
      event.waitUntil(
        caches
          .open(SHELL)
          .then((c) => c.put('/', copy.clone()).then(() => copy.text()))
          .then((html) => removeOldFiles(html))
          .catch(() => undefined)
      );
    }
    return res;
  });
  if (!saved) return fresh.catch(() => Response.error());
  if (self.navigator && self.navigator.onLine === false) return saved;
  const slow = new Promise((resolve) => setTimeout(() => resolve(saved), PAGE_WAIT_MS));
  return Promise.race([fresh.catch(() => saved), slow]);
}

// Every update adds new built files. Drop the ones the current version no longer uses once
// they are a couple of weeks old, so the saved copy on the phone does not grow without end.
// "In use" = named by the page, or by a script that is itself in use (tabs load as separate files).
async function removeOldFiles(html) {
  const cache = await caches.open(SHELL);
  const cutoff = Date.now() - OLD_FILE_DAYS * 86400000;
  const files = [];
  for (const request of await cache.keys()) {
    const path = new URL(request.url).pathname;
    if (path.startsWith('/assets/') && /\.(?:js|css)$/.test(path)) files.push({ request, name: path.slice(path.lastIndexOf('/') + 1) });
  }
  const inUse = new Set();
  let texts = [html];
  while (texts.length) {
    const next = [];
    for (const file of files) {
      if (inUse.has(file.name) || !texts.some((t) => t.includes(file.name))) continue;
      inUse.add(file.name);
      if (file.name.endsWith('.js')) {
        const res = await cache.match(file.request);
        if (res) next.push(await res.text());
      }
    }
    texts = next;
  }
  for (const file of files) {
    if (inUse.has(file.name)) continue;
    const res = await cache.match(file.request);
    const savedAt = Date.parse((res && res.headers.get('date')) || '');
    if (Number.isFinite(savedAt) && savedAt < cutoff) await cache.delete(file.request);
  }
}

// Reminders sent by the server (api/push-run.ts) while the app is closed.
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = { body: event.data ? event.data.text() : '' };
  }
  // A 1 on the app icon until the app is opened, which then works out the real number (src/lib/appBadge.ts).
  if (self.navigator.setAppBadge) self.navigator.setAppBadge(1).catch(() => undefined);
  event.waitUntil(
    self.registration.showNotification(data.title || 'baeblove reminder', {
      body: data.body || '',
      tag: data.tag || 'baelove-reminder',
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      data: { url: data.url || '/' },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if ('focus' in client) return client.focus();
      }
      return self.clients.openWindow(target);
    })
  );
});
