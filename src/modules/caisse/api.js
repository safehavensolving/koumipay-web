/**
 * Appels de la caisse — recopiés de koumi-pay/src/api/partnerDomain.js
 * (mêmes chemins, mêmes paramètres), plus l'ouverture authentifiée des
 * aperçus de documents (PNG reçu / PDF A4) dans un nouvel onglet.
 */
import { apiRequestWithAuth, extractPagedResults, getApiBaseUrl } from '../../api/client';
import { loadTokens } from '../../auth/tokenStorage';
import { barcodeCandidates } from './barcode';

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

// ── Catalogue ────────────────────────────────────────────────────────────────
export function listInventoryProducts(params) {
  return apiRequestWithAuth(withQuery('/inventory/products/', params));
}

/**
 * Tout le catalogue pour le sélecteur : `fields=picker` + `page_size=2000`
 * (un aller-retour). Sur un backend sans `fields=picker`, le serveur plafonne
 * à 100 et l'on suit `next` (20 pages max). `onPage` reçoit la liste cumulée.
 */
export async function listAllInventoryProducts(params = {}, { maxPages = 20, onPage } = {}) {
  const all = [];
  for (let page = 1; page <= maxPages; page += 1) {
    const json = await listInventoryProducts({ ...params, fields: 'picker', page, page_size: 2000 });
    const { results, next, count } = extractPagedResults(json);
    all.push(...results);
    onPage?.(all.slice(), { loaded: all.length, total: Math.max(count || 0, all.length) });
    if (!next || results.length === 0) break;
  }
  return all;
}

/** Produit d'un code-barres scanné : mêmes écritures équivalentes que le mobile, comparaisons exactes. */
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

/** Hôtel — occupations à venir d'une chambre. */
export function getProductOccupations(productId, params) {
  return apiRequestWithAuth(withQuery(`/products/${productId}/occupations/`, params));
}

// ── Ventes ───────────────────────────────────────────────────────────────────
export function getSale(id) {
  return apiRequestWithAuth(`/sales/${id}/`);
}

export function createSale(body) {
  return apiRequestWithAuth('/sales/', { method: 'POST', body });
}

export function paySale(saleId, body) {
  return apiRequestWithAuth(`/sales/${saleId}/payments/`, { method: 'POST', body });
}

export function cancelSale(saleId, body = {}) {
  return apiRequestWithAuth(`/sales/${saleId}/cancel/`, { method: 'POST', body });
}

export function createSaleDocument(saleId, body) {
  return apiRequestWithAuth(`/sales/${saleId}/documents/`, { method: 'POST', body });
}

export function generateDocumentFromSale(saleId, body) {
  return apiRequestWithAuth(`/sales/${saleId}/generate-document/`, { method: 'POST', body });
}

export function listInvoices(params) {
  return apiRequestWithAuth(withQuery('/invoices/', params));
}

/** Bon de livraison lié à une vente (exclu des listes génériques côté serveur). */
export async function findDeliveryNoteForSale(saleId) {
  const json = await listInvoices({ sale_id: saleId, document_type: 'delivery_note', page_size: 1 });
  const { results } = extractPagedResults(json);
  return results.length ? results[0] : null;
}

/**
 * Documents d'une vente : filtre serveur `sale_id` (relation réelle). Le
 * mobile listait 200 documents et les rapprochait localement ; le serveur
 * plafonne à 100, le filtre exact évite toute troncature.
 */
export async function listSaleDocuments(saleId) {
  const [json, deliveryNote] = await Promise.all([
    listInvoices({ sale_id: saleId, page_size: 100 }),
    findDeliveryNoteForSale(saleId).catch(() => null),
  ]);
  const docs = extractPagedResults(json).results.slice();
  if (deliveryNote && !docs.some((d) => d.document_type === 'delivery_note')) docs.push(deliveryNote);
  return docs;
}

// ── Clients ──────────────────────────────────────────────────────────────────
export function listCustomers(params) {
  return apiRequestWithAuth(withQuery('/customers/', params));
}

export function createCustomer(body) {
  return apiRequestWithAuth('/customers/', { method: 'POST', body });
}

export function listCustomerCategories() {
  return apiRequestWithAuth('/customers/categories/');
}

export function createCustomerCategory(name) {
  return apiRequestWithAuth('/customers/categories/', { method: 'POST', body: { name } });
}

// ── Aperçus de documents (rendu serveur uniquement) ──────────────────────────
async function fetchBinary(path, accept) {
  const url = `${getApiBaseUrl()}/api/v1${path}`;
  const run = async () => {
    const { access } = await loadTokens();
    return fetch(url, { headers: { Accept: accept, ...(access ? { Authorization: `Bearer ${access}` } : {}) } });
  };
  let res = await run();
  if (res.status === 401) {
    // Un appel JSON authentifié rafraîchit les jetons (client partagé), puis on réessaie.
    try {
      await apiRequestWithAuth('/me/');
    } catch {
      // l'échec est rapporté ci-dessous
    }
    res = await run();
  }
  if (!res.ok) {
    throw new Error(res.status === 404 ? 'Document introuvable.' : `Aperçu indisponible (HTTP ${res.status}).`);
  }
  return res.blob();
}

function writeLoading(win, title) {
  try {
    win.document.title = title;
    win.document.body.style.fontFamily = 'system-ui, sans-serif';
    win.document.body.innerHTML = '<p style="padding:24px;color:#64748b">Préparation du document…</p>';
  } catch {
    // fenêtre inaccessible : on remplacera son adresse
  }
}

/**
 * Ouvre l'aperçu serveur d'un document dans un nouvel onglet :
 * reçu → PNG thermique 80 mm (`/receipt/preview-image/`), sinon PDF A4
 * (`/pdf/download/`). L'onglet est ouvert **au clic** (sinon le bloqueur de
 * fenêtres l'interdit), puis rempli quand le fichier arrive.
 */
export async function openDocumentPreview(doc) {
  if (!doc?.id) throw new Error('Document introuvable.');
  const isReceipt = doc.document_type === 'receipt';
  const title = doc.number || (isReceipt ? 'Reçu' : 'Document');
  const win = window.open('', '_blank');
  if (win) writeLoading(win, title);
  try {
    if (isReceipt) {
      const blob = await fetchBinary(`/invoices/${doc.id}/receipt/preview-image/?paper_width=80`, 'image/png');
      const src = URL.createObjectURL(blob);
      if (!win) {
        window.open(src, '_blank');
        return;
      }
      win.document.title = title;
      win.document.body.style.cssText = 'margin:0;background:#f1f5f9;font-family:system-ui,sans-serif';
      win.document.body.innerHTML = `
        <style>@media print{.np{display:none}body{background:#fff}}</style>
        <div class="np" style="position:sticky;top:0;display:flex;gap:8px;justify-content:center;padding:12px;background:#0f172a">
          <button onclick="window.print()" style="padding:8px 16px;border:0;border-radius:8px;background:#10b981;color:#fff;font-weight:600;cursor:pointer">🖨️ Imprimer</button>
        </div>
        <div style="display:flex;justify-content:center;padding:16px"><img src="${src}" alt="Reçu" style="max-width:100%;background:#fff;box-shadow:0 1px 4px rgba(0,0,0,.15)"></div>`;
      return;
    }
    const blob = await fetchBinary(`/invoices/${doc.id}/pdf/download/`, 'application/pdf');
    const src = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }));
    if (win) win.location.href = src;
    else window.open(src, '_blank');
  } catch (e) {
    if (win) win.close();
    throw e;
  }
}

// ── Assistant vocal de vente (koumi-pay/src/api/voiceSale.js, 2 déc. 2026) ──
//
// Le site n'appelle jamais le fournisseur d'IA : il appelle le serveur KOUMI,
// qui porte la clé. Le serveur répond à plat (sans `{success, data}`) et ne
// renvoie **aucun montant** : recherche produit et calculs sont faits ici
// (`voiceSale.js`). « Une IA peut se tromper dans une multiplication ; le
// code, jamais. »

/** Codes d'erreur du serveur — ils n'appellent pas le même geste du vendeur. */
export const AI_ERROR_CODES = {
  NO_ARTICLES: 'ai_no_articles',
  QUOTA_EXCEEDED: 'ai_quota_exceeded',
  DISABLED: 'ai_disabled',
  UNAVAILABLE: 'ai_unavailable',
};

/** Envoie la phrase transcrite, reçoit ce que l'IA a compris. */
export function understandSpokenSale(phrase) {
  return apiRequestWithAuth('/ia/vente-vocale/', { method: 'POST', body: { phrase } });
}

/** Disponibilité et quota du jour : pas de bouton qui échouerait à tous les coups. */
export async function getVoiceSaleStatus() {
  const json = await apiRequestWithAuth('/ia/vente-vocale/statut/');
  return json?.data ?? json;
}
