/**
 * API Restaurant — copie web de koumi-pay/src/api/restaurant.js : mêmes
 * chemins, mêmes paramètres. Les fichiers sont des `File` / `Blob` du
 * navigateur au lieu des objets `{ uri, name, type }` de React Native.
 */
import { apiRequestWithAuth } from '../../api/client';

const BASE = '/restaurant';

function withQuery(path, params) {
  const q = new URLSearchParams();
  Object.entries(params || {}).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') q.append(k, String(v));
  });
  const s = q.toString();
  return s ? `${path}?${s}` : path;
}

function isFile(value) {
  return typeof Blob !== 'undefined' && value instanceof Blob;
}

function hasFile(payload) {
  return Boolean(payload && typeof payload === 'object' && Object.values(payload).some(isFile));
}

function toMultipartFormData(payload) {
  const form = new FormData();
  Object.entries(payload || {}).forEach(([key, value]) => {
    if (value === undefined || value === null) return;
    if (isFile(value)) {
      form.append(key, value, value.name || `${key}.jpg`);
      return;
    }
    if (Array.isArray(value) || typeof value === 'object') {
      form.append(key, JSON.stringify(value));
      return;
    }
    if (value === '') return;
    form.append(key, String(value));
  });
  return form;
}

/** Déballe l'enveloppe `{ success, data }` (même règle que le mobile). */
async function unwrap(promise) {
  const res = await promise;
  if (res && typeof res === 'object' && 'data' in res) return res.data;
  return res;
}

export function asList(data) {
  if (Array.isArray(data)) return data;
  return Array.isArray(data?.results) ? data.results : [];
}

// ── Catégories de menu ───────────────────────────────────────────────────────

export function getMenuCategories({ shopId, includeDefaults = false } = {}) {
  return unwrap(
    apiRequestWithAuth(
      withQuery(`${BASE}/menu/categories/`, { shop_id: shopId, include_defaults: includeDefaults ? 1 : undefined })
    )
  );
}

export function createMenuCategory({ shopId, ...rest }) {
  return unwrap(apiRequestWithAuth(`${BASE}/menu/categories/`, { method: 'POST', body: { shop_id: shopId, ...rest } }));
}

export function updateMenuCategory(id, data) {
  return unwrap(apiRequestWithAuth(`${BASE}/menu/categories/${id}/`, { method: 'PATCH', body: data }));
}

export function deleteMenuCategory(id) {
  return apiRequestWithAuth(`${BASE}/menu/categories/${id}/`, { method: 'DELETE' });
}

/** `kind: 'default'` → catégorie par défaut KOUMI (`categoryId` = type de plat). */
export function getMenuCategoryDetail(categoryId, { kind, shopId } = {}) {
  return unwrap(
    apiRequestWithAuth(
      withQuery(`${BASE}/menu/categories/${categoryId}/`, {
        kind: kind === 'default' ? 'default' : undefined,
        shop_id: kind === 'default' ? shopId : undefined,
      })
    )
  );
}

export function reorderMenuCategories({ shopId, categoryIds }) {
  return unwrap(
    apiRequestWithAuth(`${BASE}/menu/categories/reorder/`, {
      method: 'POST',
      body: { shop_id: shopId, category_ids: categoryIds },
    })
  );
}

/** Range un plat : catégorie perso (`null` = la retirer) ou, avec `kind: 'default'`, catégorie par défaut. */
export function setMenuItemCategory(dishId, categoryId, { kind } = {}) {
  const body = kind === 'default' ? { dish_type_id: categoryId } : { category_id: categoryId || null };
  return unwrap(apiRequestWithAuth(`${BASE}/menu/items/${dishId}/category/`, { method: 'POST', body }));
}

export function getMenuLink({ shopId }) {
  return unwrap(apiRequestWithAuth(`${BASE}/menu/link/?shop_id=${encodeURIComponent(shopId)}`));
}

// ── Plats ────────────────────────────────────────────────────────────────────

export function getMenuItems({ shopId, status } = {}) {
  return unwrap(apiRequestWithAuth(withQuery(`${BASE}/menu/items/`, { shop_id: shopId, status })));
}

export function createMenuItem({ shopId, ...rest }) {
  const body = { shop_id: shopId, ...rest };
  return unwrap(
    apiRequestWithAuth(`${BASE}/menu/items/`, { method: 'POST', body: hasFile(body) ? toMultipartFormData(body) : body })
  );
}

export function updateMenuItem(id, payload) {
  return unwrap(
    apiRequestWithAuth(`${BASE}/menu/items/${id}/`, {
      method: 'PATCH',
      body: hasFile(payload) ? toMultipartFormData(payload) : payload,
    })
  );
}

export function deleteMenuItem(id) {
  return apiRequestWithAuth(`${BASE}/menu/items/${id}/`, { method: 'DELETE' });
}

/** @param {'available'|'unavailable'|'out_of_stock'} status */
export function toggleMenuItemStatus(id, status) {
  return unwrap(apiRequestWithAuth(`${BASE}/menu/items/${id}/status/`, { method: 'PATCH', body: { status } }));
}

export function getMenuItemComposition(id) {
  return unwrap(apiRequestWithAuth(`${BASE}/menu/items/${id}/composition/`));
}

export function saveMenuItemComposition(id, payload) {
  return unwrap(apiRequestWithAuth(`${BASE}/menu/items/${id}/composition/`, { method: 'PUT', body: payload }));
}

export function getMenuItemPhotos(id) {
  return unwrap(apiRequestWithAuth(`${BASE}/menu/items/${id}/photos/`));
}

export function uploadMenuItemPhotos(id, files) {
  const form = new FormData();
  (files || []).forEach((file) => form.append('images', file, file.name || 'photo.jpg'));
  return unwrap(apiRequestWithAuth(`${BASE}/menu/items/${id}/photos/`, { method: 'POST', body: form }));
}

export function deleteMenuItemPhoto(id, photoId) {
  return unwrap(
    apiRequestWithAuth(`${BASE}/menu/items/${id}/photos/?photo_id=${encodeURIComponent(photoId)}`, { method: 'DELETE' })
  );
}

/** Vidéo MP4/MOV ≤ 50 Mo ≤ 60 s ; le serveur revalide durée et poids. */
export function uploadMenuItemVideo(id, file, durationSeconds, thumbnail) {
  const form = new FormData();
  form.append('video', file, file.name || 'video.mp4');
  form.append('duration_seconds', String(Math.round(durationSeconds || 0)));
  if (thumbnail) form.append('thumbnail', thumbnail, 'thumbnail.jpg');
  return unwrap(apiRequestWithAuth(`${BASE}/menu/items/${id}/video/`, { method: 'POST', body: form }));
}

export function deleteMenuItemVideo(id) {
  return unwrap(apiRequestWithAuth(`${BASE}/menu/items/${id}/video/`, { method: 'DELETE' }));
}

export function uploadVariantImage(dishId, variantId, file) {
  const form = new FormData();
  form.append('image', file, file.name || 'variante.jpg');
  return unwrap(
    apiRequestWithAuth(`${BASE}/menu/items/${dishId}/variants/${variantId}/image/`, { method: 'POST', body: form })
  );
}

export function deleteVariantImage(dishId, variantId) {
  return unwrap(apiRequestWithAuth(`${BASE}/menu/items/${dishId}/variants/${variantId}/image/`, { method: 'DELETE' }));
}

/** Un seul plat mis en avant par restaurant : le serveur désactive l'autre. */
export function setMenuItemSponsorship(id, enabled) {
  return unwrap(
    apiRequestWithAuth(`${BASE}/menu/items/${id}/sponsorship/`, { method: 'POST', body: { enabled: Boolean(enabled) } })
  );
}

// ── Listes globales, suppléments, accompagnements ────────────────────────────

export function getRestaurantTaxonomies() {
  return unwrap(apiRequestWithAuth(`${BASE}/taxonomies/`));
}

export function getSupplements({ shopId, activeOnly = true } = {}) {
  return unwrap(
    apiRequestWithAuth(withQuery(`${BASE}/supplements/`, { shop_id: shopId, active_only: activeOnly ? 1 : undefined }))
  );
}

export function createSupplement({ shopId, name, price }) {
  return unwrap(apiRequestWithAuth(`${BASE}/supplements/`, { method: 'POST', body: { shop_id: shopId, name, price } }));
}

export function getAccompaniments({ shopId, activeOnly = true } = {}) {
  return unwrap(
    apiRequestWithAuth(withQuery(`${BASE}/accompaniments/`, { shop_id: shopId, active_only: activeOnly ? 1 : undefined }))
  );
}

export function createAccompaniment({ shopId, name }) {
  return unwrap(apiRequestWithAuth(`${BASE}/accompaniments/`, { method: 'POST', body: { shop_id: shopId, name } }));
}

// ── Commandes en ligne (6 statuts, Master 3 §3) ──────────────────────────────

export const FOOD_ORDER_STATUSES = [
  { key: 'received', label: 'Commande' },
  { key: 'preparing', label: 'Confirmée' },
  { key: 'ready', label: 'Prête' },
  { key: 'delivering', label: 'Livraison' },
  { key: 'delivered', label: 'Vendu' },
  { key: 'cancelled', label: 'Annulé' },
];

export function getFoodOrders({ shopId, status, bucket, page, pageSize } = {}) {
  return apiRequestWithAuth(
    withQuery(`${BASE}/seller/food-orders/`, { shop_id: shopId, status, bucket, page, page_size: pageSize })
  );
}

/** Compteurs : par regroupement (`in_progress`…), par statut (`by_status`) et total (`all`). */
export function getFoodOrderCounts({ shopId } = {}) {
  return unwrap(apiRequestWithAuth(withQuery(`${BASE}/seller/food-orders/counts/`, { shop_id: shopId })));
}

export function getFoodOrder(orderId) {
  return unwrap(apiRequestWithAuth(`${BASE}/seller/food-orders/${orderId}/`));
}

export function validateFoodOrderSale(orderId) {
  return unwrap(apiRequestWithAuth(`${BASE}/seller/food-orders/${orderId}/validate-sale/`, { method: 'POST', body: {} }));
}

/** Prévient KOUMI — ne change ni le statut, ni la course, ni l'argent (26 oct. 2026). */
export function notifyKoumiAboutFoodOrder(orderId, notice, note = '') {
  return unwrap(
    apiRequestWithAuth(`${BASE}/orders/${orderId}/notify-koumi/`, {
      method: 'POST',
      body: { notice, ...(note ? { note } : {}) },
    })
  );
}

// ── Ventes en ligne (Master 3 §4) ────────────────────────────────────────────

export function getOnlineSalesSummary({ shopId, period = 'today', dateFrom, dateTo } = {}) {
  return unwrap(
    apiRequestWithAuth(
      withQuery(`${BASE}/seller/sales/summary/`, { shop_id: shopId, period, date_from: dateFrom, date_to: dateTo })
    )
  );
}
