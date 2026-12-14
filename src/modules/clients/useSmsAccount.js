/**
 * Solde SMS (Document Master 1 §3.1) — lecture, rafraîchissement et alerte
 * « solde bas » (< 10 SMS) par une notification de l'appareil, émise une seule
 * fois par passage sous le seuil (koumi-pay src/hooks/useSmsAccount.js).
 */
import { useCallback, useEffect, useState } from 'react';
import { getSmsAccount } from './api';

const LOW_ALERT_KEY = 'koumi:sms:lowBalanceAlertedAt';
const RECHARGE_PATH = '/sms/recharge';

async function maybeShowLowBalanceAlert(account) {
  try {
    if (!account?.is_low) {
      window.localStorage.removeItem(LOW_ALERT_KEY);
      return;
    }
    if (window.localStorage.getItem(LOW_ALERT_KEY)) return;
    if (!('Notification' in window)) return; // l'alerte in-app du serveur suffit
    let permission = Notification.permission;
    if (permission === 'default') permission = await Notification.requestPermission().catch(() => 'default');
    if (permission !== 'granted') return;
    const title = 'Solde SMS bas';
    const options = {
      body: `Il vous reste ${account.balance} SMS. Rechargez vos SMS pour continuer à relancer vos clients.`,
      icon: '/logo.png',
      lang: 'fr',
      tag: 'koumi-sms-low',
      data: { url: RECHARGE_PATH },
    };
    const registration = await navigator.serviceWorker?.getRegistration?.().catch(() => null);
    if (registration?.showNotification) await registration.showNotification(title, options);
    else {
      const n = new Notification(title, options);
      n.onclick = () => {
        window.focus();
        window.location.assign(RECHARGE_PATH);
        n.close();
      };
    }
    window.localStorage.setItem(LOW_ALERT_KEY, String(Date.now()));
  } catch {
    // L'alerte locale est un confort : jamais bloquante.
  }
}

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
      maybeShowLowBalanceAlert(data);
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
