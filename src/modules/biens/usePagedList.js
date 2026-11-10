/**
 * Liste paginée côté serveur : première page affichée tout de suite, « Voir
 * plus » suit `next` (même mécanisme que Mes biens sur le mobile).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { pageOf } from './constants';

/**
 * @param {(page: number) => Promise<object>} fetchPage  appel API d'une page
 * @param {string} key  change → rechargement depuis la page 1
 */
export function usePagedList(fetchPage, key) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [nextPage, setNextPage] = useState(null);
  const [count, setCount] = useState(0);
  const [error, setError] = useState('');
  const fetchRef = useRef(fetchPage);
  fetchRef.current = fetchPage;
  const requestId = useRef(0);

  const reload = useCallback(async () => {
    const id = ++requestId.current;
    setLoading(true);
    setError('');
    try {
      const { results, next, count: total } = pageOf(await fetchRef.current(1));
      if (id !== requestId.current) return;
      setItems(results);
      setCount(total);
      setNextPage(next ? 2 : null);
    } catch (e) {
      if (id !== requestId.current) return;
      setItems([]);
      setNextPage(null);
      setError(e?.message || 'Chargement impossible.');
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    reload();
  }, [reload, key]);

  const loadMore = useCallback(async () => {
    if (!nextPage || loadingMore) return;
    setLoadingMore(true);
    const id = requestId.current;
    try {
      const { results, next } = pageOf(await fetchRef.current(nextPage));
      if (id !== requestId.current) return;
      setItems((prev) => [...prev, ...results]);
      setNextPage(next ? nextPage + 1 : null);
    } catch {
      setNextPage(null);
    } finally {
      setLoadingMore(false);
    }
  }, [nextPage, loadingMore]);

  return { items, setItems, loading, loadingMore, hasMore: Boolean(nextPage), count, error, reload, loadMore };
}
