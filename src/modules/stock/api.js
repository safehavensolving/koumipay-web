/**
 * Appels API du module Stock — recopiés de koumi-pay/src/api/partnerDomain.js
 * (mêmes chemins, mêmes paramètres). Ce qui existe déjà dans
 * `src/api/partnerDomain.js` (getProduct, createProduct, updateProduct,
 * listProductCategories, deactivate/reactivateProduct…) est importé par les pages.
 */
import { ApiError, apiRequestWithAuth, extractPagedResults, getApiBaseUrl } from '../../api/client';
import { barcodeCandidates } from './barcode';

const ACCESS_KEY = 'koumi_partner_access_jwt';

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

// ── Inventaire ────────────────────────────────────────────────────────────────

/** @param {Record<string, string | number | undefined>} [params] */
export function listInventoryProducts(params) {
  return apiRequestWithAuth(withQuery('/inventory/products/', params));
}

/**
 * Master 1 §2.2 — totaux du stock calculés côté serveur sur TOUS les produits
 * (valeur, produits, ruptures, stock bas, services), indépendants de la
 * pagination par 20 de la liste.
 */
export function getInventorySummary(params) {
  return apiRequestWithAuth(withQuery('/inventory/summary/', params));
}

/**
 * Master 1 §2.1 — produit correspondant à un code-barres lu.
 * Le serveur filtre en `barcode=` exact : on essaie les écritures équivalentes
 * du même code (EAN-13 sans sa clé, UPC-A…), en série, la première qui répond gagne.
 */
export async function findInventoryProductByBarcode(barcode, shopId) {
  for (const candidate of barcodeCandidates(barcode)) {
    const json = await listInventoryProducts({
      barcode: candidate,
      page_size: 1,
      ...(shopId ? { shop_id: shopId } : {}),
    });
    const found = extractPagedResults(json).results[0];
    if (found) return found;
  }
  return null;
}

export function adjustInventory(productId, body) {
  return apiRequestWithAuth(`/inventory/products/${productId}/adjust/`, { method: 'POST', body });
}

export function getInventoryProductHistory(productId, params) {
  return apiRequestWithAuth(withQuery(`/inventory/products/${productId}/history/`, params));
}

export function getProductSalesHistory(productId, params) {
  return apiRequestWithAuth(withQuery(`/inventory/products/${productId}/sales-history/`, params));
}

/** Suppression définitive — 409 `product_has_documents` si le produit est lié à des documents. */
export function deleteProduct(productId) {
  return apiRequestWithAuth(`/products/${productId}/`, { method: 'DELETE' });
}

// ── Catégories (rayons) ───────────────────────────────────────────────────────

function categoryBody(body) {
  const hasFile = Object.values(body || {}).some((v) => v instanceof Blob);
  if (!hasFile) return body;
  const form = new FormData();
  Object.entries(body).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') return;
    if (value instanceof Blob) form.append(key, value);
    else form.append(key, String(value));
  });
  return form;
}

export function getProductCategory(id) {
  return apiRequestWithAuth(`/products/categories/${id}/`);
}

export function createProductCategory(body) {
  return apiRequestWithAuth('/products/categories/', { method: 'POST', body: categoryBody(body) });
}

export function updateProductCategory(id, body) {
  return apiRequestWithAuth(`/products/categories/${id}/`, { method: 'PATCH', body: categoryBody(body) });
}

export function deactivateProductCategory(id) {
  return apiRequestWithAuth(`/products/categories/${id}/deactivate/`, { method: 'POST', body: {} });
}

export function reactivateProductCategory(id) {
  return apiRequestWithAuth(`/products/categories/${id}/reactivate/`, { method: 'POST', body: {} });
}

/**
 * Toutes les pages d'une liste (le serveur plafonne `page_size` à 100 et
 * renvoie la première page sans le dire) — on suit `next`, 30 pages au plus.
 */
export async function fetchAllPages(fetchPage, params = {}, maxPages = 30) {
  const all = [];
  for (let page = 1; page <= maxPages; page += 1) {
    const { results, next } = extractPagedResults(await fetchPage({ ...params, page, page_size: 100 }));
    all.push(...results);
    if (!next || !results.length) break;
  }
  return all;
}

// ── Fichiers (export Excel, modèle d'import) ─────────────────────────────────

function readAccessToken() {
  try {
    return window.localStorage.getItem(ACCESS_KEY);
  } catch {
    return null;
  }
}

/**
 * GET authentifié qui lit un fichier binaire. `apiRequestWithAuth` fait
 * `res.json()` : inutilisable ici. Sur 401, un appel JSON authentifié
 * déclenche le rafraîchissement du jeton, puis on réessaie une fois.
 */
async function fetchAuthBlob(path, params) {
  const url = withQuery(`${getApiBaseUrl()}/api/v1${path}`, params);
  const run = () => {
    const token = readAccessToken();
    return fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  };
  let res = await run();
  if (res.status === 401) {
    await apiRequestWithAuth('/me/').catch(() => {});
    res = await run();
  }
  if (res.status === 401) {
    throw new ApiError(401, { errors: [{ message: 'Session expirée. Veuillez vous reconnecter.' }] });
  }
  if (!res.ok) {
    const json = await res.json().catch(() => ({}));
    throw new ApiError(res.status, json);
  }
  return res.blob();
}

/** Déclenche le téléchargement d'un Blob par le navigateur. */
export function saveBlob(blob, fileName) {
  const href = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = href;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(href), 1000);
}

/** Export Excel du stock (`preset` ou `date_from`/`date_to`, `shop_id`, `stock_status`). */
export function downloadStockExport(params) {
  return fetchAuthBlob('/inventory/export/', params);
}

/** Export Excel des mouvements (`movement_type`, `product_id`…). */
export function downloadMovementsExport(params) {
  return fetchAuthBlob('/inventory/movements/export/', params);
}

/** Modèle Excel d'import de produits. */
export function downloadProductImportTemplate(params) {
  return fetchAuthBlob('/inventory/import/template/', params);
}

// ── Import produits ───────────────────────────────────────────────────────────

/**
 * Analyse un fichier .xlsx/.csv sans rien écrire en base.
 * @param {File} file
 * @returns {Promise<object>} { counts, valid, duplicates, errors, warnings }
 */
export function previewProductImport(file, shopId) {
  const form = new FormData();
  form.append('file', file, file.name);
  if (shopId) form.append('shop_id', shopId);
  return apiRequestWithAuth('/inventory/import/preview/', { method: 'POST', body: form });
}

/**
 * Importe les lignes validées.
 * @param {object} payload { valid, duplicates, duplicate_strategy, shop_id }
 */
export function commitProductImport(payload) {
  return apiRequestWithAuth('/inventory/import/commit/', { method: 'POST', body: payload });
}
