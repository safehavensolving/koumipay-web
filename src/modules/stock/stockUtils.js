/**
 * Contexte et petites fonctions du module Stock (séparés des composants
 * pour le rafraîchissement à chaud de Vite).
 */
import { createContext, useContext } from 'react';

export const StockContext = createContext({ showToast: () => {}, inventory: null, setInventory: () => {} });

export function useStock() {
  return useContext(StockContext);
}

export function stockStatus(item) {
  const qty = Number(item?.current_stock ?? 0);
  if (qty <= 0) return 'rupture';
  const threshold = Number(item?.low_stock_threshold ?? 0);
  if (threshold > 0 && qty <= threshold) return 'low';
  return 'ok';
}

export function fmtQty(value) {
  const n = Number(value ?? 0);
  return n % 1 === 0 ? String(n) : n.toFixed(2);
}

export function normalizeNumber(value) {
  return String(value ?? '').replace(',', '.').trim();
}

/** Nombre ≥ 0 (champ vide = 0, comme le mobile), ou `null` si la saisie n'est pas exploitable. */
export function parsePositiveOrZero(value) {
  const parsed = Number(normalizeNumber(value));
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

