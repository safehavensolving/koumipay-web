/**
 * Solde SMS (Document Master 1 §3.1) — lecture et rafraîchissement.
 * L'alerte « solde bas » est la notification in-app créée par le serveur ;
 * la notification locale de l'appareil (mobile) n'a pas d'équivalent ici.
 */
import { useCallback, useEffect, useState } from 'react';
import { getSmsAccount } from './api';

export function useSmsAccount({ auto = true } = {}) {
  const [account, setAccount] = useState(null);
  const [loading, setLoading] = useState(Boolean(auto));
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await getSmsAccount();
      const data = res?.data ?? res;
      setAccount(data);
      return data;
    } catch (e) {
      setError(e?.message || 'Solde SMS indisponible.');
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (auto) refresh();
  }, [auto, refresh]);

  return { account, loading, error, refresh, setAccount };
}
