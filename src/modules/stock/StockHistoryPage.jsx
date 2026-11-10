/**
 * Historique d'un produit (portage de StockHistoryScreen) : mouvements de
 * stock (produit stockable) ou ventes (service), filtres de période et de
 * type, totaux calculés par le serveur, export Excel des mouvements.
 *
 * Le mobile demandait `page_size: 200` en une fois ; ici on lit par pages de
 * 50 et on suit `next` (« Voir plus ») : les totaux restent ceux du serveur,
 * calculés sur toute la période.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppButton, AppModal } from '../../components/ui';
import { Chip, PageHeader, Spinner } from '../../components/layout/ModulePage';
import { INPUT } from '../../components/boutique/productForm/FormParts';
import { ApiError } from '../../api/client';
import { getProduct } from '../../api/partnerDomain';
import { formatGnf } from '../../utils/money';
import { toApiDate } from '../../utils/format';
import { getInventoryProductHistory, getProductSalesHistory } from './api';
import { ExportModal } from './ExportModal';
import { ErrorBox, ListFooter } from './shared';
import { fmtQty } from './stockUtils';

const PAGE_SIZE = 50;

const MOVEMENT_META = {
  initial: { label: 'Stock initial', icon: '📦', bg: 'bg-info-bg' },
  purchase: { label: 'Achat', icon: '🛒', bg: 'bg-success-bg' },
  sale: { label: 'Vente', icon: '🧾', bg: 'bg-warning-bg' },
  adjustment: { label: 'Ajustement', icon: '📋', bg: 'bg-info-bg' },
  cancellation: { label: 'Annulation', icon: '🚫', bg: 'bg-neutral-bg' },
};

const DATE_FILTERS = [
  { key: 'all', label: 'Tout' },
  { key: 'today', label: 'Auj.' },
  { key: 'yesterday', label: 'Hier' },
  { key: '7days', label: '7 jours' },
  { key: 'month', label: 'Ce mois' },
  { key: 'custom', label: '📅 Date' },
];

const TYPE_FILTERS = [
  { key: '', label: 'Tous' },
  { key: 'sale', label: 'Ventes' },
  { key: 'purchase', label: 'Achats' },
  { key: 'adjustment', label: 'Inventaire' },
];

function fmtDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function docLabel(item) {
  if (item.document_number) return `#${item.document_number}${item.customer_name ? ` · ${item.customer_name}` : ''}`;
  return item.customer_name || null;
}

function MovementCard({ item }) {
  const [expanded, setExpanded] = useState(false);
  const meta = MOVEMENT_META[item.movement_type] ?? MOVEMENT_META.adjustment;
  const qty = Number(item.quantity ?? 0);
  const cost = Number(item.unit_cost ?? 0);
  const price = Number(item.unit_price ?? 0);
  const label = docLabel(item);
  // Pour un ajustement, la raison est celle saisie par le vendeur (jamais l'UUID brut d'une vente).
  const hasReason = item.movement_type === 'adjustment' && item.reason?.trim();
  const Tag = hasReason ? 'button' : 'div';
  return (
    <Tag
      type={hasReason ? 'button' : undefined}
      onClick={hasReason ? () => setExpanded((v) => !v) : undefined}
      className={`w-full text-left bg-white border border-border rounded-2xl p-3.5 ${hasReason ? 'cursor-pointer hover:shadow-sm' : ''}`}
    >
      <div className="flex items-center gap-3">
        <span className={`size-10 rounded-xl flex items-center justify-center text-lg flex-shrink-0 ${meta.bg}`}>{meta.icon}</span>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-navy">{meta.label}</p>
          {label ? <p className="text-xs text-muted truncate">{label}</p> : null}
          <p className="text-xs text-muted">{fmtDate(item.created_at)}</p>
        </div>
        <div className="text-right flex-shrink-0">
          <p className={`text-base font-bold ${qty > 0 ? 'text-emerald' : qty < 0 ? 'text-danger' : 'text-navy'}`}>
            {qty > 0 ? '+' : ''}
            {fmtQty(qty)}
          </p>
          {cost > 0 || price > 0 ? <p className="text-xs text-muted">{formatGnf(price > 0 ? price : cost)}/u</p> : null}
          {hasReason ? <p className="text-xs text-muted">{expanded ? '▲' : '▼'}</p> : null}
        </div>
      </div>
      {expanded && hasReason ? (
        <p className="mt-2 text-xs rounded-xl px-3 py-2 bg-info-bg/50 text-info-text">ℹ️ {item.reason}</p>
      ) : null}
    </Tag>
  );
}

function ServiceSaleCard({ item }) {
  const qty = Number(item.quantity ?? 0);
  const total = Number(item.total_price ?? 0);
  const price = Number(item.unit_price ?? 0);
  const label = docLabel(item);
  return (
    <div className="bg-white border border-border rounded-2xl p-3.5 flex items-center gap-3">
      <span className="size-10 rounded-xl flex items-center justify-center text-lg flex-shrink-0 bg-warning-bg">🧾</span>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-navy">Vente</p>
        {label ? <p className="text-xs text-muted truncate">{label}</p> : null}
        <p className="text-xs text-muted">{fmtDate(item.created_at)}</p>
      </div>
      <div className="text-right flex-shrink-0">
        <p className="text-base font-bold text-danger">×{fmtQty(qty)}</p>
        {price > 0 ? <p className="text-xs text-muted">{formatGnf(price)}/u</p> : null}
        {total > 0 ? <p className="text-xs font-semibold text-navy">{formatGnf(total)}</p> : null}
      </div>
    </div>
  );
}

function TotalsBanner({ totals, isStockable, periodLabel }) {
  if (!totals) return null;
  const items = [
    ['Période', periodLabel, 'text-navy'],
    ['Mouvements', totals.count ?? 0, 'text-navy'],
    [isStockable ? 'Qtité sortie' : 'Qtité vendue', isStockable ? fmtQty(totals.qty_out) : `+${fmtQty(totals.qty_out)}`, 'text-danger'],
    ['Valeur', formatGnf(totals.value_out), 'text-emerald'],
  ];
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-border border border-border rounded-2xl overflow-hidden mb-4">
      {items.map(([label, value, tone]) => (
        <div key={label} className="bg-white px-3 py-3 text-center">
          <p className="text-xs text-muted">{label}</p>
          <p className={`text-sm font-bold mt-0.5 break-words ${tone}`}>{value}</p>
        </div>
      ))}
    </div>
  );
}

function DateRangeModal({ visible, onClose, onConfirm }) {
  const today = toApiDate(new Date());
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const valid = Boolean(from) && (!to || to >= from);
  return (
    <AppModal visible={visible} onClose={onClose} title="Choisir une période">
      <div className="grid grid-cols-2 gap-3">
        <label className="text-xs font-semibold text-navy">
          Début
          <input type="date" max={today} value={from} onChange={(e) => setFrom(e.target.value)} className={`${INPUT} mt-1`} />
        </label>
        <label className="text-xs font-semibold text-navy">
          Fin
          <input type="date" max={today} min={from || undefined} value={to} onChange={(e) => setTo(e.target.value)} className={`${INPUT} mt-1`} />
        </label>
      </div>
      <p className="text-xs text-muted mt-2">Sans date de fin, seul le jour de début est retenu.</p>
      <div className="flex gap-2 mt-5">
        <AppButton
          label="Réinitialiser"
          variant="ghost"
          className="flex-1"
          onPress={() => {
            setFrom('');
            setTo('');
          }}
        />
        <AppButton
          label="Appliquer"
          className="flex-1"
          disabled={!valid}
          onPress={() => {
            onConfirm({ from, to: to || from });
            onClose();
          }}
        />
      </div>
    </AppModal>
  );
}

export function StockHistoryPage({ productId }) {
  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [rows, setRows] = useState([]);
  const [totals, setTotals] = useState(null);
  const [nextPage, setNextPage] = useState(null);
  const [dateFilter, setDateFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('');
  const [customRange, setCustomRange] = useState(null);
  const [showCalendar, setShowCalendar] = useState(false);
  const [exportVisible, setExportVisible] = useState(false);
  const seqRef = useRef(0);

  useEffect(() => {
    getProduct(productId)
      .then((json) => setProduct(json?.data ?? json))
      .catch(() => setProduct({ id: productId, name: 'Produit', is_stockable: true }));
  }, [productId]);

  const isStockable = product ? product.is_stockable !== false : null;

  const buildParams = useCallback(() => {
    const params = { page_size: PAGE_SIZE };
    if (dateFilter === 'custom' && customRange) {
      params.date_from = customRange.from;
      params.date_to = customRange.to;
    } else if (dateFilter !== 'all') {
      params.preset = dateFilter;
    }
    if (isStockable && typeFilter) params.movement_type = typeFilter;
    return params;
  }, [dateFilter, customRange, typeFilter, isStockable]);

  const fetchPage = useCallback(
    (page) => {
      const params = { ...buildParams(), page };
      return isStockable ? getInventoryProductHistory(productId, params) : getProductSalesHistory(productId, params);
    },
    [buildParams, isStockable, productId]
  );

  const load = useCallback(async () => {
    if (isStockable === null) return;
    const seq = ++seqRef.current;
    setLoading(true);
    setError('');
    try {
      const payload = (await fetchPage(1))?.data ?? {};
      if (seq !== seqRef.current) return;
      setRows(Array.isArray(payload.results) ? payload.results : []);
      setTotals(payload.totals ?? null);
      setNextPage(payload.next ?? null);
    } catch (e) {
      if (seq !== seqRef.current) return;
      setError(e instanceof ApiError ? e.message : "Impossible de charger l'historique.");
      setRows([]);
      setTotals(null);
      setNextPage(null);
    } finally {
      if (seq === seqRef.current) setLoading(false);
    }
  }, [fetchPage, isStockable]);

  useEffect(() => {
    load();
  }, [load]);

  async function loadMore() {
    if (!nextPage || loadingMore) return;
    const seq = seqRef.current;
    setLoadingMore(true);
    try {
      const payload = (await fetchPage(nextPage))?.data ?? {};
      if (seq !== seqRef.current) return;
      const results = Array.isArray(payload.results) ? payload.results : [];
      setRows((prev) => {
        const seen = new Set(prev.map((r) => String(r.id)));
        return [...prev, ...results.filter((r) => !seen.has(String(r.id)))];
      });
      setNextPage(payload.next ?? null);
    } catch {
      // nouvel essai au prochain clic
    } finally {
      setLoadingMore(false);
    }
  }

  function handleDateFilter(key) {
    if (key === 'custom') {
      setShowCalendar(true);
      return;
    }
    setDateFilter(key);
    setCustomRange(null);
  }

  let periodLabel = DATE_FILTERS.find((f) => f.key === dateFilter)?.label ?? 'Tout';
  if (dateFilter === 'custom' && customRange) {
    periodLabel = customRange.from === customRange.to ? customRange.from : `${customRange.from} → ${customRange.to}`;
  }
  const total = Number(totals?.count ?? rows.length);

  return (
    <>
      <PageHeader
        title="Historique"
        subtitle={product?.name || 'Produit'}
        backTo={`/stock/produits/${productId}`}
        actions={
          isStockable ? (
            <AppButton label="Exporter" variant="secondary" icon={<span>📊</span>} onPress={() => setExportVisible(true)} />
          ) : null
        }
      />

      <div className="flex gap-2 overflow-x-auto pb-1 mb-2">
        {DATE_FILTERS.map((f) => (
          <Chip key={f.key} active={dateFilter === f.key} onClick={() => handleDateFilter(f.key)}>
            {f.key === 'custom' && dateFilter === 'custom' && customRange
              ? customRange.from === customRange.to
                ? customRange.from
                : `${customRange.from.slice(5)} → ${customRange.to.slice(5)}`
              : f.label}
          </Chip>
        ))}
      </div>

      {isStockable ? (
        <div className="flex gap-2 overflow-x-auto pb-1 mb-4">
          {TYPE_FILTERS.map((f) => (
            <Chip key={f.key} active={typeFilter === f.key} onClick={() => setTypeFilter(f.key)}>
              {f.label}
            </Chip>
          ))}
        </div>
      ) : (
        <div className="mb-4" />
      )}

      <TotalsBanner totals={totals} isStockable={isStockable} periodLabel={periodLabel} />
      <ErrorBox message={error} onRetry={load} />

      {loading && !rows.length ? (
        <Spinner />
      ) : !rows.length && !error ? (
        <div className="text-center py-10">
          <p className="text-3xl">🕘</p>
          <p className="text-base font-semibold text-navy mt-2">Aucun mouvement trouvé.</p>
          <p className="text-sm text-muted mt-1">
            {isStockable ? 'Les ajustements, ventes et achats apparaîtront ici.' : 'Les ventes de ce service apparaîtront ici.'}
          </p>
        </div>
      ) : (
        <>
          <div className="grid gap-2 md:grid-cols-2">
            {rows.map((item) =>
              isStockable ? <MovementCard key={item.id} item={item} /> : <ServiceSaleCard key={item.id} item={item} />
            )}
          </div>
          <ListFooter
            loadingMore={loadingMore}
            hasMore={Boolean(nextPage)}
            remaining={Math.max(0, total - rows.length)}
            shown={rows.length}
            onShowMore={loadMore}
            noun="mouvements"
          />
        </>
      )}

      <DateRangeModal
        visible={showCalendar}
        onClose={() => setShowCalendar(false)}
        onConfirm={(range) => {
          setDateFilter('custom');
          setCustomRange(range);
        }}
      />
      <ExportModal
        visible={exportVisible}
        onClose={() => setExportVisible(false)}
        mode="movements"
        filters={{ movement_type: typeFilter, product_id: productId }}
      />
    </>
  );
}
