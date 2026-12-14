import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppShell } from '../components/layout/AppShell';
import { AppCard } from '../components/ui';
import { KPIGrid } from '../components/seller/dashboard/KPIGrid';
import { QuickActions } from '../components/seller/dashboard/QuickActions';
import { SalesChart } from '../components/seller/dashboard/SalesChart';
import { InventoryAlerts } from '../components/seller/dashboard/InventoryAlerts';
import { RecentSalesList } from '../components/seller/dashboard/RecentSalesList';
import { RecentExpensesList } from '../components/seller/dashboard/RecentExpensesList';
import { NotificationBell } from '../components/seller/dashboard/NotificationBell';
import { useSellerDashboardData } from '../hooks/useSellerDashboardData';
import { addPushReceivedListener } from '../utils/pushNotifications';
import { useAuth } from '../contexts/AuthContext';
import { useShop } from '../contexts/ShopContext';
import { normalizeSector } from '../utils/sector';
import { AppModal } from '../components/ui';
import { formatGnf } from '../utils/money';
import { PinModal } from '../components/security/PinModal';
import { hasSecurityPin } from '../utils/securityPin';

export function HomePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { activeShopId, activeShop } = useShop();
  // Même tableau de bord que le mobile : celui de l'entreprise active.
  const { loading, error, kpis, analytics, recentSales, recentExpenses, stockAlerts, notifications, load: reloadDashboard } =
    useSellerDashboardData(activeShopId);
  // Push reçu onglet ouvert : la cloche se met à jour (koumi-pay addPushReceivedListener).
  useEffect(() => addPushReceivedListener(() => reloadDashboard(true)), [reloadDashboard]);
  const [scanChoice, setScanChoice] = useState(false);
  const [amountsVisible, setAmountsVisible] = useState(false);
  const [pinModalVisible, setPinModalVisible] = useState(false);

  function onToggleAmounts() {
    if (amountsVisible) {
      // Cacher les montants → pas besoin de PIN
      setAmountsVisible(false);
      return;
    }
    // Révéler les montants → vérifier si un PIN est configuré
    if (hasSecurityPin()) {
      setPinModalVisible(true);
    } else {
      setAmountsVisible(true);
    }
  }

  if (loading) {
    return (
      <AppShell>
        <p className="text-muted">Chargement du tableau de bord…</p>
      </AppShell>
    );
  }

  if (error) {
    return (
      <AppShell>
        <AppCard className="p-6 text-danger">{error}</AppCard>
      </AppShell>
    );
  }

  const kpiItems = [
    { key: 'balance', label: 'Solde', value: kpis?.cash_balance, hideable: true, onPress: () => navigate('/finance') },
    {
      key: 'profit',
      label: 'Bénéfice',
      value: kpis?.total_profit,
      hideable: true,
      tone: 'success',
      onPress: () => navigate('/finance'),
    },
    {
      key: 'revenue',
      label: "Chiffre d'affaires",
      value: kpis?.total_sales,
      hideable: true,
      onPress: () => navigate('/historique'),
    },
    {
      key: 'expenses',
      label: 'Dépenses',
      value: kpis?.total_expenses,
      hideable: true,
      onPress: () => navigate('/expenses'),
    },
    { key: 'sales_count', label: 'Ventes', value: kpis?.sales_count, formatter: (v) => String(v ?? 0) },
    {
      key: 'low_stock',
      label: 'Alertes stock',
      value: kpis?.low_stock_products,
      formatter: (v) => String(v ?? 0),
      tone: 'warning',
      onPress: () => navigate('/stock'),
    },
  ];

  // Les 9 actions rapides du mobile (HomeScreen) — identiques pour tous les
  // secteurs, sauf la tuile de création qui ouvre le formulaire du secteur.
  const sector = normalizeSector(activeShop?.sector);
  const catalog =
    sector === 'restaurant'
      ? { label: 'Ajouter un plat', to: '/restaurant/plats/nouveau' }
      : sector === 'immobilier'
        ? { label: 'Ajouter un bien', to: '/biens/annonces/nouvelle' }
        : { label: 'Ajouter produit', to: '/boutique/produits/nouveau' };
  const quickActions = [
    {
      key: 'sale',
      label: sector === 'transport' ? 'Vendre un billet' : 'Nouvelle vente',
      icon: '🧾',
      highlight: true,
      onPress: () => navigate('/venterapide'),
    },
    { key: 'product', label: catalog.label, icon: '➕', onPress: () => navigate(catalog.to) },
    { key: 'expense', label: 'Ajouter dépense', icon: '💸', onPress: () => navigate('/expenses/nouvelle') },
    { key: 'stock', label: 'Voir stock', icon: '📦', onPress: () => navigate('/stock') },
    { key: 'invoice', label: 'Facture', icon: '📄', onPress: () => navigate('/facturation') },
    { key: 'history', label: 'Historique des ventes', icon: '🕘', onPress: () => navigate('/historique') },
    { key: 'customers', label: 'Clients', icon: '👥', onPress: () => navigate('/customers') },
    { key: 'scan', label: 'Scanner produit', icon: '🔫', onPress: () => setScanChoice(true) },
    { key: 'delivery', label: 'Livraison', icon: '🛵', onPress: () => navigate('/livraisons') },
  ];


  return (
    <AppShell>
      {/* Master 1 §2.1 : le scanner sert à vendre OU à corriger le stock en série. */}
      <AppModal visible={scanChoice} onClose={() => setScanChoice(false)} title="Scanner un produit">
        <p className="text-sm text-muted mb-3">Que voulez-vous faire ?</p>
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={() => navigate('/venterapide?openScanner=1')}
            className="text-left border border-border rounded-xl px-4 py-3 hover:bg-light-gray cursor-pointer"
          >
            <span className="block text-sm font-semibold text-navy">Faire une vente</span>
            <span className="block text-xs text-muted">Scanner pour vendre rapidement</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/stock/inventaire')}
            className="text-left border border-border rounded-xl px-4 py-3 hover:bg-light-gray cursor-pointer"
          >
            <span className="block text-sm font-semibold text-navy">Inventaire</span>
            <span className="block text-xs text-muted">Scanner pour corriger le stock</span>
          </button>
        </div>
      </AppModal>
      <PinModal
        visible={pinModalVisible}
        title="Afficher les montants"
        subtitle="Saisissez votre code PIN pour révéler les soldes et montants sensibles."
        onSuccess={() => {
          setPinModalVisible(false);
          setAmountsVisible(true);
        }}
        onDismiss={() => setPinModalVisible(false)}
      />

      <div className="flex items-center justify-between mb-6">
        <div>
          <p className="text-sm text-muted">Bonjour,</p>
          <h1 className="text-xl font-bold text-navy">{user?.first_name || 'Vendeur'}</h1>
        </div>
        <button type="button" onClick={onToggleAmounts} className="text-sm text-emerald font-medium cursor-pointer">
          {amountsVisible ? 'Masquer les montants' : 'Afficher les montants'}
        </button>
      </div>

      <div className="rounded-3xl bg-navy text-white p-6 mb-6">
        <p className="text-sm text-white/70">Solde disponible</p>
        <p className="text-3xl font-bold mt-1">
          {amountsVisible ? formatGnf(kpis?.cash_balance) : '•••••• GNF'}
        </p>
        <div className="flex gap-6 mt-4">
          <div>
            <p className="text-xs text-white/60">Ventes du jour</p>
            <p className="text-sm font-semibold">
              {amountsVisible ? formatGnf(analytics?.day_summary?.sales) : '•••• GNF'}
            </p>
          </div>
          <div>
            <p className="text-xs text-white/60">Profit du jour</p>
            <p className="text-sm font-semibold">
              {amountsVisible ? formatGnf(analytics?.day_summary?.profit) : '•••• GNF'}
            </p>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-6">
        <QuickActions items={quickActions} />
        <KPIGrid items={kpiItems} amountsVisible={amountsVisible} />
        <SalesChart analytics={analytics} amountsVisible={amountsVisible} />
        <div className="grid sm:grid-cols-2 gap-6">
          {/* Comme le mobile : une alerte ouvre l'ajustement du produit, une vente son détail, une dépense la sienne. */}
          <InventoryAlerts alerts={stockAlerts} onPressItem={(alert) => navigate(`/stock/produits/${alert.id}/ajuster`)} />
          <NotificationBell notifications={notifications} />
        </div>
        <div className="grid sm:grid-cols-2 gap-6">
          <RecentSalesList sales={recentSales} amountsVisible={amountsVisible} onPressItem={(sale) => navigate(`/ventes/${sale.id}`)} />
          <RecentExpensesList
            expenses={recentExpenses}
            amountsVisible={amountsVisible}
            onPressItem={(expense) => navigate(`/expenses/${expense.id}`)}
          />
        </div>
      </div>
    </AppShell>
  );
}
