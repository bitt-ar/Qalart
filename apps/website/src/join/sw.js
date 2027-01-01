/* Qalart web join service worker: shows the "your turn" notification when the page is locked.
   No fetch handler and no caching: the page and API always come fresh from the network. */
const TURN_TITLES = {
  en: 'It’s your turn!',
  ar: 'حان دورك!',
  fr: 'C’est votre tour !',
  es: '¡Es tu turno!',
  de: 'Du bist dran!',
  tr: 'Sıra sizde!',
};

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const locale = typeof data.locale === 'string' ? data.locale : 'en';
  const title = TURN_TITLES[locale] ?? TURN_TITLES.en;
  const parts = [data.caller, data.queueName, data.ticketCode].filter((p) => typeof p === 'string' && p.trim());
  const body = parts.join(' · ') || title;
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: '__ICON192__',
      badge: '__ICON32__',
      tag: 'qalart-turn',
      data: { ticketId: typeof data.ticketId === 'string' ? data.ticketId : '' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of clients) {
        if ('focus' in client) {
          await client.focus();
          return;
        }
      }
      await self.clients.openWindow('/');
    })(),
  );
});
