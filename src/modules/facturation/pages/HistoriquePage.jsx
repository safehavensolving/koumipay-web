/**
 * Ventes — historique des ventes et documents, portage de
 * koumi-pay/src/screens/HistoriqueScreen.js.
 *
 * Règles (koumi-pay/CLAUDE.md « Écran Ventes — pagination et cartes de stats ») :
 * - la période (`date_from` / `date_to`, date locale) part au serveur pour les
 *   quatre listes (ventes, documents, factures autonomes, bons de livraison) ;
 * - `page_size` 100 (plafond serveur) et on suit les pages : la première page
 *   des ventes s'affiche tout de suite, le reste arrive en arrière-plan
 *   (« Chargement… n / total ») ;
 * - cartes CA total / Encaissé / À encaisser abrégées (« 162,3 M »), un clic
 *   bascule en montants exacts.
 * Une vente ouvre `/ventes/:saleId` (page du module caisse).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppButton, AppModal } from '../../../components/ui';
import { ModulePage, PageHeader, Chip } from '../../../components/layout/ModulePage';
import { formatGnf } from '../../../utils/money';
import { toApiDate } from '../../../utils/format';
import { listInvoices, listSales, listStandaloneInvoices } from '../api';
import {
  API_PAGE_SIZE,
  fetchAllPages,
  fetchFirstPage,
  fetchRemainingPages,
  hasMoreThanFirstPage,
  useListWindow,
} from '../lib/pagination';
import {
  DOC_TYPE_ICON,
  documentStatusLabel,
  formatGnfCompact,
  indexDocumentsBySale,
  paymentMethodMeta,
  uniqueById,
} from '../lib/documents';
import { FieldLabel, INPUT_CLASS, ListPaginationFooter, Pill } from '../components/common';

// ── Dates ─────────────────────────────────────────────────────────────────────
function startOfDay(d) {
  const r = new Date(d);
  r.setHours(0, 0, 0, 0);
  return r;
}
function endOfDay(d) {
  const r = new Date(d);
  r.setHours(23, 59, 59, 999);
  return r;
}
function parseLocalDay(iso) {
  const [y, m, d] = String(iso).split('-').map(Number);
  return new Date(y, m - 1, d);
}

function getPresetRange(key) {
  const now = new Date();
  switch (key) {
    case 'today':
      return { from: startOfDay(now), to: endOfDay(now) };
    case 'yesterday': {
      const y = new Date(now);
      y.setDate(y.getDate() - 1);
      return { from: startOfDay(y), to: endOfDay(y) };
    }
    case 'week': {
      const w = new Date(now);
      w.setDate(w.getDate() - 6);
      return { from: startOfDay(w), to: endOfDay(now) };
    }
    case 'month':
      return { from: new Date(now.getFullYear(), now.getMonth(), 1), to: endOfDay(now) };
    case 'last_month':
      return {
        from: new Date(now.getFullYear(), now.getMonth() - 1, 1),
        to: endOfDay(new Date(now.getFullYear(), now.getMonth(), 0)),
      };
    default:
      return null;
  }
}

function fmtDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}
function fmtDateShort(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' });
}
function buildDateLabel(key, from, to) {
  if (key === 'all') return null;
  if (key === 'custom') {
    if (from && to && toApiDate(from) === toApiDate(to)) return fmtDate(from);
    if (from && to) return `${fmtDateShort(from)} – ${fmtDateShort(to)}`;
    return 'Période perso.';
  }
  return { today: "Aujourd'hui", yesterday: 'Hier', week: '7 jours', month: 'Ce mois', last_month: 'Mois préc.' }[key] || '';
}
function countFilters(typeF, payF, dateKey) {
  return (typeF !== 'all' ? 1 : 0) + (payF !== 'all' ? 1 : 0) + (dateKey !== 'all' ? 1 : 0);
}

// ── Constantes ────────────────────────────────────────────────────────────────
const TYPE_FILTERS = [
  { key: 'all', label: 'Tous types' },
  { key: 'normal', label: 'Normale' },
  { key: 'credit', label: 'Crédit' },
  { key: 'proforma', label: 'Proforma' },
];
const PAYMENT_FILTERS = [
  { key: 'paid', label: 'Payées' },
  { key: 'partial', label: 'Acompte' },
  { key: 'unpaid', label: 'Non payées' },
];
const DATE_PRESETS = [
  { key: 'today', label: "Aujourd'hui" },
  { key: 'yesterday', label: 'Hier' },
  { key: 'week', label: '7 jours' },
  { key: 'month', label: 'Ce mois' },
  { key: 'last_month', label: 'Mois préc.' },
];
const PAYMENT_STATUS_META = {
  paid: { color: '#16A34A', bg: '#DCFCE7', label: 'Payée' },
  partial: { color: '#D97706', bg: '#FEF3C7', label: 'En cours' },
  unpaid: { color: '#DC2626', bg: '#FEE2E2', label: 'Non payée' },
};
const TYPE_META = {
  normal: { label: 'Normale', color: '#1D4ED8', bg: '#EFF6FF' },
  credit: { label: 'Crédit', color: '#7C3AED', bg: '#EDE9FE' },
  proforma: { label: 'Proforma', color: '#0369A1', bg: '#E0F2FE' },
};
const DOC_STATUS_META = {
  paid: { label: 'Payé', bg: '#DCFCE7', color: '#16A34A' },
  partially_paid: { label: 'Partiellement payé', bg: '#FEF3C7', color: '#D97706' },
  issued: { label: 'Émis', bg: '#EFF6FF', color: '#1D4ED8' },
  draft: { label: 'Brouillon', bg: '#F8FAFC', color: '#64748B' },
  cancelled: { label: 'Annulé', bg: '#FEF2F2', color: '#DC2626' },
};
const DOC_TYPE_LABEL = { invoice: 'Facture', receipt: 'Reçu', proforma: 'Proforma' };

// Distingue Acompte / Encaissé / Acompte · Encaissé d'après le document lié.
function salePaymentLabel(item, documents) {
  if (item.payment_status === 'paid') return 'Payée';
  if (item.payment_status !== 'partial') return PAYMENT_STATUS_META[item.payment_status]?.label ?? 'Non payée';
  const primaryDoc = documents.find((d) => d.document_type === 'invoice' || d.document_type === 'receipt');
  if (!primaryDoc) return 'Acompte';
  const paid = Number(primaryDoc.paid_amount ?? 0);
  const deposit = Number(primaryDoc.deposit_amount ?? 0);
  if (deposit > 0 && paid > deposit) return 'Acompte · Encaissé';
  if (deposit > 0) return 'Acompte';
  return 'Encaissé';
}

function MethodPill({ method }) {
  if (!method) return null;
  const pm = paymentMethodMeta(method);
  const color = pm?.color || '#475569';
  return <Pill label={`${pm?.icon || '💵'} ${pm?.label || method}`} color={color} bg={`${color}22`} />;
}

// ── Cartes ────────────────────────────────────────────────────────────────────
function SaleCard({ item, documents, onOpen, onOpenDocument }) {
  const psMeta = PAYMENT_STATUS_META[item.payment_status] ?? PAYMENT_STATUS_META.unpaid;
  const typeMeta = TYPE_META[item.sale_type] ?? TYPE_META.normal;
  const remaining = Number(item.remaining_amount ?? 0);
  const isCancelled = item.is_cancelled;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onOpen(item)}
      onKeyDown={(e) => e.key === 'Enter' && onOpen(item)}
      className={`bg-white border border-border rounded-2xl p-4 hover:shadow-md transition cursor-pointer ${
        isCancelled ? 'opacity-80' : ''
      }`}
    >
      <div className="flex justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold text-navy truncate">{item.customer_name || 'Sans client'}</p>
          <p className="text-xs text-muted">{fmtDate(item.created_at)}</p>
        </div>
        <div className="text-right">
          <p className={`font-bold ${isCancelled ? 'line-through text-muted' : 'text-navy'}`}>{formatGnf(item.total_amount)}</p>
          {!isCancelled && remaining > 0 ? <p className="text-xs font-semibold text-danger">Reste {formatGnf(remaining)}</p> : null}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 mt-2">
        {isCancelled ? (
          <Pill label="Annulée" color="#64748B" bg="#F1F5F9" />
        ) : (
          <Pill label={salePaymentLabel(item, documents)} color={psMeta.color} bg={psMeta.bg} />
        )}
        <Pill label={typeMeta.label} color={typeMeta.color} bg={typeMeta.bg} />
        {Number(item.amount_paid) > 0 && !isCancelled ? (
          <span className="text-xs font-semibold text-emerald">✓ {formatGnf(item.amount_paid)}</span>
        ) : null}
        <MethodPill method={item.payment_method} />
      </div>

      {documents.length ? (
        <div className="mt-3 rounded-xl bg-light-gray p-2">
          <p className="text-[11px] font-semibold text-muted px-1 mb-1">Documents liés</p>
          {documents.map((doc) => (
            <button
              key={doc.id || doc.number}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenDocument(doc);
              }}
              className="w-full flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-white cursor-pointer"
            >
              <span className="text-sm text-navy truncate">
                {DOC_TYPE_ICON[doc.document_type] || '📄'} {doc.number} - {documentStatusLabel(doc)}
              </span>
              <span className="text-muted">›</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function StandaloneDocCard({ item, onOpen }) {
  const sMeta = DOC_STATUS_META[item.status] ?? DOC_STATUS_META.issued;
  const remaining = Number(item.remaining_amount ?? 0);
  return (
    <button
      type="button"
      onClick={() => onOpen(item)}
      className="w-full text-left bg-white border border-border rounded-2xl p-4 hover:shadow-md transition cursor-pointer"
    >
      <div className="flex justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold text-navy truncate">{item.customer_name || 'Sans client'}</p>
          <p className="text-xs text-muted">{fmtDate(item.created_at)}</p>
        </div>
        <div className="text-right">
          <p className="font-bold text-navy">{formatGnf(Number(item.total_amount))}</p>
          {remaining > 0 ? <p className="text-xs font-semibold text-danger">Reste {formatGnf(remaining)}</p> : null}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1.5 mt-2">
        <Pill label={sMeta.label} color={sMeta.color} bg={sMeta.bg} />
        <Pill
          label={`${DOC_TYPE_ICON[item.document_type] || '📄'} ${DOC_TYPE_LABEL[item.document_type] || item.document_type}`}
          color="#1D4ED8"
          bg="#EFF6FF"
        />
        {Number(item.paid_amount) > 0 ? (
          <span className="text-xs font-semibold text-emerald">✓ {formatGnf(Number(item.paid_amount))}</span>
        ) : null}
        <MethodPill method={item.payment_method} />
      </div>
      <div className="mt-3 rounded-xl bg-light-gray px-3 py-2 flex justify-between text-sm text-navy">
        <span className="truncate">
          {DOC_TYPE_ICON[item.document_type] || '📄'} {item.number}
        </span>
        <span className="text-muted">›</span>
      </div>
    </button>
  );
}

/** Carte « CA total / Encaissé / À encaisser » : montant abrégé sur une ligne, GNF dessous. */
function StatCard({ label, value, exact, color, borderColor }) {
  const text = exact ? Math.round(Number(value) || 0).toLocaleString('fr-GN') : formatGnfCompact(value);
  return (
    <div className="bg-white border rounded-2xl p-3 min-w-0" style={{ borderColor: borderColor || '#e2e8f0' }}>
      <p className="text-xs text-muted truncate">{label}</p>
      <p
        className={`font-bold whitespace-nowrap overflow-hidden text-ellipsis mt-0.5 ${exact ? 'text-sm sm:text-lg' : 'text-lg sm:text-xl'}`}
        style={{ color: color || '#0d1b2a' }}
        title={`${Math.round(Number(value) || 0).toLocaleString('fr-GN')} GNF`}
      >
        {text}
      </p>
      <p className="text-[10px] text-muted">GNF</p>
    </div>
  );
}

function CustomRangeModal({ visible, initialFrom, initialTo, onApply, onClose }) {
  const today = toApiDate(new Date());
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  useEffect(() => {
    if (!visible) return;
    setStart(initialFrom ? toApiDate(initialFrom) : '');
    setEnd(initialTo ? toApiDate(initialTo) : '');
  }, [visible, initialFrom, initialTo]);
  return (
    <AppModal visible={visible} onClose={onClose} title="Choisir une plage de dates">
      <div className="grid grid-cols-2 gap-3">
        <div>
          <FieldLabel>Date début</FieldLabel>
          <input type="date" className={INPUT_CLASS} max={today} value={start} onChange={(e) => setStart(e.target.value)} />
        </div>
        <div>
          <FieldLabel>Date fin</FieldLabel>
          <input
            type="date"
            className={INPUT_CLASS}
            min={start || undefined}
            max={today}
            value={end}
            onChange={(e) => setEnd(e.target.value)}
          />
        </div>
      </div>
      <div className="flex gap-2 mt-5">
        <AppButton label="Annuler" variant="ghost" className="flex-1" onPress={onClose} />
        <AppButton
          label={start && !end ? 'Ce jour' : 'Appliquer'}
          className="flex-1"
          disabled={!start}
          onPress={() => {
            const to = end && end >= start ? end : start;
            onApply(startOfDay(parseLocalDay(start)), endOfDay(parseLocalDay(to)));
          }}
        />
      </div>
    </AppModal>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────
function Historique({ shop }) {
  const navigate = useNavigate();
  const shopId = shop.id;

  const [sales, setSales] = useState([]);
  const [standaloneDocs, setStandaloneDocs] = useState([]);
  const [documentsBySale, setDocumentsBySale] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [loadProgress, setLoadProgress] = useState(null);
  const [exactStats, setExactStats] = useState(false);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [payFilter, setPayFilter] = useState('all');
  const [dateFilterKey, setDateFilterKey] = useState('all');
  const [customFrom, setCustomFrom] = useState(null);
  const [customTo, setCustomTo] = useState(null);
  const [rangeOpen, setRangeOpen] = useState(false);

  const activeFiltersCount = countFilters(typeFilter, payFilter, dateFilterKey);

  const dateRange = useMemo(() => {
    if (dateFilterKey === 'all') return null;
    if (dateFilterKey === 'custom') return customFrom && customTo ? { from: customFrom, to: customTo } : null;
    return getPresetRange(dateFilterKey);
  }, [dateFilterKey, customFrom, customTo]);
  const dateFromParam = dateRange ? toApiDate(dateRange.from) : '';
  const dateToParam = dateRange ? toApiDate(dateRange.to) : '';

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const base = {
      page_size: API_PAGE_SIZE,
      shop_id: shopId,
      ...(dateFromParam ? { date_from: dateFromParam, date_to: dateToParam } : {}),
    };
    try {
      const fetchSales = (page) => listSales({ ...base, page });
      const first = await fetchFirstPage(fetchSales);
      setSales(first.results);
      setLoading(false);
      const more = hasMoreThanFirstPage(first);
      setLoadProgress(more ? { loaded: first.results.length, total: first.total } : null);

      const [rest, docsAll, standaloneAll, deliveryAll] = await Promise.all([
        more
          ? fetchRemainingPages(fetchSales, first, (loaded, total) => setLoadProgress(loaded < total ? { loaded, total } : null))
          : Promise.resolve(first.results),
        fetchAllPages((page) => listInvoices({ ...base, page })),
        fetchAllPages((page) => listStandaloneInvoices({ ...base, page })),
        // Bons de livraison : exclus des listes génériques, récupérés pour « Documents liés ».
        fetchAllPages((page) => listInvoices({ ...base, page, document_type: 'delivery_note' })),
      ]);
      setSales(rest);
      setStandaloneDocs(standaloneAll);
      setDocumentsBySale(indexDocumentsBySale(uniqueById([...docsAll, ...deliveryAll])));
    } catch (e) {
      setError(e?.message || 'Impossible de charger les ventes.');
      setSales([]);
      setStandaloneDocs([]);
      setDocumentsBySale({});
    } finally {
      setLoading(false);
      setLoadProgress(null);
    }
  }, [shopId, dateFromParam, dateToParam]);

  useEffect(() => {
    load();
  }, [load]);

  const dateLabel = buildDateLabel(dateFilterKey, customFrom, customTo);

  const filtered = useMemo(() => {
    const inRange = (iso) => {
      if (!dateRange) return true;
      const d = new Date(iso);
      return d >= dateRange.from && d <= dateRange.to;
    };
    // Les ventes annulées restent toujours visibles (archivées).
    let salesList = sales.filter((s) => inRange(s.created_at));
    if (typeFilter !== 'all') salesList = salesList.filter((s) => s.is_cancelled || s.sale_type === typeFilter);
    if (payFilter !== 'all') salesList = salesList.filter((s) => s.is_cancelled || s.payment_status === payFilter);
    const q = search.trim().toLowerCase();
    if (q) {
      salesList = salesList.filter(
        (s) =>
          (s.customer_name || '').toLowerCase().includes(q) ||
          String(s.id || '').includes(q) ||
          (documentsBySale[String(s.id)] || []).some((d) => String(d.number || '').toLowerCase().includes(q))
      );
    }
    // Factures autonomes : masquées si un filtre de type est actif ; annulées et BL jamais ici.
    let docList =
      typeFilter !== 'all'
        ? []
        : standaloneDocs.filter((d) => d.status !== 'cancelled' && d.document_type !== 'delivery_note');
    docList = docList.filter((d) => inRange(d.created_at));
    if (payFilter !== 'all') {
      const MAP = { paid: 'paid', partial: 'partially_paid', unpaid: 'issued' };
      docList = docList.filter((d) => d.status === (MAP[payFilter] || payFilter));
    }
    if (q) {
      docList = docList.filter(
        (d) => (d.customer_name || '').toLowerCase().includes(q) || (d.number || '').toLowerCase().includes(q)
      );
    }
    return [...salesList, ...docList.map((d) => ({ ...d, _isDoc: true }))].sort(
      (a, b) => new Date(b.created_at) - new Date(a.created_at)
    );
  }, [sales, standaloneDocs, dateRange, typeFilter, payFilter, search, documentsBySale]);

  // Stats sur la période, hors filtre paiement ; annulées et proformas exclues.
  const stats = useMemo(() => {
    let base = sales;
    if (dateRange) base = base.filter((s) => { const d = new Date(s.created_at); return d >= dateRange.from && d <= dateRange.to; });
    const active = base.filter((s) => !s.is_cancelled && s.sale_type !== 'proforma');
    return {
      caTot: active.reduce((s, v) => s + Number(v.total_amount ?? 0), 0),
      totalPaid: active.reduce((s, v) => s + Number(v.amount_paid ?? 0), 0),
      totalUnpaid: active.reduce((s, v) => s + Number(v.remaining_amount ?? 0), 0),
      countVentes: active.length,
      countUnpaid: active.filter((v) => Number(v.remaining_amount ?? 0) > 0).length,
    };
  }, [sales, dateRange]);

  const listWindow = useListWindow(filtered, [typeFilter, payFilter, dateFilterKey, customFrom, customTo, search, shopId]);

  function clearAll() {
    setTypeFilter('all');
    setPayFilter('all');
    setDateFilterKey('all');
    setCustomFrom(null);
    setCustomTo(null);
    setSearch('');
  }

  return (
    <>
      <PageHeader
        title="Ventes"
        subtitle={shop.name || 'Historique & gestion'}
        actions={<AppButton label="+ Nouvelle vente" size="sm" onPress={() => navigate('/venterapide')} />}
      />

      <input
        className={`${INPUT_CLASS} mb-3`}
        type="search"
        placeholder="🔍 Client, numéro de document…"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />

      <div className="flex flex-wrap gap-2 mb-2">
        {TYPE_FILTERS.map((f) => (
          <Chip
            key={f.key}
            active={typeFilter === f.key}
            onClick={() => setTypeFilter(typeFilter === f.key && f.key !== 'all' ? 'all' : f.key)}
          >
            {f.label}
          </Chip>
        ))}
        <span className="w-px bg-border mx-1" aria-hidden />
        {PAYMENT_FILTERS.map((f) => (
          <Chip key={f.key} active={payFilter === f.key} onClick={() => setPayFilter(payFilter === f.key ? 'all' : f.key)}>
            {f.label}
          </Chip>
        ))}
      </div>

      <div className="flex flex-wrap gap-2 mb-3">
        <Chip active={dateFilterKey === 'custom'} onClick={() => setRangeOpen(true)}>
          📅 {dateFilterKey === 'custom' && dateLabel ? dateLabel : 'Calendrier'}
        </Chip>
        {DATE_PRESETS.map((p) => (
          <Chip
            key={p.key}
            active={dateFilterKey === p.key}
            onClick={() => {
              setDateFilterKey(dateFilterKey === p.key ? 'all' : p.key);
              setCustomFrom(null);
              setCustomTo(null);
            }}
          >
            {p.label}
          </Chip>
        ))}
      </div>

      {dateLabel || activeFiltersCount > 0 || search ? (
        <div className="flex items-center gap-2 rounded-xl bg-success-bg px-3 py-2 mb-3 text-sm">
          {dateLabel ? <span className="text-emerald font-semibold">📅 {dateLabel}</span> : null}
          {activeFiltersCount > 0 ? (
            <span className="text-navy">
              {activeFiltersCount} filtre{activeFiltersCount > 1 ? 's' : ''}
            </span>
          ) : null}
          <button type="button" onClick={clearAll} className="ml-auto font-semibold text-emerald cursor-pointer">
            Tout effacer
          </button>
        </div>
      ) : null}

      {!loading && sales.length > 0 ? (
        <div className="mb-4">
          <button
            type="button"
            onClick={() => setExactStats((v) => !v)}
            className="grid grid-cols-3 gap-2 sm:gap-3 w-full text-left cursor-pointer"
            title="Afficher les montants exacts / abrégés"
          >
            <StatCard label="CA total" value={stats.caTot} exact={exactStats} />
            <StatCard label="Encaissé" value={stats.totalPaid} exact={exactStats} color="#16A34A" borderColor="#BBF7D0" />
            <StatCard
              label="À encaisser"
              value={stats.totalUnpaid}
              exact={exactStats}
              color={stats.totalUnpaid > 0 ? '#DC2626' : undefined}
              borderColor={stats.totalUnpaid > 0 ? '#FECACA' : undefined}
            />
          </button>
          <div className="flex flex-wrap gap-2 mt-2">
            <Pill label={`🧾 ${stats.countVentes} vente${stats.countVentes !== 1 ? 's' : ''}`} color="#16a34a" bg="#dcfce7" />
            {stats.countUnpaid > 0 ? (
              <Pill
                label={`${stats.countUnpaid} non payée${stats.countUnpaid !== 1 ? 's' : ''}`}
                color="#DC2626"
                bg="#FEF2F2"
              />
            ) : null}
            {filtered.length !== stats.countVentes ? (
              <Pill label={`${filtered.length} affiché${filtered.length !== 1 ? 's' : ''}`} color="#0369A1" bg="#F0F9FF" />
            ) : null}
          </div>
        </div>
      ) : null}

      {!listWindow.visibleItems.length ? (
        <div className="bg-white border border-border rounded-2xl p-8 text-center">
          <p className="text-3xl">{activeFiltersCount > 0 || search ? '🔎' : '🧾'}</p>
          <p className="font-semibold text-navy mt-2">
            {loading ? 'Chargement…' : error || (activeFiltersCount > 0 || search ? 'Aucun résultat' : 'Aucune vente')}
          </p>
          {!loading && !error ? (
            <p className="text-sm text-muted mt-1">
              {activeFiltersCount > 0 || search ? 'Modifiez ou effacez les filtres.' : 'Cliquez sur « + Nouvelle vente » pour enregistrer une vente.'}
            </p>
          ) : null}
          {!loading ? (
            error ? (
              <div className="mt-4 flex justify-center">
                <AppButton label="Réessayer" variant="secondary" size="sm" onPress={load} />
              </div>
            ) : activeFiltersCount > 0 || search ? (
              <div className="mt-4 flex justify-center">
                <AppButton label="Effacer les filtres" variant="secondary" size="sm" onPress={clearAll} />
              </div>
            ) : null
          ) : null}
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-3">
          {listWindow.visibleItems.map((item) =>
            item._isDoc ? (
              <StandaloneDocCard key={`doc_${item.id}`} item={item} onOpen={(d) => navigate(`/facturation/${d.id}`)} />
            ) : (
              <SaleCard
                key={`sale_${item.id}`}
                item={item}
                documents={documentsBySale[String(item.id)] || []}
                onOpen={(s) => navigate(`/ventes/${s.id}`)}
                onOpenDocument={(d) => navigate(`/facturation/${d.id}`)}
              />
            )
          )}
        </div>
      )}

      <ListPaginationFooter
        loading={loading}
        progress={loadProgress}
        hasMore={listWindow.hasMore}
        remaining={listWindow.remaining}
        total={listWindow.total}
        onShowMore={listWindow.showMore}
        noun="éléments"
      />

      <CustomRangeModal
        visible={rangeOpen}
        initialFrom={customFrom}
        initialTo={customTo}
        onClose={() => setRangeOpen(false)}
        onApply={(from, to) => {
          setDateFilterKey('custom');
          setCustomFrom(from);
          setCustomTo(to);
          setRangeOpen(false);
        }}
      />
    </>
  );
}

export function HistoriquePage() {
  return <ModulePage wide>{(shop) => <Historique shop={shop} />}</ModulePage>;
}
