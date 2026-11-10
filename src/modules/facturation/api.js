/**
 * Appels API du module Facturation — recopiés de koumi-pay/src/api/partnerDomain.js
 * (mêmes chemins, mêmes paramètres). Les fonctions déjà portées (getShop,
 * patchShop) sont importées de src/api/partnerDomain.js.
 */
import { apiRequestWithAuth } from '../../api/client';

export { getShop, patchShop } from '../../api/partnerDomain';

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

// ── Ventes ────────────────────────────────────────────────────────────────────
export function listSales(params) {
  return apiRequestWithAuth(withQuery('/sales/', params));
}

// ── Documents (factures, reçus, proformas, bons de livraison) ─────────────────
export function listInvoices(params) {
  return apiRequestWithAuth(withQuery('/invoices/', params));
}
export function listStandaloneInvoices(params) {
  return apiRequestWithAuth(withQuery('/invoices/', { ...params, no_sale: 'true' }));
}
export function getInvoice(id) {
  return apiRequestWithAuth(`/invoices/${id}/`);
}
export function createQuickInvoice(body) {
  return apiRequestWithAuth('/invoices/quick/', { method: 'POST', body });
}
export function payInvoice(id, body) {
  return apiRequestWithAuth(`/invoices/${id}/payment/`, { method: 'POST', body });
}
export function cancelInvoice(id) {
  return apiRequestWithAuth(`/invoices/${id}/cancel/`, { method: 'POST', body: {} });
}
export function convertProformaToInvoice(id) {
  return apiRequestWithAuth(`/invoices/${id}/convert-to-invoice/`, { method: 'POST', body: {} });
}
export function createDeliveryNote(invoiceId) {
  return apiRequestWithAuth(`/invoices/${invoiceId}/delivery-note/`, { method: 'POST', body: {} });
}
export function shareInvoiceBySms(id, body = {}) {
  return apiRequestWithAuth(`/invoices/${id}/share-sms/`, { method: 'POST', body });
}
/** Métadonnées du PDF A4 (`document_updated_at`, `page_count`, `number`…). */
export function getInvoicePdfMeta(id) {
  return apiRequestWithAuth(`/invoices/${id}/pdf/meta/`);
}

// ── Clients ───────────────────────────────────────────────────────────────────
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

// ── Hôtel : chambres du catalogue et occupations ──────────────────────────────
export function listInventoryProducts(params) {
  return apiRequestWithAuth(withQuery('/inventory/products/', params));
}
export function getProductOccupations(productId, params) {
  return apiRequestWithAuth(withQuery(`/products/${productId}/occupations/`, params));
}

// ── Notifications SMS de la boutique ──────────────────────────────────────────
export function getShopSmsSettings(shopId) {
  return apiRequestWithAuth(`/shops/${shopId}/sms-settings/`);
}
export function patchShopSmsSettings(shopId, body) {
  return apiRequestWithAuth(`/shops/${shopId}/sms-settings/`, { method: 'PATCH', body });
}

// ── Chemins des rendus serveur (binaires, lus via fetchAuthBlob) ──────────────
export const binaryPaths = {
  invoicePdf: (id, rev) => withQuery(`/invoices/${id}/pdf/download/`, { rev }),
  receiptPng: (id, { paperWidth, rev } = {}) =>
    withQuery(`/invoices/${id}/receipt/preview-image/`, { paper_width: paperWidth, rev }),
  invoiceTemplatePng: ({ template, accent, accentSecondary, observation, rev }) => {
    // `observation` est envoyée dès qu'elle est définie, même vide : '' masque
    // le bloc, un paramètre absent laisse le serveur lire l'observation générale.
    const q = new URLSearchParams({
      template: template || 'elite',
      accent: accent || '',
      accent_secondary: accentSecondary || '',
    });
    if (observation !== undefined && observation !== null) q.append('observation', observation);
    if (rev) q.append('rev', rev);
    return `/invoices/template-preview-image/?${q.toString()}`;
  },
  invoiceTemplatePdf: ({ template, accent, accentSecondary, observation }) => {
    const q = new URLSearchParams({
      template: template || 'elite',
      accent: accent || '',
      accent_secondary: accentSecondary || '',
    });
    if (observation !== undefined && observation !== null) q.append('observation', observation);
    return `/invoices/template-preview/?${q.toString()}`;
  },
  receiptTemplatePng: ({ template, paperWidth, rev }) =>
    withQuery('/invoices/receipts/template-preview-image/', {
      template: template || 'receipt-sans-logo',
      paper_width: paperWidth || '58',
      rev,
    }),
};
