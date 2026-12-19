import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  getDashboardAnalytics,
  getDashboardKpis,
  listInventoryAlerts,
  listNotifications,
  listRecentExpenses,
  listRecentSales,
} from '../api/partnerDomain';
import { ApiError } from '../api/client';
import {
  describeFailures,
  emptyDashboardData,
  splitDashboardResults,
} from '../utils/dashboardResults';

// Les six sections de l'accueil, chacune autonome : voir
// `utils/dashboardResults.js` pour la règle qui les gouverne.
const DASHBOARD_SECTIONS = [
  {
    key: 'kpis',
    label: 'Chiffres du mois',
    empty: () => null,
    request: (params) => getDashboardKpis({ period: 'month', ...params }),
    read: (json) => json.data ?? null,
  },
  {
    key: 'analytics',
    label: 'Résumé analytique',
    empty: () => null,
    request: (params) => getDashboardAnalytics({ period: 'week', ...params }),
    read: (json) => json.data ?? null,
  },
  {
    key: 'recentSales',
    label: 'Ventes récentes',
    empty: () => [],
    request: (params) => listRecentSales({ limit: 5, ...params }),
    read: (json) => json.data || [],
  },
  {
    key: 'recentExpenses',
    label: 'Dépenses récentes',
    empty: () => [],
    request: (params) => listRecentExpenses({ limit: 5, ...params }),
    read: (json) => json.data || [],
  },
  {
    key: 'stockAlerts',
    label: 'Alertes stock',
    empty: () => [],
    request: (params) => listInventoryAlerts({ limit: 6, ...params }),
    read: (json) => json.data || [],
  },
  {
    key: 'notifications',
    label: 'Notifications',
    empty: () => ({ unread_count: 0, results: [] }),
    request: (params) => listNotifications({ limit: 6, ...params }),
    read: (json) => json.data || { unread_count: 0, results: [] },
  },
];

function failureMessage(reason) {
  return reason instanceof ApiError ? reason.message : 'Impossible de charger le tableau de bord.';
}

export function useSellerDashboardData(activeShopId) {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [data, setData] = useState(() => emptyDashboardData(DASHBOARD_SECTIONS));

  const baseParams = useMemo(
    () => ({
      ...(activeShopId ? { shop_id: activeShopId } : {}),
    }),
    [activeShopId]
  );

  const load = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);
      try {
        const settled = await Promise.allSettled(
          DASHBOARD_SECTIONS.map((section) => section.request(baseParams))
        );

        const { data: next, failures } = splitDashboardResults(DASHBOARD_SECTIONS, settled);
        setData(next);
        setError(
          describeFailures(failures, DASHBOARD_SECTIONS.length, failureMessage(failures[0]?.reason))
        );
      } catch (e) {
        // `Promise.allSettled` ne rejette pas : on n'arrive ici que si la
        // construction d'une requête a levé. L'écran ne doit pas pour autant
        // rester en chargement.
        setData(emptyDashboardData(DASHBOARD_SECTIONS));
        setError(failureMessage(e));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [baseParams]
  );

  useEffect(() => {
    load(false);
  }, [load]);

  return {
    loading,
    refreshing,
    error,
    ...data,
    load,
  };
}
