/**
 * Boutique en ligne KOUMI — Document Master 2 (septembre 2026) :
 * commandes en six statuts (§2.2), ventes en ligne (§2.3), statistiques (§3.2),
 * Pixel Facebook (§3.3), suppression d'un produit (§1.1).
 */
import { apiRequestWithAuth } from './client';

function withQuery(path, params = {}) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value));
  });
  const query = search.toString();
  return query ? `${path}?${query}` : path;
}

async function unwrap(promise) {
  const json = await promise;
  return json?.data ?? json;
}

/** Les six statuts tels que le vendeur les lit — miroir de `SHOP_ORDER_STATUS_LABELS`. */
export const SHOP_ORDER_STATUSES = [
  { key: 'received', label: 'Commande', icon: 'clipboard-text-outline' },
  { key: 'preparing', label: 'Confirmée', icon: 'check-decagram-outline' },
  { key: 'ready', label: 'Prête', icon: 'package-variant-closed-check' },
  { key: 'delivering', label: 'Livraison', icon: 'moped-outline' },
  { key: 'delivered', label: 'Vendu', icon: 'cash-check' },
  { key: 'cancelled', label: 'Annulé', icon: 'close-circle-outline' },
];

export function getShopOrders({ shopId, status, page } = {}) {
  return apiRequestWithAuth(withQuery('/orders/', { shop_id: shopId, status, page }));
}

export function getShopOrderCounts({ shopId } = {}) {
  return unwrap(apiRequestWithAuth(withQuery('/orders/counts/', { shop_id: shopId })));
}

/**
 * Commandes qui attendent le vendeur : reçues, confirmées, prêtes, en
 * livraison. Calculé à partir de `by_status` plutôt que demandé au serveur :
 * le point de comptage Boutique ne sert pas de regroupement « en cours »,
 * et la pastille doit fonctionner avec le backend déjà en production.
 */
export const SHOP_ORDER_PENDING_STATUSES = ['received', 'preparing', 'ready', 'delivering'];

export function pendingShopOrders(counts) {
  const byStatus = counts?.by_status || {};
  return SHOP_ORDER_PENDING_STATUSES.reduce(
    (total, status) => total + (Number(byStatus[status]) || 0),
    0
  );
}

export function getShopOrder(orderId) {
  return unwrap(apiRequestWithAuth(`/orders/${orderId}/`));
}

/**
 * Prévient KOUMI au sujet d'une commande — sans rien y changer.
 *
 * Remplace `updateShopOrderStatus` depuis le 26 oct. 2026 : les étapes sont
 * confirmées par le back-office (le serveur répond 403 à l'ancienne route).
 */
export function notifyKoumiAboutShopOrder(orderId, notice, note = '') {
  return unwrap(
    apiRequestWithAuth(`/orders/${orderId}/notify-koumi/`, {
      method: 'POST',
      body: { notice, ...(note ? { note } : {}) },
    })
  );
}

/** Vente comptable unique d'une commande « Vendu ». */
export function validateShopOrderSale(orderId) {
  return unwrap(apiRequestWithAuth(`/orders/${orderId}/validate-sale/`, { method: 'POST', body: {} }));
}

export function getShopOnlineSalesSummary({ shopId, period = 'today', dateFrom, dateTo } = {}) {
  return unwrap(
    apiRequestWithAuth(
      withQuery('/orders/seller/sales/summary/', {
        shop_id: shopId,
        period,
        date_from: dateFrom,
        date_to: dateTo,
      })
    )
  );
}

export function getShopInsights({ shopId, period = 'today' }) {
  return unwrap(apiRequestWithAuth(withQuery(`/shops/${shopId}/insights/`, { period })));
}

export function getShopMarketing(shopId) {
  return unwrap(apiRequestWithAuth(`/shops/${shopId}/marketing/`));
}

export function saveShopPixel(shopId, facebookPixelId) {
  return unwrap(
    apiRequestWithAuth(`/shops/${shopId}/marketing/`, {
      method: 'PATCH',
      body: { facebook_pixel_id: facebookPixelId },
    })
  );
}

/** Suppression définitive — 409 si le produit est lié à des documents comptables. */
export function deleteProduct(productId) {
  return apiRequestWithAuth(`/products/${productId}/`, { method: 'DELETE' });
}
