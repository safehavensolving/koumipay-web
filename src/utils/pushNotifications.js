/**
 * Notifications push de KOUMI PAI web (Web Push standard, VAPID) — déc. 2026.
 *
 * Pendant navigateur de `koumi-pay/src/utils/pushNotifications.js` : le
 * backend double chaque notification vendeur (InAppNotification) d'un push
 * Expo ET web sur les appareils abonnés. Ici :
 *   - `registerWebPush()` : service worker `/push-sw.js`, abonnement du
 *     navigateur avec la clé publique du serveur, puis enregistrement côté
 *     serveur (`POST /notifications/push-devices/web/`, idempotent) — dès
 *     qu'un vendeur est connecté et que la permission est accordée ;
 *   - `requestWebPushPermission()` : la demande système, à n'appeler que
 *     depuis un geste du vendeur (clic), puis abonnement ;
 *   - `unregisterWebPush(accessToken)` : désabonnement côté serveur à la
 *     déconnexion, avant que le jeton d'accès ne soit effacé ;
 *   - `usePushNotifications(user)` : hook monté une fois sous AuthProvider ;
 *   - `useWebPushPrompt()` : état du bandeau « Recevoir les notifications sur
 *     cet appareil » (page Notifications).
 *
 * Tout est silencieux et sans effet quand le navigateur ne sait pas faire
 * (Safari iOS hors écran d'accueil, navigation privée…), quand le serveur
 * n'expose pas de clé publique, ou quand la route n'existe pas encore (404).
 * Un appui sur la notification ouvre l'écran Notifications (`push-sw.js`).
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { apiRequest, apiRequestWithAuth } from '../api/client';

const PUSH_APP = 'koumi_pay';
const ENDPOINT_KEY = 'koumi:push:web-endpoint';
const SW_URL = '/push-sw.js';
const WEB_DEVICES_PATH = '/notifications/push-devices/web/';

export function isWebPushSupported() {
  return (
    typeof window !== 'undefined' &&
    window.isSecureContext !== false &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export function webPushPermission() {
  return isWebPushSupported() ? Notification.permission : 'unsupported';
}

let publicKeyPromise = null;
/** Clé publique VAPID du serveur, ou '' (non configuré, route absente). */
export function getWebPushPublicKey() {
  if (!isWebPushSupported()) return Promise.resolve('');
  if (!publicKeyPromise) {
    publicKeyPromise = apiRequest(WEB_DEVICES_PATH)
      .then((json) => (json?.data?.enabled && json?.data?.public_key) || '')
      .catch(() => '');
  }
  return publicKeyPromise;
}

function base64UrlToBytes(value) {
  const padded = `${value}${'='.repeat((4 - (value.length % 4)) % 4)}`.replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(padded);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

function sameKey(subscription, keyBytes) {
  const current = subscription?.options?.applicationServerKey;
  if (!current) return true; // navigateur qui ne l'expose pas : on garde
  const a = new Uint8Array(current);
  return a.length === keyBytes.length && a.every((b, i) => b === keyBytes[i]);
}

function deviceName() {
  const ua = navigator.userAgent || '';
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Navigateur';
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad|iPod/.test(ua) ? 'iOS' : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : '';
  return `${browser}${os ? ` · ${os}` : ''} (web)`.slice(0, 120);
}

function rememberEndpoint(endpoint) {
  try {
    if (endpoint) localStorage.setItem(ENDPOINT_KEY, endpoint);
    else localStorage.removeItem(ENDPOINT_KEY);
  } catch {
    // stockage indisponible : le désabonnement à la déconnexion sera sauté
  }
}

function storedEndpoint() {
  try {
    return localStorage.getItem(ENDPOINT_KEY) || '';
  } catch {
    return '';
  }
}

/**
 * Abonne ce navigateur pour le vendeur connecté. Ne demande jamais la
 * permission : sans permission accordée, ne fait rien. Renvoie l'endpoint
 * enregistré, ou `null`.
 */
export async function registerWebPush() {
  if (!isWebPushSupported() || Notification.permission !== 'granted') return null;
  const publicKey = await getWebPushPublicKey();
  if (!publicKey) return null;
  try {
    const registration = await navigator.serviceWorker.register(SW_URL, { scope: '/' });
    await navigator.serviceWorker.ready;
    const keyBytes = base64UrlToBytes(publicKey);
    let subscription = await registration.pushManager.getSubscription();
    if (subscription && !sameKey(subscription, keyBytes)) {
      // Paire VAPID changée côté serveur : l'ancien abonnement ne sert plus.
      await subscription.unsubscribe().catch(() => {});
      subscription = null;
    }
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes });
    }
    const json = subscription.toJSON();
    await apiRequestWithAuth(WEB_DEVICES_PATH, {
      method: 'POST',
      body: {
        subscription: { endpoint: json.endpoint, keys: json.keys },
        app: PUSH_APP,
        device_name: deviceName(),
      },
    });
    rememberEndpoint(json.endpoint);
    return json.endpoint;
  } catch (err) {
    // 404 (serveur pas encore déployé), 503 (non configuré), refus… : silence.
    console.warn('[push] abonnement web impossible', String(err?.message || err));
    return null;
  }
}

/**
 * Demande système de permission, puis abonnement. À appeler **depuis un
 * clic** : plusieurs navigateurs (Safari, Firefox) refusent la demande hors
 * d'un geste. Renvoie la permission obtenue.
 */
export async function requestWebPushPermission() {
  if (!isWebPushSupported()) return 'unsupported';
  let permission = Notification.permission;
  if (permission === 'default') {
    try {
      permission = await Notification.requestPermission();
    } catch {
      permission = Notification.permission;
    }
  }
  if (permission === 'granted') await registerWebPush();
  return permission;
}

/**
 * Juste après une connexion / inscription réussie : si le clic du client est
 * encore « frais » (activation utilisateur), on pose la question tout de
 * suite. Sinon rien — le bandeau de la page Notifications prend le relais.
 */
export function requestWebPushPermissionAfterLogin() {
  if (!isWebPushSupported() || Notification.permission !== 'default') return;
  const activation = navigator.userActivation;
  if (!activation || !activation.isActive) return;
  getWebPushPublicKey().then((key) => {
    if (key) requestWebPushPermission();
  });
}

/**
 * Désabonne ce navigateur côté serveur (déconnexion). Utilise le jeton
 * d'accès encore valide, sans relance ni rafraîchissement ; ne bloque jamais
 * plus de ~1,5 s. L'abonnement du navigateur est conservé : la prochaine
 * connexion le réattribue au bon compte sans redemander la permission.
 */
export async function unregisterWebPush(accessToken) {
  const endpoint = storedEndpoint();
  if (!endpoint) return;
  rememberEndpoint('');
  if (!accessToken) return;
  const request = apiRequest(WEB_DEVICES_PATH, {
    method: 'DELETE',
    body: { endpoint },
    token: accessToken,
  }).catch(() => {});
  const timeout = new Promise((resolve) => setTimeout(resolve, 1500));
  await Promise.race([request, timeout]);
}

/** Abonne le navigateur dès qu'un vendeur est connecté (permission déjà accordée). */
export function usePushNotifications(user) {
  const userId = user?.id || null;
  const registeredFor = useRef(null);

  // Clé lue d'avance : juste après le clic « Se connecter », la demande de
  // permission doit partir sans attendre le réseau (activation utilisateur).
  useEffect(() => {
    getWebPushPublicKey();
  }, []);

  useEffect(() => {
    if (!userId) {
      registeredFor.current = null;
      return;
    }
    if (registeredFor.current === userId) return;
    registeredFor.current = userId;
    registerWebPush();
  }, [userId]);
}

/**
 * Bandeau « Recevoir les notifications sur cet appareil » : visible quand le
 * navigateur sait faire, que le serveur expose sa clé et que la question n'a
 * pas encore été posée.
 */
export function useWebPushPrompt() {
  const [permission, setPermission] = useState(() => webPushPermission());
  const [available, setAvailable] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (permission !== 'default') return undefined;
    getWebPushPublicKey().then((key) => {
      if (!cancelled) setAvailable(Boolean(key));
    });
    return () => {
      cancelled = true;
    };
  }, [permission]);

  const enable = useCallback(async () => {
    setBusy(true);
    try {
      setPermission(await requestWebPushPermission());
    } finally {
      setBusy(false);
    }
  }, []);

  return { visible: available && permission === 'default', busy, enable };
}

/**
 * Abonne `callback` aux pushs reçus pendant qu'un onglet est ouvert (le
 * service worker prévient les onglets) ; renvoie la fonction de désabonnement.
 * Mobile : addPushReceivedListener (badge de la cloche).
 */
export function addPushReceivedListener(callback) {
  if (typeof navigator === 'undefined' || !navigator.serviceWorker) return () => {};
  const onMessage = (event) => {
    if (event.data?.type === 'koumi:push') callback?.(event.data.data || {});
  };
  navigator.serviceWorker.addEventListener('message', onMessage);
  return () => navigator.serviceWorker.removeEventListener('message', onMessage);
}
