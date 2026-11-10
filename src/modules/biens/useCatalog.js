/** Catalogue des types de biens (`GET /real-estate/types/`), mis en cache pour la session. */
import { useCallback, useEffect, useState } from 'react';
import { getPropertyTypes } from './api';
import { errorMessage } from './constants';

let cache = null;

export async function loadCatalog() {
  if (cache) return cache;
  const res = await getPropertyTypes();
  const rows = res?.data ?? res;
  cache = Array.isArray(rows) ? rows : [];
  return cache;
}

export function useCatalog() {
  const [catalog, setCatalog] = useState(cache || []);
  const [loading, setLoading] = useState(!cache);
  const [error, setError] = useState('');

  const reload = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setCatalog(await loadCatalog());
    } catch (e) {
      setError(errorMessage(e, 'Impossible de charger les types de biens.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!cache) reload();
  }, [reload]);

  return { catalog, loading, error, reload };
}
