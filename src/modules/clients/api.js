/**
 * Module Clients — appels repris de KOUMI PAI mobile (`api/partnerDomain.js`,
 * `api/smsCredits.js`, `api/payments.js`) : mêmes chemins, mêmes paramètres.
 */
import { apiRequest, apiRequestWithAuth } from '../../api/client';

function withQuery(path, params) {
  const q = new URLSearchParams();
  if (params) {
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') q.append(k, String(v));
    });
  }
  const s = q.toString();
  return s ? `${path}?${s}` : path;
}

/** Le serveur plafonne `page_size` à 100 : demander plus tronque sans le dire. */
export const API_PAGE_SIZE = 100;

// ── Clients ─────────────────────────────────────────────────────────────────
export function listCustomers(params) {
  return apiRequestWithAuth(withQuery('/customers/', params));
}
/** Chiffres de toute la boutique : { total, due_count, settled_count, total_due }. */
export function getCustomerStats(params) {
  return apiRequestWithAuth(withQuery('/customers/stats/', params));
}
export function createCustomer(body) {
  return apiRequestWithAuth('/customers/', { method: 'POST', body });
}
export function getCustomer(id) {
  return apiRequestWithAuth(`/customers/${id}/`);
}
export function updateCustomer(id, body) {
  return apiRequestWithAuth(`/customers/${id}/`, { method: 'PATCH', body });
}
export function getCustomerTransactions(id) {
  return apiRequestWithAuth(`/customers/${id}/transactions/`);
}
export function deleteCustomer(id) {
  return apiRequestWithAuth(`/customers/${id}/`, { method: 'DELETE' });
}
export function sendCustomerSms(id, message) {
  return apiRequestWithAuth(`/customers/${id}/sms/`, { method: 'POST', body: { message } });
}
export function sendBulkCustomerSms(customerIds, message) {
  return apiRequestWithAuth('/customers/bulk-sms/', {
    method: 'POST',
    body: { customer_ids: customerIds, message },
  });
}
export function listCustomerCategories() {
  return apiRequestWithAuth('/customers/categories/');
}
export function createCustomerCategory(name) {
  return apiRequestWithAuth('/customers/categories/', { method: 'POST', body: { name } });
}

// ── Import Excel ────────────────────────────────────────────────────────────
/** Analyse sans rien écrire : { counts, chunk_size, valid, duplicates, errors }. */
export function previewCustomerImport(file) {
  const form = new FormData();
  form.append('file', file, file.name);
  return apiRequestWithAuth('/customers/import/preview/', { method: 'POST', body: form });
}
/** Écrit UN lot de clients (appelé en boucle pour une progression réelle). */
export function commitCustomerImportChunk(rows, duplicateStrategy = 'skip') {
  return apiRequestWithAuth('/customers/import/commit/', {
    method: 'POST',
    body: { rows, duplicate_strategy: duplicateStrategy },
  });
}

// ── Bénéficiaires ───────────────────────────────────────────────────────────
export function listBeneficiaries(params) {
  return apiRequestWithAuth(withQuery('/beneficiaries/', params));
}
export function createBeneficiary(body) {
  return apiRequestWithAuth('/beneficiaries/', { method: 'POST', body });
}
export function getBeneficiary(id) {
  return apiRequestWithAuth(`/beneficiaries/${id}/`);
}
export function updateBeneficiary(id, body) {
  return apiRequestWithAuth(`/beneficiaries/${id}/`, { method: 'PATCH', body });
}
export function deleteBeneficiary(id) {
  return apiRequestWithAuth(`/beneficiaries/${id}/`, { method: 'DELETE' });
}
export function deactivateBeneficiary(id) {
  return apiRequestWithAuth(`/beneficiaries/${id}/deactivate/`, { method: 'POST', body: {} });
}
export function reactivateBeneficiary(id) {
  return apiRequestWithAuth(`/beneficiaries/${id}/reactivate/`, { method: 'POST', body: {} });
}
export function getBeneficiaryTransactions(id) {
  return apiRequestWithAuth(`/beneficiaries/${id}/transactions/`);
}
export function listBeneficiaryCategories(params) {
  return apiRequestWithAuth(withQuery('/beneficiaries/categories/', params));
}
export function createBeneficiaryCategory(body) {
  return apiRequestWithAuth('/beneficiaries/categories/', { method: 'POST', body });
}
export function updateBeneficiaryCategory(id, body) {
  return apiRequestWithAuth(`/beneficiaries/categories/${id}/`, { method: 'PATCH', body });
}
export function archiveBeneficiaryCategory(id) {
  return apiRequestWithAuth(`/beneficiaries/categories/${id}/`, { method: 'POST', body: { action: 'archive' } });
}
export function restoreBeneficiaryCategory(id) {
  return apiRequestWithAuth(`/beneficiaries/categories/${id}/`, { method: 'POST', body: { action: 'restore' } });
}

// ── Solde SMS (Master 1 §3.1) ───────────────────────────────────────────────
export function getSmsAccount() {
  return apiRequestWithAuth('/sms/account/');
}
/** Avec `chapchap`, la réponse porte `online_payment` (page à ouvrir). */
export function purchaseSmsPack({ pack, paymentMethod, phone = '', returnUrl = '' }) {
  return apiRequestWithAuth('/sms/purchases/', {
    method: 'POST',
    body: { pack, payment_method: paymentMethod, phone, return_url: returnUrl },
  });
}
export function confirmSmsPurchase(purchaseId) {
  return apiRequestWithAuth(`/sms/purchases/${purchaseId}/confirm/`, { method: 'POST' });
}
export function listSmsMessages(params) {
  return apiRequestWithAuth(withQuery('/sms/messages/', params));
}

export const SMS_PAYMENT_METHODS = [
  { key: 'chapchap', label: 'Monnaie électronique', icon: '📲' },
  { key: 'koumi_wallet', label: 'Wallet KOUMI', icon: '👛' },
];

/** Code d'erreur renvoyé quand le solde est à 0 (HTTP 402). */
export const SMS_CREDITS_INSUFFICIENT = 'sms_credits_insufficient';

export function isSmsCreditsError(error) {
  return Boolean(error && (error.status === 402 || error.firstCode === SMS_CREDITS_INSUFFICIENT));
}

// ── Paiement en ligne ChapChap ──────────────────────────────────────────────
/** Statut d'un paiement ; `refresh` fait interroger ChapChap par le serveur. */
export function getOnlinePayment(reference, { refresh = true } = {}) {
  const suffix = refresh ? '?refresh=1' : '';
  return apiRequest(`/payments/online/${encodeURIComponent(reference)}/${suffix}`);
}
