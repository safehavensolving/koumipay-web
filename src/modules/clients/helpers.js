/** Utilitaires du module Clients (sans composant React). */
import { useEffect, useMemo, useState } from 'react';
import { extractPagedResults } from '../../api/client';

/** Lignes ajoutées à chaque « Voir plus » (règle commune « Pagination des listes »). */
export const LIST_WINDOW_STEP = 20;
/** Garde-fou : 30 pages = 3 000 lignes. */
export const MAX_PAGES = 30;

export const BALANCE_FILTERS = [
  { key: 'all', label: 'Tous' },
  { key: 'zero', label: 'Solde = 0' },
  { key: 'positive', label: 'Solde > 0' },
];

export const PRESET_COLORS = [
  '#475569', '#16A34A', '#1D4ED8', '#7C3AED', '#0369A1',
  '#DC2626', '#EA580C', '#CA8A04', '#DB2777', '#0D9488',
];

/** Icônes enregistrées par le mobile (noms MaterialCommunityIcons) → emoji. */
export const PRESET_ICONS = [
  'tag-outline', 'account-outline', 'truck-outline', 'store-outline',
  'briefcase-outline', 'wrench', 'food', 'hammer',
  'package-variant-closed', 'cash-multiple',
];

const ICON_EMOJI = {
  'tag-outline': '🏷️',
  'account-outline': '👤',
  'truck-outline': '🚚',
  'store-outline': '🏪',
  'briefcase-outline': '💼',
  wrench: '🔧',
  food: '🍽️',
  hammer: '🔨',
  'package-variant-closed': '📦',
  'cash-multiple': '💵',
  'account-cash-outline': '💰',
};

export function iconEmoji(name, fallback = '🏷️') {
  return ICON_EMOJI[name] || fallback;
}

export const DEFAULT_CAT_COLOR = '#475569';

/** `#RRGGBB` + alpha hexadécimal (comme `color + '22'` sur le mobile). */
export function tint(color, alpha = '22') {
  const c = color || DEFAULT_CAT_COLOR;
  return /^#[0-9a-f]{6}$/i.test(c) ? `${c}${alpha}` : c;
}

export function unwrap(json) {
  return json?.data ?? json;
}

export function unwrapList(json) {
  const d = json?.data ?? json?.results ?? json;
  return Array.isArray(d) ? d : [];
}

export function categoryName(cat) {
  return typeof cat === 'string' ? cat : cat?.name;
}

export function initialOf(name) {
  return String(name || 'C').trim().charAt(0).toUpperCase() || 'C';
}

export function formatDay(iso) {
  return iso ? new Date(iso).toLocaleDateString('fr-FR') : '';
}

export function formatDateHour(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.toLocaleDateString('fr-FR')} ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
}

/** Normalise une réponse paginée (enveloppe `results` ou liste simple + `meta`). */
export function extractPage(json) {
  const paged = extractPagedResults(json);
  if (paged.results.length || paged.next) {
    return { ...paged, total: paged.count ?? paged.results.length };
  }
  const rows = Array.isArray(json?.data) ? json.data : paged.results;
  const total = Number(json?.meta?.total ?? paged.count ?? rows.length);
  return { results: rows, count: total, next: paged.next, total };
}

function hasMorePages(page, loaded, knownTotal) {
  if (page.results.length === 0) return false;
  if (page.next) return true;
  const total = knownTotal || page.total;
  return Boolean(total) && loaded < total;
}

/** Pages suivantes d'une liste déjà entamée (copie de `utils/pagination.js`). */
export async function fetchRemainingPages(fetchPage, firstPage, onProgress, { maxPages = MAX_PAGES } = {}) {
  const all = [...firstPage.results];
  const total = firstPage.total || all.length;
  let hasNext = hasMorePages(firstPage, all.length);
  for (let page = 2; hasNext && page <= maxPages; page += 1) {
    const current = extractPage(await fetchPage(page));
    all.push(...current.results);
    hasNext = hasMorePages(current, all.length, total);
    onProgress?.(all.length, total);
  }
  onProgress?.(all.length, all.length);
  return all;
}

/**
 * Fenêtre de rendu : 20 lignes, +20 à « Voir plus » ; repart à 20 quand une
 * clé (filtre, recherche…) change.
 */
export function useListWindow(items, resetKeys = []) {
  const [size, setSize] = useState(LIST_WINDOW_STEP);
  const resetSignature = JSON.stringify(resetKeys);
  useEffect(() => {
    setSize(LIST_WINDOW_STEP);
  }, [resetSignature]);
  const visibleItems = useMemo(() => items.slice(0, size), [items, size]);
  return {
    visibleItems,
    hasMore: items.length > size,
    remaining: Math.max(0, items.length - size),
    total: items.length,
    showMore: () => setSize((s) => s + LIST_WINDOW_STEP),
  };
}

/** Valeur stabilisée après `delay` ms (recherche serveur sans requête à chaque touche). */
export function useDebounced(value, delay = 350) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(t);
  }, [value, delay]);
  return debounced;
}
