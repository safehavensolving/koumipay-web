/**
 * Clients (KOUMI PAI `CustomersScreen`) — pagination serveur (100 par page,
 * « Voir plus »), chiffres de toute la boutique, filtres solde / catégorie,
 * solde SMS en en-tête (Master 1 §3.1) et envoi groupé.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiError, extractPagedResults } from '../../api/client';
import { AppButton, AppModal } from '../../components/ui';
import { ModulePage, PageHeader, Spinner, CenterMessage } from '../../components/layout/ModulePage';
import { formatGnf } from '../../utils/money';
import {
  API_PAGE_SIZE,
  createCustomerCategory,
  getCustomerStats,
  isSmsCreditsError,
  listCustomerCategories,
  listCustomers,
  sendBulkCustomerSms,
} from './api';
import { ChipButton, INPUT_CLASS, ListFooter, SearchBar, SmsComposer, StatCard } from './components';
import { useAlert, useSmsInsufficientAlert } from './useAlert';
import { BALANCE_FILTERS, categoryName, initialOf, unwrap, unwrapList, useDebounced } from './helpers';
import { useSmsAccount } from './useSmsAccount';

function CustomerRow({ item, selectMode, selected, onClick }) {
  const hasBalance = Number(item.balance) > 0;
  const hasPhone = Boolean(item.phone);
  const disabled = selectMode && !hasPhone;
  return (
    <button
      type="button"
      onClick={disabled ? undefined : onClick}
      disabled={disabled}
      className={`w-full flex items-center gap-3 bg-white border rounded-2xl p-3.5 text-left transition ${
        selected ? 'border-emerald bg-success-bg/40' : 'border-border'
      } ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:shadow-md'}`}
    >
      {selectMode ? (
        <span
          className={`size-5 rounded-md border-2 flex items-center justify-center text-[11px] text-white flex-shrink-0 ${
            selected ? 'bg-emerald border-emerald' : 'border-border'
          }`}
        >
          {selected ? '✓' : ''}
        </span>
      ) : null}
      <span className="size-10 rounded-full bg-success-bg text-emerald font-bold flex items-center justify-center flex-shrink-0">
        {initialOf(item.name)}
      </span>
      <span className="flex-1 min-w-0">
        <span className="block text-[15px] font-semibold text-navy truncate">{item.name}</span>
        {item.phone ? (
          <span className="block text-xs text-muted">{item.phone}</span>
        ) : selectMode ? (
          <span className="block text-xs text-danger">Pas de numéro</span>
        ) : null}
        {!selectMode ? (
          <span className="block text-xs text-muted">{hasBalance ? 'Le client doit encore' : 'Client à jour'}</span>
        ) : null}
      </span>
      <span className={`text-sm font-bold flex-shrink-0 ${hasBalance ? 'text-danger' : 'text-emerald'}`}>
        {formatGnf(item.balance)}
      </span>
      {!selectMode ? <span className="text-muted">›</span> : null}
    </button>
  );
}

function Customers({ shop }) {
  const navigate = useNavigate();
  const dialog = useAlert();
  const showSmsInsufficient = useSmsInsufficientAlert(dialog.show);

  const [customers, setCustomers] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [nextPage, setNextPage] = useState(null);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const loadingMoreRef = useRef(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounced(search);
  const [balanceFilter, setBalanceFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [categories, setCategories] = useState([]);
  const [showCatManager, setShowCatManager] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [savingCat, setSavingCat] = useState(false);

  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [showSmsModal, setShowSmsModal] = useState(false);
  const [smsCategoryFilter, setSmsCategoryFilter] = useState('');
  const [smsMessage, setSmsMessage] = useState('');
  const [sendingSms, setSendingSms] = useState(false);

  const { account: smsAccount, refresh: refreshSmsAccount } = useSmsAccount();
  const smsBalance = Number(smsAccount?.balance ?? 0);
  const smsEmpty = Boolean(smsAccount) && smsBalance <= 0;

  const loadCategories = useCallback(async () => {
    try {
      setCategories(unwrapList(await listCustomerCategories()));
    } catch {
      // Les catégories restent celles déjà connues.
    }
  }, []);

  useEffect(() => {
    loadCategories();
  }, [loadCategories]);

  const filtres = useMemo(
    () => ({
      ...(debouncedSearch.trim() ? { search: debouncedSearch.trim() } : {}),
      ...(balanceFilter !== 'all' ? { balance_filter: balanceFilter } : {}),
      ...(categoryFilter ? { category: categoryFilter } : {}),
    }),
    [balanceFilter, categoryFilter, debouncedSearch]
  );

  // Chiffres de toute la boutique : indépendants des filtres et de la pagination.
  const loadStats = useCallback(async () => {
    try {
      setStats(unwrap(await getCustomerStats()) ?? null);
    } catch {
      // Dernière valeur connue conservée.
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const json = await listCustomers({ ...filtres, page: 1, page_size: API_PAGE_SIZE });
      const { results, count, next } = extractPagedResults(json);
      setCustomers(results || []);
      setTotalCount(typeof count === 'number' ? count : (results || []).length);
      setNextPage(next ? 2 : null);
    } catch (e) {
      setCustomers([]);
      setTotalCount(0);
      setNextPage(null);
      setError(e instanceof ApiError ? e.message : 'Impossible de charger les clients.');
    } finally {
      setLoading(false);
    }
  }, [filtres]);

  const loadMore = useCallback(async () => {
    if (nextPage == null || loadingMoreRef.current) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const json = await listCustomers({ ...filtres, page: nextPage, page_size: API_PAGE_SIZE });
      const { results, count, next } = extractPagedResults(json);
      setCustomers((prev) => {
        const known = new Set(prev.map((c) => String(c.id)));
        const fresh = (results || []).filter((c) => !known.has(String(c.id)));
        return fresh.length ? [...prev, ...fresh] : prev;
      });
      if (typeof count === 'number') setTotalCount(count);
      setNextPage(next ? nextPage + 1 : null);
    } catch {
      setNextPage(null);
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [filtres, nextPage]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  const globalTotal = stats?.total ?? totalCount;
  const dueCount = stats?.due_count ?? 0;
  const settledCount = stats?.settled_count ?? 0;
  const totalDue = Number(stats?.total_due ?? 0);
  const customersWithPhone = useMemo(() => customers.filter((c) => c.phone), [customers]);

  async function handleCreateCategory() {
    const name = newCatName.trim();
    if (!name) return;
    setSavingCat(true);
    try {
      await createCustomerCategory(name);
      setNewCatName('');
      await loadCategories();
    } catch {
      setCategories((prev) => [...prev, { name, count: 0 }]);
      setNewCatName('');
    } finally {
      setSavingCat(false);
    }
  }

  function toggleSelectMode() {
    setSelectMode((v) => !v);
    setSelectedIds(new Set());
  }

  function toggleSelect(id) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleBulkSms() {
    if (!smsMessage.trim()) {
      dialog.show('Message vide', "Saisissez un message avant d'envoyer.");
      return;
    }
    setSendingSms(true);
    try {
      const data = unwrap(await sendBulkCustomerSms([...selectedIds], smsMessage.trim()));
      const sent = data?.sent_count ?? 0;
      const failed = data?.failed ?? [];
      setShowSmsModal(false);
      setSmsMessage('');
      setSelectMode(false);
      setSelectedIds(new Set());
      refreshSmsAccount();
      const insufficient = failed.filter((f) => f.reason === 'insufficient_credits').length;
      const otherFailed = failed.length - insufficient;
      const failMsg = otherFailed > 0 ? `\n${otherFailed} échec(s).` : '';
      const creditMsg = insufficient > 0 ? `\n${insufficient} client(s) non prévenu(s) : solde SMS épuisé.` : '';
      const balanceMsg = data?.sms_balance != null ? `\nSolde restant : ${data.sms_balance} SMS.` : '';
      dialog.show(
        'SMS envoyés',
        `${sent} message(s) envoyé(s) avec succès.${failMsg}${creditMsg}${balanceMsg}`,
        insufficient > 0
          ? [
              { label: 'Recharger', onPress: () => navigate('/sms/recharge') },
              { label: 'OK', variant: 'ghost' },
            ]
          : undefined
      );
    } catch (e) {
      if (isSmsCreditsError(e)) {
        setShowSmsModal(false);
        refreshSmsAccount();
        showSmsInsufficient();
        return;
      }
      dialog.show('Erreur', e instanceof ApiError ? e.message : "Impossible d'envoyer les SMS.");
    } finally {
      setSendingSms(false);
    }
  }

  const headerActions = (
    <>
      <AppButton
        label={selectMode ? 'Terminer' : 'SMS groupé'}
        icon={<span>💬</span>}
        variant={selectMode ? 'primary' : 'ghost'}
        size="sm"
        onPress={toggleSelectMode}
      />
      {!selectMode ? (
        <>
          <AppButton label="Catégories" icon={<span>🏷️</span>} variant="ghost" size="sm" onPress={() => setShowCatManager(true)} />
          <AppButton label="Importer" icon={<span>⬆️</span>} variant="ghost" size="sm" onPress={() => navigate('/customers/import')} />
          <AppButton label="Ajouter un client" icon={<span>＋</span>} size="sm" onPress={() => navigate('/customers/nouveau')} />
        </>
      ) : null}
    </>
  );

  return (
    <>
      <PageHeader title="Clients" subtitle={shop.name} actions={headerActions} />

      <div className="grid gap-3 lg:grid-cols-[1.4fr_1fr] mb-4">
        <div className="bg-navy rounded-2xl p-5 text-white">
          <p className="text-xs text-white/70">Montant restant à encaisser</p>
          <p className="text-3xl font-bold mt-1 break-words">{formatGnf(totalDue)}</p>
          <p className="text-xs text-white/70 mt-1">
            {globalTotal} client{globalTotal > 1 ? 's' : ''} suivi{globalTotal > 1 ? 's' : ''}
          </p>
          <div className="flex flex-wrap items-center gap-2 mt-4 pt-3 border-t border-white/15">
            <span className="text-sm text-[#A7F3D0] flex-1 min-w-0">
              💬{' '}
              {smsAccount ? `Solde SMS : ${smsBalance} SMS restant${smsBalance > 1 ? 's' : ''}` : 'Solde SMS : …'}
            </span>
            <button
              type="button"
              onClick={() => navigate('/sms/recharge')}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold text-white cursor-pointer ${
                smsAccount?.is_low ? 'bg-danger hover:bg-danger/90' : 'bg-emerald hover:bg-emerald/90'
              }`}
            >
              ＋ Recharger mes SMS
            </button>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          <StatCard icon="👥" label="Clients" value={String(globalTotal)} />
          <StatCard icon="⏰" label="À relancer" value={String(dueCount)} tone="danger" />
          <StatCard icon="✅" label="À jour" value={String(settledCount)} />
        </div>
      </div>

      <SearchBar value={search} onChange={setSearch} onEnter={load} placeholder="Rechercher client" className="mb-3" />

      <div className="flex gap-2 overflow-x-auto pb-2 mb-2">
        {BALANCE_FILTERS.map((f) => (
          <ChipButton key={f.key} active={balanceFilter === f.key} onClick={() => setBalanceFilter(f.key)}>
            {f.label}
          </ChipButton>
        ))}
        {categories.length > 0 ? (
          <>
            <span className="w-px bg-border mx-1 flex-shrink-0" />
            <ChipButton activeTone="purple" active={!categoryFilter} onClick={() => setCategoryFilter('')}>
              Toutes catégories
            </ChipButton>
            {categories.map((cat) => {
              const name = categoryName(cat);
              const active = categoryFilter === name;
              return (
                <ChipButton
                  key={name}
                  activeTone="purple"
                  active={active}
                  onClick={() => setCategoryFilter(active ? '' : name)}
                >
                  {name}
                </ChipButton>
              );
            })}
          </>
        ) : null}
      </div>

      <div className="flex items-center justify-between gap-3 mb-3">
        <p className="text-sm text-muted">
          {totalCount} résultat{totalCount > 1 ? 's' : ''}
        </p>
        {selectMode ? (
          <button
            type="button"
            onClick={() => setSelectedIds(new Set(customersWithPhone.map((c) => c.id)))}
            className="text-sm font-semibold text-emerald cursor-pointer"
          >
            Tout sélectionner ({customersWithPhone.length})
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              load();
              loadStats();
            }}
            className="text-sm font-semibold text-emerald cursor-pointer"
          >
            Rafraîchir
          </button>
        )}
      </div>

      {selectMode ? (
        <div className="sticky top-2 z-10 flex flex-wrap items-center gap-2 bg-white border border-emerald rounded-2xl p-3 mb-3 shadow-sm">
          <p className="text-sm font-semibold text-navy flex-1 min-w-0">
            {selectedIds.size} client{selectedIds.size > 1 ? 's' : ''} sélectionné{selectedIds.size > 1 ? 's' : ''}
          </p>
          <AppButton
            label={smsEmpty ? 'Solde insuffisant — Recharger' : 'Envoyer SMS'}
            icon={<span>📤</span>}
            size="sm"
            disabled={selectedIds.size === 0 || smsEmpty}
            onPress={() => {
              setSmsCategoryFilter('');
              setShowSmsModal(true);
            }}
          />
          {smsEmpty ? (
            <AppButton label="Recharger" size="sm" variant="secondary" onPress={() => navigate('/sms/recharge')} />
          ) : null}
        </div>
      ) : null}

      {loading ? (
        <Spinner />
      ) : !customers.length ? (
        <CenterMessage
          title="Aucun client trouvé"
          message={error || "Ajoutez un client manuellement ou laissez-le se créer automatiquement lors d'une vente."}
          action={
            error ? (
              <AppButton label="Réessayer" variant="secondary" size="sm" onPress={load} />
            ) : null
          }
        />
      ) : (
        <div className="grid gap-2 md:grid-cols-2">
          {customers.map((item) => (
            <CustomerRow
              key={item.id}
              item={item}
              selectMode={selectMode}
              selected={selectedIds.has(item.id)}
              onClick={() => (selectMode ? toggleSelect(item.id) : navigate(`/customers/${item.id}`))}
            />
          ))}
        </div>
      )}

      <ListFooter
        loading={loading}
        progress={loadingMore ? { loaded: customers.length, total: totalCount } : null}
        hasMore={nextPage != null}
        loadingMore={loadingMore}
        remaining={Math.max(0, totalCount - customers.length)}
        total={customers.length}
        onShowMore={loadMore}
        noun="clients"
      />

      {/* SMS groupé */}
      <AppModal visible={showSmsModal} onClose={() => setShowSmsModal(false)} title="Envoyer un SMS groupé" scrollable>
        <p className="text-sm text-muted mb-3">
          {selectedIds.size} destinataire{selectedIds.size > 1 ? 's' : ''}
        </p>
        {categories.length > 0 ? (
          <div className="flex gap-2 overflow-x-auto pb-2 mb-3">
            <ChipButton active={!smsCategoryFilter} onClick={() => setSmsCategoryFilter('')}>
              Tous
            </ChipButton>
            {categories.map((cat) => {
              const name = categoryName(cat);
              const active = smsCategoryFilter === name;
              return (
                <ChipButton
                  key={name}
                  active={active}
                  onClick={() => {
                    const next = active ? '' : name;
                    setSmsCategoryFilter(next);
                    if (next) {
                      setSelectedIds(new Set(customers.filter((c) => c.category === next && c.phone).map((c) => c.id)));
                    }
                  }}
                >
                  {name}
                </ChipButton>
              );
            })}
          </div>
        ) : null}
        <SmsComposer
          shopName={shop.name}
          value={smsMessage}
          onChange={setSmsMessage}
          placeholder="Votre message ici…"
          autoFocus
        />
        <div className="flex gap-2 mt-4">
          <AppButton label="Annuler" variant="ghost" className="flex-1" onPress={() => setShowSmsModal(false)} />
          <AppButton
            label={sendingSms ? 'Envoi…' : 'Envoyer'}
            icon={<span>📤</span>}
            className="flex-1"
            loading={sendingSms}
            disabled={!smsMessage.trim() || selectedIds.size === 0}
            onPress={handleBulkSms}
          />
        </div>
      </AppModal>

      {/* Gestionnaire de catégories */}
      <AppModal visible={showCatManager} onClose={() => setShowCatManager(false)} title="Catégories clients" scrollable>
        <p className="text-sm text-muted mb-3">
          {categories.length} catégorie{categories.length > 1 ? 's' : ''}
        </p>
        <div className="flex flex-col gap-1.5 max-h-64 overflow-y-auto">
          {categories.length === 0 ? (
            <p className="text-sm text-muted">Aucune catégorie créée.</p>
          ) : (
            categories.map((cat) => {
              const name = categoryName(cat);
              const count = typeof cat === 'object' ? cat.count : null;
              return (
                <div key={name} className="flex items-center gap-3 rounded-xl bg-light-gray px-3 py-2.5">
                  <span>🏷️</span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-semibold text-navy truncate">{name}</span>
                    {count != null ? (
                      <span className="block text-xs text-muted">
                        {count} client{count > 1 ? 's' : ''}
                      </span>
                    ) : null}
                  </span>
                </div>
              );
            })
          )}
        </div>
        <div className="flex gap-2 mt-4">
          <input
            className={INPUT_CLASS}
            value={newCatName}
            onChange={(e) => setNewCatName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleCreateCategory();
            }}
            placeholder="Nouvelle catégorie…"
          />
          <AppButton label="Créer" loading={savingCat} disabled={!newCatName.trim()} onPress={handleCreateCategory} />
        </div>
        <AppButton label="Fermer" variant="ghost" className="w-full mt-3" onPress={() => setShowCatManager(false)} />
      </AppModal>

      {dialog.node}
    </>
  );
}

export function CustomersPage() {
  return <ModulePage wide>{(shop) => <Customers shop={shop} />}</ModulePage>;
}
