/**
 * Pagination des listes — copie de koumi-pay/src/utils/pagination.js et de
 * components/ui/ListPaginationFooter.js. Le serveur plafonne `page_size` à
 * 100 : on suit les pages, jamais de `page_size` géant (totaux faux sinon).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { extractPagedResults } from '../../api/client';

export const API_PAGE_SIZE = 100;
export const LIST_WINDOW_STEP = 20;
export const MAX_PAGES = 30;

export function extractPage(json) {
  const paged = extractPagedResults(json);
  if (paged.results.length || paged.next) {
    return { ...paged, total: paged.count ?? paged.results.length };
  }
  const rows = Array.isArray(json?.data) ? json.data : paged.results;
  const total = Number(json?.meta?.total ?? paged.count ?? rows.length);
  return { results: rows, count: total, next: paged.next, total };
}

export async function fetchFirstPage(fetchPage) {
  return extractPage(await fetchPage(1));
}

function hasMorePages(page, loaded, knownTotal) {
  if (page.results.length === 0) return false;
  if (page.next) return true;
  const total = knownTotal || page.total;
  return Boolean(total) && loaded < total;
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
  options.onProgress?.(first.results.length, first.total || first.results.length);
  return fetchRemainingPages(fetchPage, first, options.onProgress, options);
}

/** Fenêtre de rendu : 20 lignes, +20 par « Voir plus » ; repart à 20 quand un filtre change. */
export function useListWindow(items, resetKeys = []) {
  const [visibleCount, setVisibleCount] = useState(LIST_WINDOW_STEP);
  const resetKey = JSON.stringify(resetKeys);
  useEffect(() => {
    setVisibleCount(LIST_WINDOW_STEP);
  }, [resetKey]);
  const total = items.length;
  const visibleItems = useMemo(() => items.slice(0, visibleCount), [items, visibleCount]);
  const showMore = useCallback(() => setVisibleCount((c) => c + LIST_WINDOW_STEP), []);
  return { visibleItems, hasMore: visibleCount < total, remaining: Math.max(0, total - visibleCount), total, showMore };
}
