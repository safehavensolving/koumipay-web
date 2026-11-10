/**
 * Facturation — portage de koumi-pay/src/screens/FacturationScreen.js.
 * Reçus, factures, proformas et bons de livraison de l'entreprise active :
 * filtres type / statut / mois / jour, recherche, stats, export CSV.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppButton } from '../../../components/ui';
import { ModulePage, PageHeader, Chip } from '../../../components/layout/ModulePage';
import { formatGnf } from '../../../utils/money';
import { listInvoices } from '../api';
import {
  API_PAGE_SIZE,
  fetchAllPages,
  fetchFirstPage,
  fetchRemainingPages,
  hasMoreThanFirstPage,
  useListWindow,
} from '../lib/pagination';
import {
  DOC_STATUS_META,
  docTypeIcon,
  documentStatusLabel,
  documentTypeLabel,
  exportDocumentsCsv,
  formatDocumentDate,
  paymentMethodMeta,
} from '../lib/documents';
import { INPUT_CLASS, ListPaginationFooter, Pill } from '../components/common';

const TYPE_FILTERS = [
  { key: 'all', label: 'Tous' },
  { key: 'receipt', label: 'Reçus' },
  { key: 'invoice', label: 'Factures' },
  { key: 'proforma', label: 'Proformas' },
  { key: 'delivery_note', label: 'Bons de livraison' },
];

const STATUS_FILTERS = [
  { key: 'all', label: 'Tous' },
  { key: 'issued', label: 'Non payé' },
  { key: 'partially_paid', label: 'Acompte' },
  { key: 'paid', label: 'Payé' },
  { key: 'draft', label: 'Devis' },
  { key: 'cancelled', label: 'Annulé' },
];

function getDocCreationDate(doc) {
  return doc?.created_at || doc?.issue_date || null;
}
function getMonthKey(doc) {
  const raw = getDocCreationDate(doc);
  return raw ? String(raw).slice(0, 7) : null;
}
function getDateKey(doc) {
  const raw = getDocCreationDate(doc);
  return raw ? String(raw).slice(0, 10) : null;
}
function formatMonthLabel(monthKey) {
  if (!monthKey) return '';
  const [year, month] = monthKey.split('-');
  return new Date(Number(year), Number(month) - 1, 1).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
}

function StatCard({ label, value, accent = '#0d1b2a' }) {
  return (
    <div className="bg-white border border-border rounded-2xl p-3 min-w-0">
      <p className="text-xs text-muted truncate">{label}</p>
      <p className="text-base sm:text-lg font-bold truncate mt-1" style={{ color: accent }} title={value}>
        {value}
      </p>
    </div>
  );
}

function DocCard({ item, onOpen }) {
  const meta = DOC_STATUS_META[item.status] || DOC_STATUS_META.issued;
  const isProforma = item.document_type === 'proforma';
  const isDeliveryNote = item.document_type === 'delivery_note';
  const isCancelled = item.status === 'cancelled';
  const pm = item.payment_method ? paymentMethodMeta(item.payment_method) : null;
  const remaining = Number(item.remaining_amount);

  return (
    <button
      type="button"
      onClick={() => onOpen(item)}
      className={`w-full text-left bg-white border border-border rounded-2xl p-4 hover:shadow-md transition cursor-pointer ${
        isCancelled ? 'opacity-80' : ''
      }`}
    >
      <div className="flex items-start gap-3">
        <span className="size-9 rounded-xl bg-light-gray flex items-center justify-center flex-shrink-0">
          {docTypeIcon(item)}
        </span>
        <div className="flex-1 min-w-0">
          <p className={`font-semibold text-navy truncate ${isCancelled ? 'line-through text-muted' : ''}`}>{item.number}</p>
          <p className="text-xs text-muted">{documentTypeLabel(item)}</p>
        </div>
        <Pill label={documentStatusLabel(item)} color={meta.color} bg={meta.bg} />
      </div>

      {isCancelled ? (
        <p className="mt-2 text-xs text-danger bg-danger-bg-soft rounded-lg px-2 py-1">
          🚫 Ce document a été annulé et exclu des totaux
        </p>
      ) : null}

      <div className={`mt-3 flex flex-wrap justify-between gap-3 ${isCancelled ? 'opacity-50' : ''}`}>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-navy truncate">{item.customer_name || 'Sans client'}</p>
          <p className="text-xs text-muted">{formatDocumentDate(item.issue_date || item.created_at)}</p>
          <p className="text-xs text-muted mt-1">
            {isProforma
              ? "Devis sans impact comptable tant qu'il n'est pas converti."
              : isDeliveryNote
                ? 'Pièce de livraison liée à la vente, sans impact comptable.'
                : "Document comptable vendeur enregistré dans l'historique."}
          </p>
        </div>
        <div className="text-right">
          <p className={`font-bold text-navy ${isCancelled ? 'line-through' : ''}`}>{formatGnf(item.total_amount)}</p>
          <p className={`text-xs ${remaining > 0 && !isCancelled ? 'text-danger font-semibold' : 'text-muted'}`}>
            Reste : {formatGnf(item.remaining_amount)}
          </p>
          <p className="text-xs text-muted">Payé : {formatGnf(item.paid_amount)}</p>
        </div>
      </div>

      {pm && !isCancelled ? (
        <div className="mt-2">
          <Pill label={`${pm.icon} ${pm.label}`} color={pm.color} bg={`${pm.color}22`} />
        </div>
      ) : null}
    </button>
  );
}

function Facturation({ shop }) {
  const navigate = useNavigate();
  const shopId = shop.id;

  const [docs, setDocs] = useState([]);
  // Bons de livraison : exclus des listes génériques côté serveur, chargés à part.
  const [deliveryNotes, setDeliveryNotes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadProgress, setLoadProgress] = useState(null);
  const [error, setError] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [monthFilter, setMonthFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('');
  const [search, setSearch] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const params = { page_size: API_PAGE_SIZE, shop_id: shopId };
    try {
      const fetchPage = (page) => listInvoices({ ...params, page });
      const first = await fetchFirstPage(fetchPage);
      setDocs(first.results);
      setLoading(false);
      setLoadProgress(hasMoreThanFirstPage(first) ? { loaded: first.results.length, total: first.total } : null);
      const [allDocs, deliveryAll] = await Promise.all([
        hasMoreThanFirstPage(first)
          ? fetchRemainingPages(fetchPage, first, (loaded, total) =>
              setLoadProgress(loaded < total ? { loaded, total } : null)
            )
          : Promise.resolve(first.results),
        fetchAllPages((page) => listInvoices({ ...params, page, document_type: 'delivery_note' })),
      ]);
      setDocs(allDocs);
      setDeliveryNotes(deliveryAll);
    } catch (e) {
      setError(e?.message || 'Erreur de chargement de la facturation.');
    } finally {
      setLoading(false);
      setLoadProgress(null);
    }
  }, [shopId]);

  useEffect(() => {
    load();
  }, [load]);

  const monthOptions = useMemo(() => {
    const seen = new Set();
    docs.forEach((doc) => {
      const k = getMonthKey(doc);
      if (k) seen.add(k);
    });
    return Array.from(seen)
      .sort((a, b) => (a < b ? 1 : -1))
      .map((k) => ({ key: k, label: formatMonthLabel(k) }));
  }, [docs]);

  const filtered = useMemo(() => {
    let list = typeFilter === 'delivery_note' ? deliveryNotes : docs;
    if (typeFilter !== 'all' && typeFilter !== 'delivery_note') list = list.filter((d) => d.document_type === typeFilter);
    if (statusFilter !== 'all') list = list.filter((d) => d.status === statusFilter);
    if (monthFilter !== 'all') list = list.filter((d) => getMonthKey(d) === monthFilter);
    if (dateFilter) list = list.filter((d) => getDateKey(d) === dateFilter);
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter(
        (d) =>
          d.number?.toLowerCase().includes(q) ||
          d.customer_name?.toLowerCase().includes(q) ||
          documentTypeLabel(d).toLowerCase().includes(q)
      );
    }
    return list;
  }, [dateFilter, deliveryNotes, docs, monthFilter, search, statusFilter, typeFilter]);

  const listWindow = useListWindow(filtered, [typeFilter, statusFilter, monthFilter, dateFilter, search, shopId]);

  const stats = useMemo(() => {
    // BL et proformas exclus de la comptabilité.
    const revenueDocs = docs.filter(
      (d) => d.document_type !== 'proforma' && d.document_type !== 'delivery_note' && d.status !== 'cancelled'
    );
    return {
      total: docs.filter((d) => d.document_type !== 'delivery_note').length,
      proformas: docs.filter((d) => d.document_type === 'proforma').length,
      outstanding: revenueDocs.reduce((s, d) => s + Number(d.remaining_amount || 0), 0),
      paid: revenueDocs.reduce((s, d) => s + Number(d.paid_amount || 0), 0),
    };
  }, [docs]);

  return (
    <>
      <PageHeader
        title="Facturation"
        subtitle={shop.name || 'Reçus, factures, devis et exports'}
        actions={
          <>
            <AppButton
              label="Exporter CSV"
              variant="secondary"
              size="sm"
              disabled={!filtered.length}
              onPress={() => exportDocumentsCsv(filtered)}
            />
            <AppButton label="+ Nouvelle facture" size="sm" onPress={() => navigate('/facturation/nouvelle')} />
          </>
        }
      />

      <div className="mb-4">
        <input
          className={INPUT_CLASS}
          type="search"
          placeholder="🔍 Numéro, client, type…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        <StatCard label="Documents" value={String(stats.total)} />
        <StatCard label="Devis" value={String(stats.proformas)} accent="#7C3AED" />
        <StatCard label="À encaisser" value={formatGnf(stats.outstanding)} accent="#dc2626" />
        <StatCard label="Déjà payé" value={formatGnf(stats.paid)} accent="#16a34a" />
      </div>

      <div className="bg-white border border-border rounded-2xl p-4 mb-4 flex flex-col gap-3">
        <div>
          <p className="text-xs font-semibold text-muted mb-2">Type de document</p>
          <div className="flex flex-wrap gap-2">
            {TYPE_FILTERS.map((f) => (
              <Chip key={f.key} active={typeFilter === f.key} onClick={() => setTypeFilter(f.key)}>
                {f.label}
              </Chip>
            ))}
          </div>
        </div>
        <div>
          <p className="text-xs font-semibold text-muted mb-2">Statut</p>
          <div className="flex flex-wrap gap-2">
            {STATUS_FILTERS.map((f) => (
              <Chip key={f.key} active={statusFilter === f.key} onClick={() => setStatusFilter(f.key)}>
                {f.label}
              </Chip>
            ))}
          </div>
        </div>
        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <p className="text-xs font-semibold text-muted mb-2">Mois de création</p>
            <select className={INPUT_CLASS} value={monthFilter} onChange={(e) => setMonthFilter(e.target.value)}>
              <option value="all">Tous les mois</option>
              {monthOptions.map((m) => (
                <option key={m.key} value={m.key}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <p className="text-xs font-semibold text-muted mb-2">Date de création</p>
            <div className="flex gap-2">
              <input
                type="date"
                className={INPUT_CLASS}
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
              />
              {dateFilter ? (
                <button
                  type="button"
                  onClick={() => setDateFilter('')}
                  className="px-3 rounded-xl border border-border text-muted hover:text-navy cursor-pointer"
                  aria-label="Effacer la date"
                >
                  ✕
                </button>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      <p className="text-sm text-muted mb-3">
        {filtered.length} document{filtered.length > 1 ? 's' : ''} affiché{filtered.length > 1 ? 's' : ''}
      </p>

      {!listWindow.visibleItems.length ? (
        <div className="bg-white border border-border rounded-2xl p-8 text-center">
          <p className="text-3xl">{loading ? '⏳' : search.trim() ? '🔎' : '📄'}</p>
          <p className="font-semibold text-navy mt-2">
            {loading ? 'Chargement…' : search.trim() ? 'Aucun document trouvé' : 'Aucun document pour le moment'}
          </p>
          <p className="text-sm text-muted mt-1">
            {search.trim()
              ? 'Essayez un autre numéro, client ou type de document.'
              : 'Créez un reçu, une facture ou un proforma pour démarrer votre facturation.'}
          </p>
          {error ? (
            <p className="text-sm text-danger mt-3">
              {error}{' '}
              <button type="button" onClick={load} className="font-semibold text-emerald cursor-pointer">
                Réessayer
              </button>
            </p>
          ) : null}
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-3">
          {listWindow.visibleItems.map((item) => (
            <DocCard key={String(item.id)} item={item} onOpen={(d) => navigate(`/facturation/${d.id}`)} />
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
        noun="documents"
      />
    </>
  );
}

export function FacturationPage() {
  return <ModulePage wide>{(shop) => <Facturation shop={shop} />}</ModulePage>;
}
