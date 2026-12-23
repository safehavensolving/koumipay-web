/*
 * Service worker des notifications push de KOUMI PAI web (Web Push, VAPID).
 *
 * Le pendant navigateur des notifications Expo de l'application koumi-pay : le
 * serveur double chaque notification vendeur d'un push sur les navigateurs
 * abonnés (voir src/utils/pushNotifications.js). Charge utile reçue :
 *   { title, body, data: { app: 'koumi_pay', notification_id, type, severity, related_id, url } }
 *
 * Un appui sur la notification ouvre l'écran Notifications, comme sur mobile :
 * on remet au premier plan un onglet KOUMI déjà ouvert (et on l'y emmène), ou
 * on en ouvre un.
 *
 * Aucun cache, aucune interception réseau : ce fichier ne fait que du push.
 */

const DEFAULT_URL = '/notifications';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

function readPayload(event) {
  if (!event.data) return {};
  try {
    return event.data.json() || {};
  } catch {
    return { body: event.data.text() };
  }
}

self.addEventListener('push', (event) => {
  const payload = readPayload(event);
  const data = payload.data && typeof payload.data === 'object' ? payload.data : {};
  const title = payload.title || 'KOUMI PAI';
  const options = {
    body: payload.body || '',
    icon: '/logo.png',
    badge: '/favicon.png',
    lang: 'fr',
    data: { ...data, url: data.url || DEFAULT_URL },
  };
  // Une même notification renvoyée ne s'empile pas.
  if (data.notification_id) options.tag = String(data.notification_id);
  event.waitUntil(
    (async () => {
      await self.registration.showNotification(title, options);
      // Onglets ouverts : rafraîchir la cloche (mobile : addPushReceivedListener).
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      windows.forEach((client) => client.postMessage({ type: 'koumi:push', data }));
    })()
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || DEFAULT_URL, self.location.origin);
  // Jamais vers un autre site, quoi que contienne la charge utile.
  const url = target.origin === self.location.origin ? target.href : new URL(DEFAULT_URL, self.location.origin).href;

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const open = windows.find((client) => new URL(client.url).origin === self.location.origin);
      if (open) {
        let client = open;
        try {
          client = (await open.focus()) || open;
        } catch {
          // focus refusé : on navigue quand même
        }
        if (client.url !== url && 'navigate' in client) {
          try {
            await client.navigate(url);
            return;
          } catch {
            // onglet non contrôlé par ce service worker : on en ouvre un
          }
        } else {
          return;
        }
      }
      await self.clients.openWindow(url);
    })()
  );
});
