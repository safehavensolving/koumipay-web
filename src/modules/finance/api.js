/**
 * Appels API du module Finance / Dépenses — recopiés de
 * koumi-pay/src/api/partnerDomain.js (mêmes chemins, mêmes paramètres).
 */
import { apiRequestWithAuth, extractPagedResults } from '../../api/client';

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

/* ── Ventes (lecture seule, pour la Finance) ── */
export function listSales(params) {
  return apiRequestWithAuth(withQuery('/sales/', params));
}

/* ── Dépenses ── */
export function listExpenses(params) {
  return apiRequestWithAuth(withQuery('/expenses/', params));
}

export function getExpense(id) {
  return apiRequestWithAuth(`/expenses/${id}/`);
}

export function createExpense(body) {
  return apiRequestWithAuth('/expenses/', { method: 'POST', body });
}

export function payExpense(expenseId, body) {
  return apiRequestWithAuth(`/expenses/${expenseId}/pay/`, { method: 'POST', body });
}

export function deliverExpense(expenseId, body = {}) {
  return apiRequestWithAuth(`/expenses/${expenseId}/deliver/`, { method: 'POST', body });
}

export function cancelExpense(expenseId, body = {}) {
  return apiRequestWithAuth(`/expenses/${expenseId}/cancel/`, { method: 'POST', body });
}

/* ── Catégories de dépenses ── */
export function listExpenseCategories(params) {
  return apiRequestWithAuth(withQuery('/expenses/categories/', params));
}

export function createExpenseCategory(body) {
  return apiRequestWithAuth('/expenses/categories/', { method: 'POST', body });
}

export function updateExpenseCategory(id, body) {
  return apiRequestWithAuth(`/expenses/categories/${id}/`, { method: 'PATCH', body });
}

export function archiveExpenseCategory(id) {
  return apiRequestWithAuth(`/expenses/categories/${id}/`, { method: 'POST', body: { action: 'archive' } });
}

export function restoreExpenseCategory(id) {
  return apiRequestWithAuth(`/expenses/categories/${id}/`, { method: 'POST', body: { action: 'restore' } });
}

/* ── Bénéficiaires (fournisseurs) ── */
export function listBeneficiaries(params) {
  return apiRequestWithAuth(withQuery('/beneficiaries/', params));
}

export function createBeneficiary(body) {
  return apiRequestWithAuth('/beneficiaries/', { method: 'POST', body });
}

export function listBeneficiaryCategories(params) {
  return apiRequestWithAuth(withQuery('/beneficiaries/categories/', params));
}

export function createBeneficiaryCategory(body) {
  return apiRequestWithAuth('/beneficiaries/categories/', { method: 'POST', body });
}

/* ── Catalogue (produits stockables pour une dépense stock) ── */
export function listInventoryProducts(params) {
  return apiRequestWithAuth(withQuery('/inventory/products/', params));
}

/**
 * Tout le catalogue, en représentation allégée (`fields=picker`, jusqu'à
 * 2 000 lignes par page) — copie de `listAllInventoryProducts` du mobile.
 */
export async function listAllInventoryProducts(params = {}, { maxPages = 20 } = {}) {
  const all = [];
  for (let page = 1; page <= maxPages; page += 1) {
    const json = await listInventoryProducts({ ...params, fields: 'picker', page, page_size: 2000 });
    const { results, next } = extractPagedResults(json);
    all.push(...results);
    if (!next || results.length === 0) break;
  }
  return all;
}

/** Les listes de catégories répondent `{ data: [...] }` (sans pagination). */
export function asList(json) {
  const d = json?.data ?? json;
  if (Array.isArray(d)) return d;
  if (Array.isArray(d?.results)) return d.results;
  return [];
}
