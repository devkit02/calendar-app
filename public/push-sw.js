// Notifications from the push server (worker/), loaded into the service worker that the build makes.
// A push is shown at once; a tap opens the item in the app: an open window goes there, else a new one opens.

self.addEventListener('push', (event) => {
  let m = {};
  try {
    m = event.data ? event.data.json() : {};
  } catch {
    m = { title: event.data ? event.data.text() : '' };
  }
  event.waitUntil(
    self.registration.showNotification(m.title || 'calendar-app', {
      body: m.body || '',
      tag: m.tag || undefined,
      data: { url: m.url || '' },
      icon: 'pwa-192x192.png',
      badge: 'pwa-64x64.png',
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || './', self.registration.scope).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const open = windows.find((c) => c.url.startsWith(self.registration.scope));
      if (open) {
        await open.focus();
        open.postMessage({ type: 'open', url });
        return;
      }
      await self.clients.openWindow(url);
    })(),
  );
});
