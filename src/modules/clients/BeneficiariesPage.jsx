/**
 * Bénéficiaires (KOUMI PAI `BeneficiariesScreen`) — toutes les pages suivies
 * (100 par page, première affichée tout de suite), filtre catégorie local,
 * fenêtre de 20 lignes + « Voir plus ».
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { AppButton } from '../../components/ui';
import { CenterMessage, ModulePage, PageHeader, Spinner } from '../../components/layout/ModulePage';
import { formatGnf } from '../../utils/money';
import { API_PAGE_SIZE, listBeneficiaries, listBeneficiaryCategories } from './api';
import { CatBadge, ChipButton, ListFooter, SearchBar, StatCard } from './components';
import {
  BALANCE_FILTERS,
  DEFAULT_CAT_COLOR,
  extractPage,
  fetchRemainingPages,
  iconEmoji,
  tint,
  unwrapList,
  useDebounced,
  useListWindow,
} from './helpers';

function BeneficiaryRow({ item, onClick }) {
  const hasBalance = Number(item.balance) > 0;
  const cat = item.category;
  const color = cat?.color || DEFAULT_CAT_COLOR;
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full flex items-center gap-3 bg-white border border-border rounded-2xl p-3.5 text-left cursor-pointer hover:shadow-md transition"
    >
      <span
        className="size-11 rounded-full flex items-center justify-center text-xl flex-shrink-0"
        style={{ backgroundColor: tint(color) }}
      >
        {iconEmoji(cat?.icon, '💰')}
      </span>
      <span className="flex-1 min-w-0 flex flex-col items-start gap-0.5">
        <span className="block w-full text-[15px] font-semibold text-navy truncate">{item.name}</span>
        {cat ? <CatBadge cat={cat} /> : null}
        {item.phone ? <span className="text-xs text-muted">{item.phone}</span> : null}
      </span>
      <span className={`text-sm font-bold flex-shrink-0 ${hasBalance ? 'text-danger' : 'text-emerald'}`}>
        {formatGnf(item.balance)}
      </span>
      <span className="text-muted">›</span>
    </button>
  );
}

function Beneficiaries({ shop }) {
  const navigate = useNavigate();
  const [rows, setRows] = useState([]);
  const [loadProgress, setLoadProgress] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounced(search);
  const [balanceFilter, setBalanceFilter] = useState('all');
  const [categories, setCategories] = useState([]);
  const [categoryFilter, setCategoryFilter] = useState('all');

  useEffect(() => {
    listBeneficiaryCategories()
      .then((j) => setCategories(unwrapList(j)))
      .catch(() => {});
  }, []);

  // Seule la dernière requête écrit la liste (filtres changés entre-temps).
  const requestRef = useRef(0);

  const load = useCallback(async () => {
    const requestId = ++requestRef.current;
    const isCurrent = () => requestId === requestRef.current;
    setLoading(true);
    setError('');
    try {
      const params = {
        page_size: API_PAGE_SIZE,
        ...(debouncedSearch.trim() ? { search: debouncedSearch.trim() } : {}),
        ...(balanceFilter !== 'all' ? { balance_filter: balanceFilter } : {}),
      };
      const fetchPage = (page) => listBeneficiaries({ ...params, page });
      const first = extractPage(await fetchPage(1));
      if (!isCurrent()) return;
      setRows(first.results);
      setLoading(false);
      setLoadProgress(first.next ? { loaded: first.results.length, total: first.total } : null);
      if (first.next) {
        const all = await fetchRemainingPages(fetchPage, first, (loaded, total) => {
          if (isCurrent()) setLoadProgress(loaded < total ? { loaded, total } : null);
        });
        if (isCurrent()) setRows(all);
      }
    } catch (e) {
      if (!isCurrent()) return;
      setRows([]);
      setError(e instanceof ApiError ? e.message : 'Impossible de charger les bénéficiaires.');
    } finally {
      if (isCurrent()) {
        setLoading(false);
        setLoadProgress(null);
      }
    }
  }, [balanceFilter, debouncedSearch]);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(
    () => (categoryFilter === 'all' ? rows : rows.filter((r) => r.category?.id === categoryFilter)),
    [rows, categoryFilter]
  );
  const listWindow = useListWindow(filtered, [categoryFilter, balanceFilter, debouncedSearch]);
  const pendingCount = useMemo(() => filtered.filter((r) => Number(r.balance) > 0).length, [filtered]);
  const clearedCount = filtered.length - pendingCount;
  const totalDue = useMemo(() => filtered.reduce((s, r) => s + Number(r.balance || 0), 0), [filtered]);

  return (
    <>
      <PageHeader
        title="Bénéficiaires"
        subtitle={shop.name}
        actions={
          <>
            <AppButton label="Catégories" icon={<span>🏷️</span>} variant="ghost" size="sm" onPress={() => navigate('/beneficiaries/categories')} />
            <AppButton label="Ajouter un bénéficiaire" icon={<span>＋</span>} size="sm" onPress={() => navigate('/beneficiaries/nouveau')} />
          </>
        }
      />

      <div className="grid gap-3 lg:grid-cols-[1.4fr_1fr] mb-4">
        <div className="bg-navy rounded-2xl p-5 text-white">
          <p className="text-xs text-white/70">Montant restant à payer</p>
          <p className="text-3xl font-bold mt-1 break-words">{formatGnf(totalDue)}</p>
          <p className="text-xs text-white/70 mt-1">
            {filtered.length} bénéficiaire{filtered.length > 1 ? 's' : ''} suivi{filtered.length > 1 ? 's' : ''}
          </p>
        </div>
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          <StatCard label="Bénéficiaires" value={String(filtered.length)} />
          <StatCard label="À payer" value={String(pendingCount)} />
          <StatCard label="Soldés" value={String(clearedCount)} />
        </div>
      </div>

      <SearchBar value={search} onChange={setSearch} onEnter={load} placeholder="Rechercher bénéficiaire" className="mb-3" />

      <div className="flex gap-2 overflow-x-auto pb-2 mb-1">
        {BALANCE_FILTERS.map((f) => (
          <ChipButton key={f.key} active={balanceFilter === f.key} onClick={() => setBalanceFilter(f.key)}>
            {f.label}
          </ChipButton>
        ))}
      </div>
      {categories.length > 0 ? (
        <div className="flex gap-2 overflow-x-auto pb-2 mb-1">
          <ChipButton active={categoryFilter === 'all'} onClick={() => setCategoryFilter('all')}>
            Toutes catégories
          </ChipButton>
          {categories.map((cat) => {
            const active = categoryFilter === cat.id;
            const color = cat.color || DEFAULT_CAT_COLOR;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategoryFilter(active ? 'all' : cat.id)}
                style={active ? { backgroundColor: tint(color), borderColor: color, color } : undefined}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap flex-shrink-0 px-3.5 py-2 rounded-full text-[13px] font-medium border cursor-pointer ${
                  active ? '' : 'bg-white border-border text-navy hover:bg-light-gray'
                }`}
              >
                <span>{iconEmoji(cat.icon)}</span>
                {cat.name}
              </button>
            );
          })}
        </div>
      ) : null}

      <div className="flex items-center justify-between gap-3 my-2">
        <p className="text-sm text-muted">
          {filtered.length} résultat{filtered.length > 1 ? 's' : ''}
        </p>
        <button type="button" onClick={load} className="text-sm font-semibold text-emerald cursor-pointer">
          Rafraîchir
        </button>
      </div>

      {loading ? (
        <Spinner />
      ) : !filtered.length ? (
        <CenterMessage
          title="Aucun bénéficiaire trouvé"
          message={error || 'Ajoutez un bénéficiaire manuellement ou laissez-le se créer automatiquement depuis une dépense.'}
        />
      ) : (
        <div className="grid gap-2 md:grid-cols-2">
          {listWindow.visibleItems.map((item) => (
            <BeneficiaryRow key={item.id} item={item} onClick={() => navigate(`/beneficiaries/${item.id}`)} />
          ))}
        </div>
      )}

      <ListFooter
        loading={loading}
        progress={loadProgress}
        hasMore={listWindow.hasMore}
        remaining={listWindow.remaining}
        total={listWindow.total}
        onShowMore={listWindow.showMore}
        noun="bénéficiaires"
      />
    </>
  );
}

export function BeneficiariesPage() {
  return <ModulePage wide>{(shop) => <Beneficiaries shop={shop} />}</ModulePage>;
}
