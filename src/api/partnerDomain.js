import { apiRequestWithAuth } from './client';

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

export function getSellerOnboardingStatus() {
  return apiRequestWithAuth('/seller/onboarding/status/', { method: 'GET' });
}

export function postSellerOnboardingComplete(body = {}) {
  return apiRequestWithAuth('/seller/onboarding/complete/', { method: 'POST', body });
}

/** @param {Record<string, string | number | undefined>} [params] */
export function getDashboardKpis(params) {
  return apiRequestWithAuth(withQuery('/dashboard/kpis/', params));
}

/** @param {Record<string, string | number | undefined>} [params] */
export function getDashboardAnalytics(params) {
  return apiRequestWithAuth(withQuery('/dashboard/analytics/', params));
}

/** @param {Record<string, string | number | undefined>} [params] */
export function listRecentSales(params) {
  return apiRequestWithAuth(withQuery('/sales/recent/', params));
}

/** @param {Record<string, string | number | undefined>} [params] */
export function listRecentExpenses(params) {
  return apiRequestWithAuth(withQuery('/expenses/recent/', params));
}

/** @param {Record<string, string | number | undefined>} [params] */
export function listInventoryAlerts(params) {
  return apiRequestWithAuth(withQuery('/inventory/alerts/', params));
}

/** @param {Record<string, string | number | undefined>} [params] */
export function listNotifications(params) {
  return apiRequestWithAuth(withQuery('/notifications/', params));
}

/** @param {Record<string, string | number | undefined>} [params] */
export function listShops(params) {
  return apiRequestWithAuth(withQuery('/shops/', params));
}

export function getShop(id) {
  return apiRequestWithAuth(`/shops/${id}/`);
}

export function patchShop(id, body) {
  return apiRequestWithAuth(`/shops/${id}/`, { method: 'PATCH', body });
}

export function getSellerProfile() {
  return apiRequestWithAuth('/seller/profile/');
}

export function patchSellerProfile(body) {
  return apiRequestWithAuth('/seller/profile/', { method: 'PATCH', body });
}

export function deactivateSellerAccount(reason) {
  return apiRequestWithAuth('/seller/deactivate-account/', {
    method: 'POST',
    body: { reason: reason || 'user_request' },
  });
}

// ── Boutique : catalogue (portage de koumi-pay/src/api/partnerDomain.js) ──────

/** @param {Record<string, string | number | undefined>} [params] */
export function listProducts(params) {
  return apiRequestWithAuth(withQuery('/products/', params));
}

/** Produits actifs du stock pas encore publiés dans la boutique. */
export function listUnlistedStockProducts(params) {
  return apiRequestWithAuth(
    withQuery('/inventory/products/', { ...params, is_listed_in_shop: 'false', is_active: 'true' })
  );
}

export function getProduct(id) {
  return apiRequestWithAuth(`/products/${id}/`);
}

export function deactivateProduct(id) {
  return apiRequestWithAuth(`/products/${id}/deactivate/`, { method: 'POST', body: {} });
}

export function reactivateProduct(id) {
  return apiRequestWithAuth(`/products/${id}/reactivate/`, { method: 'POST', body: {} });
}

/** @param {Record<string, string | number | undefined>} [params] */
export function listProductCategories(params) {
  return apiRequestWithAuth(withQuery('/products/categories/', params));
}

export function getShopStats({ shopId, dateFrom, dateTo }) {
  return apiRequestWithAuth(withQuery(`/shops/${shopId}/stats/`, { date_from: dateFrom, date_to: dateTo }));
}

/** PATCH JSON d'un produit (ex. `{ is_listed_in_shop: false }`). */
export function updateProduct(id, body) {
  return apiRequestWithAuth(`/products/${id}/`, { method: 'PATCH', body });
}

// ── Formulaire produit : création, photos, vidéo ──────────────────────────────

/** Les fichiers (`File`) partent en multipart ; tableaux et objets en JSON (`_ParseableJSONField`). */
function toProductFormData(payload) {
  const form = new FormData();
  Object.entries(payload || {}).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') return;
    if (value instanceof Blob) form.append(key, value);
    else if (typeof value === 'object') form.append(key, JSON.stringify(value));
    else form.append(key, String(value));
  });
  return form;
}

function hasFile(payload) {
  return Object.values(payload || {}).some((v) => v instanceof Blob);
}

export function createProduct(body) {
  return apiRequestWithAuth('/products/', {
    method: 'POST',
    body: hasFile(body) ? toProductFormData(body) : body,
  });
}

/** PATCH d'un produit avec fichier (photo principale). */
export function updateProductWithFile(id, body) {
  return apiRequestWithAuth(`/products/${id}/`, { method: 'PATCH', body: toProductFormData(body) });
}

export function listProductPhotos(id) {
  return apiRequestWithAuth(`/products/${id}/photos/`);
}

/** Ajoute des photos à la galerie (8 maximum par produit). */
export function uploadProductPhotos(id, files) {
  const form = new FormData();
  (files || []).forEach((file) => form.append('images', file));
  return apiRequestWithAuth(`/products/${id}/photos/`, { method: 'POST', body: form });
}

export function deleteProductPhoto(id, photoId) {
  return apiRequestWithAuth(`/products/${id}/photos/?photo_id=${encodeURIComponent(photoId)}`, { method: 'DELETE' });
}

/** Vidéo MP4 / MOV / AVI, 50 Mo et 60 s au plus — le serveur revalide. */
export function uploadProductVideo(id, file, durationSeconds, thumbnail) {
  const form = new FormData();
  form.append('video', file);
  form.append('duration_seconds', String(Math.round(durationSeconds)));
  if (thumbnail) form.append('thumbnail', thumbnail, 'thumbnail.jpg');
  return apiRequestWithAuth(`/products/${id}/video/`, { method: 'POST', body: form });
}

export function deleteProductVideo(id) {
  return apiRequestWithAuth(`/products/${id}/video/`, { method: 'DELETE' });
}

// ── Position et horaires de la boutique (lus par KOUMI acheteur) ──────────────

export function getShopLocation(shopId) {
  return apiRequestWithAuth(`/shops/${shopId}/location/`);
}

export function saveShopLocationToServer(shopId, body) {
  return apiRequestWithAuth(`/shops/${shopId}/location/`, { method: 'PUT', body });
}
