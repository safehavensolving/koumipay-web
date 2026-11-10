/** Barème de livraison et taux des frais KOUMI — miroir de koumi-pay/src/utils/orderFees.js. */
import { useEffect, useState } from 'react';
import { getAppConfig } from '../api/meta';

// Repli hors connexion uniquement : le taux réel vient du back-office.
export const DEFAULT_COMMISSION_RATE = 5;

export const DELIVERY_VEHICLES = [
  { id: 'moto', label: 'Moto', tariff: 20000, hint: 'Colis légers, petits paquets', icon: '🏍️', isDefault: true },
  { id: 'tricycle', label: 'Tricycle', tariff: 50000, hint: 'Colis lourds ou volumineux', icon: '🛺', isDefault: false },
];

export function computeKoumiFee(price, rate) {
  const amount = Number(price) || 0;
  const percent = Number(rate) || 0;
  if (amount <= 0 || percent <= 0) return 0;
  return Math.min(Math.round((amount * percent) / 100), amount);
}

export function deliveryVehiclesWithTariffs(tariffs) {
  return DELIVERY_VEHICLES.map((item) => ({ ...item, tariff: Number(tariffs?.[item.id]) || item.tariff }));
}

let cachedFees = null;

export function useOrderFees() {
  const [fees, setFees] = useState(
    cachedFees || { deliveryTariffs: { moto: 20000, tricycle: 50000 }, koumiCommissionRate: DEFAULT_COMMISSION_RATE, loaded: false }
  );
  useEffect(() => {
    if (cachedFees) return undefined;
    let cancelled = false;
    getAppConfig()
      .then((json) => {
        const raw = json?.data?.order_fees || {};
        cachedFees = {
          deliveryTariffs: {
            moto: Number(raw.delivery_tariffs?.moto) || 20000,
            tricycle: Number(raw.delivery_tariffs?.tricycle) || 50000,
          },
          koumiCommissionRate: Number(raw.koumi_commission_rate) || DEFAULT_COMMISSION_RATE,
          loaded: true,
        };
        if (!cancelled) setFees(cachedFees);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);
  return fees;
}
