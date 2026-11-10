/**
 * Dépenses — copie de koumi-pay/src/screens/ExpensesScreen.js.
 * Toutes les pages sont chargées (première page affichée tout de suite) ;
 * les filtres de période portent sur `expense_date` et sont appliqués ici,
 * jamais côté serveur (une dépense antidatée sortirait sinon de sa période).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { PageHeader, Spinner } from '../../components/layout/ModulePage';
import { AppButton, AppModal } from '../../components/ui';
import { formatGnf } from '../../utils/money';
import { asList, listExpenseCategories, listExpenses } from './api';
import { API_PAGE_SIZE, fetchFirstPage, fetchRemainingPages, useListWindow } from './pagination';
import { ListPaginationFooter } from './ListPaginationFooter';
import { CategoryBadge, DateRangeFields, ErrorCard, FilterChip, INPUT, StatusPill } from './components';
import {
  PAYMENT_METHODS,
  endOfDay,
  expenseDetailPath,
  fmtDate,
  fmtShort,
  normalizeExpensePayment,
  parseDay,
  startOfDay,
  tint,
} from './expenseUtils';

const PAYMENT_LABELS = { paid: 'Payée', partial: 'Décaissé', unpaid: 'Non payée' };

const TYPE_FILTERS = [
  { key: 'all', label: 'Tous types', icon: '▦' },
  { key: 'stock', label: 'Stock', icon: '📦' },
  { key: 'misc', label: 'Divers', icon: '💸' },
];

const PAYMENT_FILTERS = [
  { key: 'all', label: 'Tout statut' },
  { key: 'paid', label: 'Payées', icon: '✓', color: '#16A34A', bg: '#DCFCE7' },
  { key: 'partial', label: 'Décaissé', icon: '◷', color: '#D97706', bg: '#FEF3C7' },
  { key: 'unpaid', label: 'Non payées', icon: '!', color: '#DC2626', bg: '#FEE2E2' },
];

const DELIVERY_FILTERS = [
  { key: 'all', label: 'Toutes livraisons' },
  { key: 'delivered', label: 'Livrée', icon: '🚚', color: '#16A34A' },
  { key: 'not_delivered', label: 'Non livrée', icon: '🚚', color: '#DC2626' },
  { key: 'not_applicable', label: 'Sans livraison', icon: '—', color: '#64748B' },
];

const DATE_PRESETS = [
  { key: 'today', label: "Aujourd'hui" },
  { key: 'yesterday', label: 'Hier' },
  { key: 'week', label: '7 jours' },
  { key: 'month', label: 'Ce mois' },
  { key: 'last_month', label: 'Mois préc.' },
];

const NAVY = '#0D1B2A';
const EMERALD = '#16A34A';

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
      return { from: new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0), to: endOfDay(now) };
    case 'last_month': {
      const lm = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      return { from: startOfDay(lm), to: endOfDay(new Date(now.getFullYear(), now.getMonth(), 0)) };
    }
    default:
      return null;
  }
}

function buildDateRangeLabel(dateKey, customFrom, customTo) {
  if (dateKey === 'all') return null;
  if (dateKey === 'custom') {
    if (customFrom && customTo && customFrom === customTo) return fmtDate(customFrom);
    if (customFrom && customTo) return `${fmtShort(customFrom)} – ${fmtShort(customTo)}`;
    return 'Période perso.';
  }
  return DATE_PRESETS.find((p) => p.key === dateKey)?.label || '';
}

function countActiveFilters(typeF, payF, delivF, dateKey, catF) {
  return (
    (typeF !== 'all' ? 1 : 0) +
    (payF !== 'all' ? 1 : 0) +
    (delivF !== 'all' ? 1 : 0) +
    (dateKey !== 'all' ? 1 : 0) +
    (catF && catF !== 'all' ? 1 : 0)
  );
}

function CategoryChip({ cat, active, onClick }) {
  const color = cat.color || NAVY;
  return (
    <button
      type="button"
      onClick={onClick}
      className="whitespace-nowrap flex-shrink-0 inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium cursor-pointer"
      style={active ? { backgroundColor: color, borderColor: color, color: '#fff' } : { borderColor: 'var(--color-border)', color: NAVY, backgroundColor: '#fff' }}
    >
      <span className="size-2 rounded-full" style={{ backgroundColor: active ? '#fff' : color }} />
      {cat.name}
    </button>
  );
}

/* ── Filtres avancés ── */
function FiltersModal({ visible, onClose, value, categories, onApply }) {
  // Monté à chaque ouverture : repart des filtres appliqués.
  const [local, setLocal] = useState(value);
  const [showCal, setShowCal] = useState(false);

  const set = (patch) => setLocal((prev) => ({ ...prev, ...patch }));
  const dateLabel = buildDateRangeLabel(local.dateKey, local.customFrom, local.customTo);
  const activeCount = countActiveFilters(local.typeF, local.payF, local.delivF, local.dateKey, local.catF);
  const toggle = (field, key) => set({ [field]: local[field] === key ? 'all' : key });

  return (
    <AppModal visible={visible} onClose={onClose} title="Filtres avancés" scrollable>
      {activeCount > 0 ? (
        <p className="text-xs text-muted -mt-1 mb-3">
          {activeCount} filtre{activeCount > 1 ? 's' : ''} actif{activeCount > 1 ? 's' : ''}
        </p>
      ) : null}

      <p className="text-[13px] font-semibold text-navy mb-2">📅 Filtrer par date</p>
      <div className="flex flex-wrap gap-2 mb-2">
        {DATE_PRESETS.map((p) => (
          <FilterChip
            key={p.key}
            small
            label={p.label}
            color={NAVY}
            active={local.dateKey === p.key}
            onClick={() => (local.dateKey === p.key ? set({ dateKey: 'all' }) : set({ dateKey: p.key, customFrom: null, customTo: null }))}
          />
        ))}
      </div>
      <button
        type="button"
        onClick={() => setShowCal((v) => !v)}
        className={`w-full flex items-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-medium cursor-pointer ${
          local.dateKey === 'custom' ? 'bg-emerald border-emerald text-white' : 'border-emerald text-emerald bg-white'
        }`}
      >
        <span aria-hidden>📅</span>
        <span className="flex-1 text-left">{local.dateKey === 'custom' && dateLabel ? dateLabel : 'Choisir une plage de dates'}</span>
        {local.dateKey === 'custom' ? (
          <span
            role="button"
            tabIndex={0}
            onClick={(e) => {
              e.stopPropagation();
              set({ dateKey: 'all', customFrom: null, customTo: null });
              setShowCal(false);
            }}
            onKeyDown={() => {}}
          >
            ✕
          </span>
        ) : (
          <span>{showCal ? '▲' : '▼'}</span>
        )}
      </button>
      {showCal ? (
        <div className="mt-3 border border-border rounded-xl p-3">
          <DateRangeFields
            initialFrom={local.customFrom}
            initialTo={local.customTo}
            onApply={(from, to) => {
              set({ dateKey: 'custom', customFrom: from, customTo: to });
              setShowCal(false);
            }}
            onCancel={() => setShowCal(false)}
          />
        </div>
      ) : null}

      <hr className="my-4 border-border" />
      <p className="text-[13px] font-semibold text-navy mb-2">🏷️ Catégorie / type</p>
      <div className="flex flex-wrap gap-2">
        {TYPE_FILTERS.map((f) => (
          <FilterChip key={f.key} label={f.label} icon={f.icon} color={NAVY} active={local.typeF === f.key} onClick={() => toggle('typeF', f.key)} />
        ))}
      </div>

      <hr className="my-4 border-border" />
      <p className="text-[13px] font-semibold text-navy mb-2">💰 Statut de paiement</p>
      <div className="flex flex-wrap gap-2">
        {PAYMENT_FILTERS.slice(1).map((f) => (
          <FilterChip key={f.key} label={f.label} icon={f.icon} color={f.color} active={local.payF === f.key} onClick={() => toggle('payF', f.key)} />
        ))}
      </div>

      <hr className="my-4 border-border" />
      <p className="text-[13px] font-semibold text-navy mb-2">🚚 Statut de livraison</p>
      <div className="flex flex-wrap gap-2">
        {DELIVERY_FILTERS.slice(1).map((f) => (
          <FilterChip key={f.key} label={f.label} icon={f.icon} color={f.color} active={local.delivF === f.key} onClick={() => toggle('delivF', f.key)} />
        ))}
      </div>

      {categories.length > 0 ? (
        <>
          <hr className="my-4 border-border" />
          <p className="text-[13px] font-semibold text-navy mb-2">🏷️ Catégorie de dépense</p>
          <div className="flex flex-wrap gap-2">
            {categories.map((cat) => (
              <CategoryChip key={cat.id} cat={cat} active={local.catF === cat.id} onClick={() => toggle('catF', cat.id)} />
            ))}
          </div>
        </>
      ) : null}

      <div className="flex gap-2 mt-6 sticky bottom-0 bg-white pt-2">
        <AppButton
          label="↺ Tout effacer"
          variant="ghost"
          className="flex-1"
          onPress={() => {
            setLocal({ typeF: 'all', payF: 'all', delivF: 'all', dateKey: 'all', customFrom: null, customTo: null, catF: 'all' });
            setShowCal(false);
          }}
        />
        <AppButton
          label={`Appliquer${activeCount > 0 ? ` (${activeCount})` : ''}`}
          className="flex-1"
          onPress={() => {
            onApply(local);
            onClose();
          }}
        />
      </div>
    </AppModal>
  );
}

/* ── Carte d'une dépense ── */
function ExpenseCard({ item }) {
  const payment = normalizeExpensePayment(item);
  const pmMeta = PAYMENT_FILTERS.find((f) => f.key === payment.state);
  const isAntidate = item.expense_date && item.expense_date !== item.created_at?.split('T')[0];
  const isCancelled = item.is_cancelled;
  const isStock = item.expense_type === 'stock';
  const method = item.payment_method ? PAYMENT_METHODS.find((m) => m.key === item.payment_method) : null;

  return (
    <Link
      to={expenseDetailPath(item.id)}
      className={`block bg-white rounded-2xl border border-border p-4 hover:shadow-md transition ${isCancelled ? 'opacity-70 border-l-4 border-l-[#94A3B8]' : ''}`}
    >
      {isCancelled ? (
        <p className="text-[11px] text-danger bg-danger-bg rounded-lg px-2 py-1 mb-2">⊘ Dépense annulée — exclue des totaux</p>
      ) : null}
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <span
            className="inline-flex items-center gap-1 rounded-full text-[11px] font-semibold px-2 py-0.5"
            style={isStock ? { backgroundColor: '#DCFCE7', color: EMERALD } : { backgroundColor: '#EFF6FF', color: '#1D4ED8' }}
          >
            {isStock ? '📦 Stock' : '💸 Divers'}
          </span>
          {item.delivery_status === 'delivered' ? (
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-success-bg text-emerald">🚚 Livré</span>
          ) : null}
          {item.delivery_status === 'not_delivered' ? (
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-danger-bg-soft text-danger">🚚 Non livré</span>
          ) : null}
          <CategoryBadge category={item.expense_category} />
        </div>
        <div className="text-right flex-shrink-0">
          <p className={`text-xs ${isAntidate ? 'text-[#059669] font-semibold' : 'text-muted'}`}>📅 {fmtDate(item.expense_date || item.created_at)}</p>
          {isAntidate ? <p className="text-[11px] text-muted">Créée le {fmtDate(item.created_at)}</p> : null}
        </div>
      </div>
      <p className={`text-lg font-bold mt-2 ${isCancelled ? 'line-through text-[#94A3B8]' : 'text-navy'}`}>{formatGnf(payment.total)}</p>
      {(payment.state === 'unpaid' || payment.state === 'partial') && payment.remaining > 0 ? (
        <p className="text-xs font-medium" style={{ color: payment.state === 'partial' ? '#D97706' : '#DC2626' }}>
          Reste à payer : {formatGnf(payment.remaining)}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-2 mt-2">
        <p className="text-sm text-muted truncate min-w-0">
          {typeof item.supplier_name === 'string' && item.supplier_name.trim() ? item.supplier_name : 'Fournisseur non précisé'}
        </p>
        <div className="flex items-center gap-1.5">
          {method ? (
            <span
              className="text-[11px] font-medium px-2 py-0.5 rounded-full border"
              style={{ backgroundColor: tint(method.color, '15'), borderColor: tint(method.color, '40'), color: method.color }}
            >
              {method.icon} {method.label}
            </span>
          ) : null}
          <StatusPill meta={pmMeta ? { ...pmMeta, label: PAYMENT_LABELS[payment.state] } : { label: payment.state, color: '#64748B', bg: '#F1F5F9' }} />
        </div>
      </div>
    </Link>
  );
}

/* ── Écran ── */
const EMPTY_FILTERS = { typeF: 'all', payF: 'all', delivF: 'all', dateKey: 'all', customFrom: null, customTo: null, catF: 'all' };

function Expenses({ shop }) {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [expenses, setExpenses] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loadProgress, setLoadProgress] = useState(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const { typeF, payF, delivF, dateKey, customFrom, customTo, catF } = filters;
  const setFilter = (patch) => setFilters((prev) => ({ ...prev, ...patch }));

  const activeFiltersCount = countActiveFilters(typeF, payF, delivF, dateKey, catF);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = { page_size: API_PAGE_SIZE, shop_id: shop.id };
      const first = await fetchFirstPage((page) => listExpenses({ ...params, page }));
      setExpenses(first.results);
      setLoading(false);
      setLoadProgress(first.next ? { loaded: first.results.length, total: first.total } : null);

      try {
        setCategories(asList(await listExpenseCategories()));
      } catch {
        setCategories([]);
      }

      if (first.next) {
        const all = await fetchRemainingPages(
          (page) => listExpenses({ ...params, page }),
          first,
          (loaded, total) => setLoadProgress(loaded < total ? { loaded, total } : null)
        );
        setExpenses(all);
      }
    } catch (e) {
      setExpenses([]);
      setError(e?.message || 'Impossible de charger les dépenses.');
    } finally {
      setLoading(false);
      setLoadProgress(null);
    }
  }, [shop.id]);

  useEffect(() => {
    load();
  }, [load]);

  const dateRange = useMemo(() => {
    if (dateKey === 'all') return null;
    if (dateKey === 'custom') {
      return customFrom && customTo ? { from: startOfDay(parseDay(customFrom)), to: endOfDay(parseDay(customTo)) } : null;
    }
    return getPresetRange(dateKey);
  }, [dateKey, customFrom, customTo]);

  const dateLabel = buildDateRangeLabel(dateKey, customFrom, customTo);

  const filtered = useMemo(() => {
    let list = expenses;
    if (dateRange) {
      list = list.filter((e) => {
        const d = parseDay(e.expense_date || e.created_at);
        return d && d >= dateRange.from && d <= dateRange.to;
      });
    }
    if (typeF !== 'all') list = list.filter((e) => e.expense_type === typeF);
    if (payF !== 'all') list = list.filter((e) => normalizeExpensePayment(e).state === payF);
    if (delivF !== 'all') list = list.filter((e) => e.delivery_status === delivF);
    if (catF !== 'all') list = list.filter((e) => e.expense_category?.id === catF);
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      list = list.filter(
        (e) =>
          (e.supplier_name || '').toLowerCase().includes(q) ||
          String(e.total_amount || '').includes(q) ||
          String(e.id || '').toLowerCase().includes(q)
      );
    }
    return list;
  }, [expenses, dateRange, typeF, payF, delivF, catF, searchQuery]);

  // Statistiques : les dépenses annulées sont exclues de la comptabilité.
  const stats = useMemo(() => {
    const active = filtered.filter((e) => !e.is_cancelled);
    return {
      total: active.reduce((s, e) => s + Number(e.total_amount ?? 0), 0),
      paid: active.reduce((s, e) => s + Number(e.amount_paid ?? 0), 0),
      unpaid: active.reduce((s, e) => s + Number(e.remaining_amount ?? 0), 0),
      count: active.length,
    };
  }, [filtered]);

  const listWindow = useListWindow(filtered, [typeF, payF, delivF, catF, dateKey, customFrom, customTo, searchQuery, shop.id]);

  function clearAll() {
    setFilters(EMPTY_FILTERS);
    setSearchQuery('');
    setSearchOpen(false);
  }

  const hasFilterOrSearch = activeFiltersCount > 0 || Boolean(searchQuery);

  return (
    <>
      <PageHeader
        title="Dépenses"
        subtitle={shop.name}
        actions={
          <>
            <button
              type="button"
              onClick={() => {
                setSearchOpen((v) => !v);
                if (searchOpen) setSearchQuery('');
              }}
              className={`size-9 rounded-xl border flex items-center justify-center cursor-pointer ${searchOpen ? 'bg-navy text-white border-navy' : 'bg-white border-border text-navy'}`}
              aria-label="Rechercher"
            >
              {searchOpen ? '✕' : '🔍'}
            </button>
            <button
              type="button"
              onClick={() => setFiltersOpen(true)}
              className={`relative h-9 px-3 rounded-xl border flex items-center gap-1.5 text-sm cursor-pointer ${
                activeFiltersCount > 0 ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]' : 'bg-white border-border text-navy'
              }`}
            >
              ⚲ Filtres
              {activeFiltersCount > 0 ? (
                <span className="size-5 rounded-full bg-white text-[#1E3A5F] text-[10px] font-bold flex items-center justify-center">{activeFiltersCount}</span>
              ) : null}
            </button>
            <AppButton label="Catégories" variant="ghost" size="sm" icon={<span aria-hidden>🏷️</span>} onPress={() => navigate('/expenses/categories')} />
            <AppButton label="Nouvelle dépense" size="sm" icon={<span aria-hidden>＋</span>} onPress={() => navigate('/expenses/nouvelle')} />
          </>
        }
      />

      {searchOpen ? (
        <div className="flex items-center gap-2 mb-3">
          <input
            autoFocus
            className={INPUT}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Fournisseur, montant ou identifiant…"
          />
          <button
            type="button"
            className="text-sm font-semibold text-muted cursor-pointer"
            onClick={() => {
              setSearchOpen(false);
              setSearchQuery('');
            }}
          >
            Annuler
          </button>
        </div>
      ) : null}

      <div className="flex gap-2 overflow-x-auto pb-1 mb-2 -mx-1 px-1">
        {TYPE_FILTERS.map((f) => (
          <FilterChip
            key={f.key}
            label={f.label}
            icon={f.icon}
            color={EMERALD}
            active={typeF === f.key}
            onClick={() => setFilter({ typeF: typeF === f.key && f.key !== 'all' ? 'all' : f.key })}
          />
        ))}
        <span className="w-px bg-border mx-1 flex-shrink-0" />
        {PAYMENT_FILTERS.slice(1).map((f) => (
          <FilterChip key={f.key} label={f.label} icon={f.icon} color={f.color} active={payF === f.key} onClick={() => setFilter({ payF: payF === f.key ? 'all' : f.key })} />
        ))}
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1 mb-2 -mx-1 px-1">
        <FilterChip
          small
          icon="📅"
          label={dateKey === 'custom' && dateLabel ? dateLabel : 'Calendrier'}
          color={NAVY}
          active={dateKey === 'custom'}
          onClick={() => setFiltersOpen(true)}
        />
        {DATE_PRESETS.map((p) => (
          <FilterChip key={p.key} small label={p.label} color={NAVY} active={dateKey === p.key} onClick={() => setFilter({ dateKey: dateKey === p.key ? 'all' : p.key })} />
        ))}
      </div>

      {categories.length > 0 ? (
        <div className="flex items-center gap-2 overflow-x-auto pb-1 mb-2 -mx-1 px-1">
          <span className="text-xs text-muted flex-shrink-0" aria-hidden>
            🏷️
          </span>
          {categories.map((cat) => (
            <CategoryChip key={cat.id} cat={cat} active={catF === cat.id} onClick={() => setFilter({ catF: catF === cat.id ? 'all' : cat.id })} />
          ))}
        </div>
      ) : null}

      {dateLabel ? (
        <div className="flex items-center gap-2 mb-3 bg-success-bg text-emerald rounded-xl px-3 py-2 text-sm">
          <span aria-hidden>📅</span>
          <span className="flex-1 font-medium">{dateKey === 'custom' ? `Période : ${dateLabel}` : dateLabel}</span>
          <button type="button" className="text-muted cursor-pointer" onClick={() => setFilter({ dateKey: 'all', customFrom: null, customTo: null })} aria-label="Retirer la période">
            ✕
          </button>
        </div>
      ) : null}

      {!loading && expenses.length > 0 ? (
        <div className="mb-4">
          {activeFiltersCount > 0 || searchQuery.trim() ? (
            <div className="flex items-center gap-2 mb-2 text-xs">
              <span className="text-emerald font-medium flex-1">
                ⚲ {stats.count} résultat{stats.count !== 1 ? 's' : ''}
                {activeFiltersCount > 0 ? ` · ${activeFiltersCount} filtre${activeFiltersCount > 1 ? 's' : ''}` : ''}
              </span>
              <button type="button" onClick={clearAll} className="font-semibold text-danger cursor-pointer">
                Effacer tout
              </button>
            </div>
          ) : null}
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            <div className="bg-white rounded-xl border border-border p-3 min-w-0">
              <p className="text-[11px] text-muted">Total dépensé</p>
              <p className="text-sm sm:text-base font-bold text-navy truncate">{formatGnf(stats.total)}</p>
            </div>
            <div className="bg-white rounded-xl border border-[#BBF7D0] p-3 min-w-0">
              <p className="text-[11px] text-muted">Payé</p>
              <p className="text-sm sm:text-base font-bold text-emerald truncate">{formatGnf(stats.paid)}</p>
            </div>
            <div className={`bg-white rounded-xl border p-3 min-w-0 ${stats.unpaid > 0 ? 'border-danger-border' : 'border-border'}`}>
              <p className="text-[11px] text-muted">Restant</p>
              <p className={`text-sm sm:text-base font-bold truncate ${stats.unpaid > 0 ? 'text-danger' : 'text-navy'}`}>{formatGnf(stats.unpaid)}</p>
            </div>
          </div>
        </div>
      ) : null}

      {loading ? (
        <Spinner />
      ) : error && !expenses.length ? (
        <ErrorCard message={error} onRetry={load} />
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-border p-8 text-center">
          <p className="text-3xl" aria-hidden>
            {hasFilterOrSearch ? '⚲' : '🧾'}
          </p>
          <p className="text-base font-semibold text-navy mt-2">{hasFilterOrSearch ? 'Aucun résultat' : 'Aucune dépense enregistrée'}</p>
          <p className="text-sm text-muted mt-1">
            {hasFilterOrSearch
              ? 'Essayez de modifier ou effacer les filtres.'
              : 'Commencez par ajouter une dépense pour alimenter le suivi financier.'}
          </p>
          {hasFilterOrSearch ? (
            <button type="button" onClick={clearAll} className="mt-3 text-sm font-semibold text-emerald cursor-pointer">
              Effacer les filtres
            </button>
          ) : null}
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-3">
          {listWindow.visibleItems.map((item) => (
            <ExpenseCard key={item.id} item={item} />
          ))}
        </div>
      )}

      <ListPaginationFooter
        loading={loading}
        progress={loadProgress}
        hasMore={listWindow.hasMore}
        remaining={listWindow.remaining}
        total={listWindow.total}
        onShowMore={listWindow.showMore}
        noun="dépenses"
      />

      {filtersOpen ? (
        <FiltersModal
          visible
        onClose={() => setFiltersOpen(false)}
        value={filters}
        categories={categories}
          onApply={(next) => setFilters(next)}
        />
      ) : null}
    </>
  );
}

export { Expenses as ExpensesScreen };
