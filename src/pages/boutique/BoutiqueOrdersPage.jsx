/**
 * Commandes en ligne de la boutique (Master 2 §2.2) — six statuts, compteurs
 * indépendants de l'onglet, recherche par numéro / client / montant.
 * Le bouton ▣ de la recherche ouvre la caméra (« Scanner une commande », QR
 * ou code-barres présenté par le client, comme le mobile) ; une douchette
 * tape le numéro dans la recherche et Entrée fait de même : une seule
 * commande correspond → sa fiche ; aucune sous l'onglet → « Toutes ».
 */
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BoutiqueLayout, CenterMessage, PageHeader, Spinner } from '../../components/boutique/BoutiqueLayout';
import { CodeScannerModal } from '../../components/scanner/CodeScannerModal';
import { StatusPill } from '../../components/boutique/orderStatus';
import { SHOP_ORDER_STATUSES, getShopOrderCounts, getShopOrders } from '../../api/boutiqueOnline';
import { formatGnf } from '../../utils/money';
import { filterOrders, formatDateTime } from '../../utils/format';

const STATUS_FILTERS = [{ key: '', label: 'Toutes' }, ...SHOP_ORDER_STATUSES];

/**
 * Numéro de commande contenu dans un code scanné, ou le code brut (copie de
 * `orderNumberFromScan`, OrderSearchBar mobile) : le QR du client peut porter
 * le numéro seul ou une URL qui le contient.
 */
function orderNumberFromScan(code) {
  const text = String(code ?? '').trim();
  const match = text.toUpperCase().match(/\b([A-Z]{2}-\d{8}-\d{4})\b/);
  return match ? match[1] : text;
}

const EMPTY_MESSAGES = {
  '': 'Aucune commande pour le moment.',
  received: 'Aucune nouvelle commande à prendre en charge.',
  preparing: 'Aucune commande en préparation.',
  ready: 'Aucune commande prête en attente du livreur.',
  delivering: 'Aucune commande en cours de livraison.',
  delivered: 'Aucune commande vendue pour l’instant.',
  cancelled: 'Aucune commande annulée.',
};

function OrderRow({ order, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full bg-white border border-border rounded-2xl p-4 text-left hover:shadow-md transition cursor-pointer"
    >
      <div className="flex items-center justify-between gap-3">
        <p className="text-[15px] font-semibold text-navy truncate">N° {order.order_number || '—'}</p>
        <StatusPill status={order.status} />
      </div>
      <p className="text-xs text-muted mt-1">
        {formatDateTime(order.created_at)} · {order.items_count} article{order.items_count > 1 ? 's' : ''}
        {order.customer_name ? ` · ${order.customer_name}` : ''}
      </p>
      <div className="flex items-center justify-between gap-3 mt-2">
        <p className="text-base font-bold text-navy">{formatGnf(order.subtotal)}</p>
        {order.is_validated ? (
          <span className="text-xs font-medium text-emerald">✓ Vente comptabilisée</span>
        ) : order.status === 'delivered' ? (
          <span className="text-xs font-medium text-amber-600">À valider</span>
        ) : null}
      </div>
    </button>
  );
}

function Orders({ shop }) {
  const navigate = useNavigate();
  const [statusFilter, setStatusFilter] = useState('');
  const [query, setQuery] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [orders, setOrders] = useState([]);
  const [counts, setCounts] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [listRes, countsRes] = await Promise.all([
        getShopOrders({ shopId: shop.id, status: statusFilter || undefined }),
        getShopOrderCounts({ shopId: shop.id }),
      ]);
      const listData = listRes?.data ?? listRes;
      setOrders(listData?.results ?? []);
      const c = countsRes ?? {};
      setCounts({ '': c.all || 0, ...(c.by_status || {}) });
    } catch (e) {
      setError(e?.message || 'Impossible de charger les commandes.');
      setOrders([]);
    } finally {
      setLoading(false);
    }
  }, [shop.id, statusFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const visible = filterOrders(orders, query);

  // Entrée sur un numéro qui désigne une seule commande → sa fiche (douchette).
  function onSearchKeyDown(e) {
    if (e.key !== 'Enter') return;
    if (visible.length === 1) navigate(`/boutique/commandes/${visible[0].id}`);
    else if (!visible.length && statusFilter) setStatusFilter('');
  }

  // Code présenté par le client (comme le mobile) : le scanner se referme, le
  // numéro devient la recherche ; une seule commande → sa fiche ; rien sous
  // l'onglet courant → « Toutes », la recherche reste posée.
  function handleScanned(code) {
    const text = orderNumberFromScan(code);
    setScannerOpen(false);
    setQuery(text);
    const matches = filterOrders(orders, text);
    if (matches.length === 1) {
      navigate(`/boutique/commandes/${matches[0].id}`);
      return;
    }
    if (!matches.length && statusFilter) {
      setStatusFilter('');
      setOrders([]);
    }
  }

  return (
    <>
      <PageHeader title="Commandes" subtitle={shop.name} backTo="/boutique" />

      <div className="flex gap-2 overflow-x-auto pb-2 mb-3" role="tablist">
        {STATUS_FILTERS.map((s) => {
          const active = statusFilter === s.key;
          const count = counts[s.key] || 0;
          return (
            <button
              key={s.key || 'all'}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setStatusFilter(s.key)}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-full text-[13px] font-medium border whitespace-nowrap cursor-pointer ${
                active ? 'bg-navy border-navy text-white' : 'bg-white border-border text-navy hover:bg-light-gray'
              }`}
            >
              {s.label}
              {count > 0 ? (
                <span
                  className={`min-w-5 h-5 px-1.5 rounded-full text-[11px] font-bold flex items-center justify-center ${
                    active ? 'bg-white text-navy' : 'bg-neutral-bg text-navy'
                  }`}
                >
                  {count}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      <div className="flex items-center gap-2 bg-white border border-border rounded-xl px-3 py-2.5 mb-4 focus-within:border-emerald">
        <span className="text-muted">🔍</span>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onSearchKeyDown}
          placeholder="N° de commande, client, montant…"
          className="flex-1 outline-none text-sm bg-transparent"
        />
        {query ? (
          <button type="button" onClick={() => setQuery('')} className="text-muted cursor-pointer" aria-label="Effacer">
            ✕
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => setScannerOpen(true)}
          className="size-8 flex-shrink-0 rounded-lg bg-emerald text-white flex items-center justify-center cursor-pointer hover:opacity-90"
          aria-label="Scanner le code d'une commande"
          title="Scanner le code d'une commande"
        >
          ▣
        </button>
      </div>

      {loading ? (
        <Spinner />
      ) : error ? (
        <CenterMessage
          title="Connexion impossible"
          message={error}
          action={
            <button type="button" onClick={load} className="text-sm font-semibold text-emerald cursor-pointer">
              Réessayer
            </button>
          }
        />
      ) : !visible.length ? (
        query.trim() ? (
          <CenterMessage
            title="Aucune commande trouvée"
            message={`Rien ne correspond à « ${query.trim()} » : vérifiez le numéro de commande ou le nom du client.`}
          />
        ) : (
          <CenterMessage title="Rien à afficher" message={EMPTY_MESSAGES[statusFilter] || 'Aucune commande.'} />
        )
      ) : (
        <div className="flex flex-col gap-2">
          {visible.map((o) => (
            <OrderRow key={o.id} order={o} onClick={() => navigate(`/boutique/commandes/${o.id}`)} />
          ))}
        </div>
      )}

      <CodeScannerModal
        visible={scannerOpen}
        title="Scanner une commande"
        subtitle="QR ou code-barres présenté par le client"
        onScanned={handleScanned}
        onClose={() => setScannerOpen(false)}
      />
    </>
  );
}

export function BoutiqueOrdersPage() {
  return <BoutiqueLayout>{(shop) => <Orders shop={shop} />}</BoutiqueLayout>;
}
