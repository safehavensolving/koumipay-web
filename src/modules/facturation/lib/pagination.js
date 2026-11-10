/**
 * Pagination des listes — portage de koumi-pay/src/utils/pagination.js.
 *
 * Le serveur plafonne `page_size` à 100 : on suit les pages. La première
 * s'affiche tout de suite, les suivantes complètent en arrière-plan.
 *
 * Différence volontaire avec le mobile : la liste des documents répond
 * `{ data: [...], meta: { total } }` (pas de `next`). `extractPagedResults`
 * prend alors la longueur de la page pour total, et le mobile s'arrête à la
 * première page. Ici `meta.total` est lu en priorité quand `data` est un tableau.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { extractPagedResults } from '../../../api/client';

export const API_PAGE_SIZE = 100;
export const LIST_WINDOW_STEP = 20;
export const MAX_PAGES = 30;

export function extractPage(json) {
  if (Array.isArray(json?.data)) {
    const rows = json.data;
    const total = Number(json?.meta?.total ?? rows.length);
    return { results: rows, count: total, next: null, total };
  }
  const paged = extractPagedResults(json);
  return { ...paged, total: paged.count ?? paged.results.length };
}

function hasMorePages(page, loaded, knownTotal) {
  if (page.results.length === 0) return false;
  if (page.next) return true;
  const total = knownTotal || page.total;
  return Boolean(total) && loaded < total;
}

export async function fetchFirstPage(fetchPage) {
  return extractPage(await fetchPage(1));
}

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

export async function fetchAllPages(fetchPage, options = {}) {
  const first = await fetchFirstPage(fetchPage);
  return fetchRemainingPages(fetchPage, first, options.onProgress, options);
}

/** Pages suivantes d'une première page (ou la première seule si rien d'autre). */
export function hasMoreThanFirstPage(first) {
  return hasMorePages(first, first.results.length);
}

/** Fenêtre de rendu : 20 lignes, +20 à « Voir plus » ; repart à 20 quand un resetKey change. */
export function useListWindow(items, resetKeys = []) {
  const [visibleCount, setVisibleCount] = useState(LIST_WINDOW_STEP);
  const resetKey = JSON.stringify(resetKeys);
  useEffect(() => {
    setVisibleCount(LIST_WINDOW_STEP);
  }, [resetKey]);
  const total = items.length;
  const visibleItems = useMemo(() => items.slice(0, visibleCount), [items, visibleCount]);
  const showMore = useCallback(() => setVisibleCount((c) => c + LIST_WINDOW_STEP), []);
  return {
    visibleItems,
    hasMore: visibleCount < total,
    remaining: Math.max(0, total - visibleCount),
    total,
    showMore,
  };
}
