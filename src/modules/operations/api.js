/**
 * Appels du module Opérations (Wallet, Livraisons, Notifications) — recopiés
 * de koumi-pay/src/api/wallet.js, notifications.js, payments.js et de la
 * partie « Livraison » de partnerDomain.js : mêmes chemins, mêmes paramètres.
 */
import { apiRequest, apiRequestWithAuth } from '../../api/client';

function withQuery(path, params) {
  const q = new URLSearchParams();
  if (params) {
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') {
        q.append(k, String(v));
      }
    });
  }
  const s = q.toString();
  return s ? `${path}?${s}` : path;
}

/** Enveloppe `{ data: … }` du serveur → charge utile. */
export function unwrap(json) {
  return json?.data ?? json;
}

// ── Wallet ────────────────────────────────────────────────────────────────
/** Solde et état du wallet du vendeur connecté. */
export function getWallet() {
  return apiRequestWithAuth('/wallets/me/');
}

/** Historique des transactions (100 dernières, non paginé côté serveur). */
export function getWalletTransactions() {
  return apiRequestWithAuth('/wallets/me/transactions/');
}

/** @param {{ amount: number, method: string, account_number: string, account_name: string }} body */
export function requestWithdrawal(body) {
  return apiRequestWithAuth('/wallets/me/withdrawals/', { method: 'POST', body });
}

// ── Notifications ─────────────────────────────────────────────────────────
/** Le serveur plafonne `limit` à 20 et ne pagine pas. */
export function getNotifications({ limit = 20, includeRead = false, shopId } = {}) {
  const params = new URLSearchParams({ limit: String(limit) });
  if (includeRead) params.set('include_read', 'true');
  if (shopId) params.set('shop_id', shopId);
  return apiRequestWithAuth(`/notifications/?${params}`);
}

export function markNotificationRead(id) {
  return apiRequestWithAuth(`/notifications/${id}/read/`, { method: 'PATCH' });
}

export function markAllNotificationsRead() {
  return apiRequestWithAuth('/notifications/read-all/', { method: 'POST' });
}

// ── Livraisons des commandes (DeliveriesScreen) ───────────────────────────
export function listDeliveries(params) {
  return apiRequestWithAuth(withQuery('/deliveries/', params));
}

// ── Demandes de livraison ─────────────────────────────────────────────────
export function listDeliveryRequests(params) {
  return apiRequestWithAuth(withQuery('/deliveries/requests/', params));
}

export function getDeliveryRequest(id) {
  return apiRequestWithAuth(`/deliveries/requests/${id}/`);
}

export function getDeliveryRequestRoute(id, reason = 'initial_route') {
  const qs = new URLSearchParams({ reason }).toString();
  return apiRequestWithAuth(`/deliveries/requests/${id}/route/?${qs}`);
}

export function createDeliveryRequestDraft(shopId) {
  return apiRequestWithAuth('/deliveries/requests/draft/', {
    method: 'POST',
    body: shopId ? { shop_id: shopId } : {},
  });
}

export function updateDeliveryRequestDraft(id, body) {
  return apiRequestWithAuth(`/deliveries/requests/${id}/`, { method: 'PATCH', body });
}

export function discardDeliveryRequestDraft(id) {
  return apiRequestWithAuth(`/deliveries/requests/${id}/`, { method: 'DELETE' });
}

export function finalizeDeliveryRequest(id, body) {
  return apiRequestWithAuth(`/deliveries/requests/${id}/finalize/`, { method: 'POST', body });
}

/** Barème (base, tarif/km, grilles, tricycle, remise aller-retour, taxi moto). */
export function getDeliveryPricing() {
  return apiRequestWithAuth('/deliveries/pricing/');
}

/**
 * Distance ROUTIERE et prix de la course, mesurés par le serveur (une seule
 * requête Google Directions, mise en cache sur le couple départ/arrivée).
 * À vol d'oiseau, le trajet du client sortait 10,8 km là où la route en fait
 * 14,9 — 38 % de course payés par KOUMI. Brief du 14 décembre 2026.
 */
export function quoteDeliveryRequest(body) {
  return apiRequestWithAuth('/deliveries/quote/', { method: 'POST', body });
}

/** Vérifie le code de la carte livreur (« LIV0042 ») avant attribution. */
export function lookupDelivererCard(code, requestId) {
  return apiRequestWithAuth(
    withQuery('/deliveries/deliverers/lookup/', { code, request_id: requestId || undefined })
  );
}

/** Attribue le livreur à une demande encore en attente. */
export function assignDeliveryRequestByCard(id, cardCode) {
  return apiRequestWithAuth(`/deliveries/requests/${id}/assign-by-card/`, {
    method: 'POST',
    body: { card_code: cardCode },
  });
}

export function createDeliveryRequestLocationLink(id, field) {
  return apiRequestWithAuth(`/deliveries/requests/${id}/location-link/`, {
    method: 'POST',
    body: { field },
  });
}

/** Seule étape encore confirmable par le demandeur (8 nov. 2026) — le serveur décide. */
export function confirmDeliveryRequestPickup(id) {
  return apiRequestWithAuth(`/deliveries/requests/${id}/confirm-pickup/`, { method: 'POST', body: {} });
}

/** Avec `method: 'chapchap'`, la réponse porte `online_payment` (page à ouvrir). */
export function payDeliveryRequest(id, { method, phone, returnUrl = '' } = {}) {
  return apiRequestWithAuth(`/deliveries/requests/${id}/pay/`, {
    method: 'POST',
    body: { method, phone, return_url: returnUrl },
  });
}

/** @param {File} file */
export function uploadDeliveryRequestPhoto(requestId, file) {
  const form = new FormData();
  form.append('photo', file, file.name || `photo_${Date.now()}.jpg`);
  return apiRequestWithAuth(`/deliveries/requests/${requestId}/photos/`, { method: 'POST', body: form });
}

// ── Adresses (proxy serveur Google Places) ────────────────────────────────
export function placesAutocomplete(params) {
  return apiRequestWithAuth(withQuery('/places/autocomplete/', params));
}

export function placesGeocode(placeId, sessionToken) {
  return apiRequestWithAuth(withQuery('/places/geocode/', { place_id: placeId, session_token: sessionToken }));
}

// ── Paiement en ligne ─────────────────────────────────────────────────────
/** Statut d'un paiement ChapChap ; `refresh` fait interroger l'opérateur. */
export function getOnlinePayment(reference, { refresh = true } = {}) {
  const suffix = refresh ? '?refresh=1' : '';
  return apiRequest(`/payments/online/${encodeURIComponent(reference)}/${suffix}`);
}
