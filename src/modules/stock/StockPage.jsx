/**
 * Gestion du stock (portage de StockScreen mobile, Master 1 §2.2) : liste
 * paginée côté serveur par 20 (« Voir plus » et chargement au défilement),
 * recherche nom / code-barres, rayon, statut Rupture / Stock bas, produits
 * stockables ou services ; totaux de `GET /inventory/summary/` sur tout le stock.
 *
 * Code-barres : une douchette tape directement dans la recherche ; le bouton ▥
 * (produits stockables, comme le mobile) ouvre « Scanner pour rechercher » à
 * la caméra — le code lu devient la recherche, « Voir le résultat » referme.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AppButton } from '../../components/ui';
import { CodeScannerModal } from '../../components/scanner/CodeScannerModal';
import { Chip, PageHeader, Spinner, CenterMessage } from '../../components/layout/ModulePage';
import { ApiError, extractPagedResults } from '../../api/client';
import { listProductCategories } from '../../api/partnerDomain';
import { formatGnf } from '../../utils/money';
import { getInventorySummary, listInventoryProducts } from './api';
import { ExportModal } from './ExportModal';
import { ErrorBox, ListFooter, OccupancyBadge, SearchField, StatusPill } from './shared';
import { fmtQty, stockStatus } from './stockUtils';

const PAGE_SIZE = 20;
const SEARCH_DEBOUNCE_MS = 300;

const STATUS_FILTERS = [
  { key: 'all', label: 'Tous' },
  { key: 'low', label: 'Stock bas' },
  { key: 'rupture', label: 'Rupture' },
];

const OFFER_TYPES = [
  { key: 'stockable', label: 'Produits stockables', icon: '📦' },
  { key: 'service', label: 'Services / non stockables', icon: '💼' },
];

function SummaryCard({ icon, label, value }) {
  return (
    <div className="flex-1 min-w-0 bg-white border border-border rounded-2xl px-3 py-3 text-center">
      <p className="text-lg">{icon}</p>
      <p className="text-lg font-bold text-navy">{value}</p>
      <p className="text-xs text-muted truncate">{label}</p>
    </div>
  );
}

function HeaderIcon({ to, onClick, label, children }) {
  const cls =
    'size-10 rounded-xl bg-white border border-border flex items-center justify-center hover:bg-light-gray cursor-pointer';
  if (to) {
    return (
      <Link to={to} className={cls} aria-label={label} title={label}>
        {children}
      </Link>
    );
  }
  return (
    <button type="button" onClick={onClick} className={cls} aria-label={label} title={label}>
      {children}
    </button>
  );
}

function StockProductRow({ item, onOpen }) {
  const status = item.is_stockable ? stockStatus(item) : 'service';
  const costPrice = Number(item.cost_price ?? 0);
  const threshold = Number(item.low_stock_threshold ?? 0);
  return (
    <button
      type="button"
      onClick={onOpen}
      className="w-full text-left bg-white border border-border rounded-2xl p-4 hover:shadow-md transition cursor-pointer"
    >
      <div className="flex items-start gap-3">
        <div className="flex-1 min-w-0">
          <p className="text-[15px] font-semibold text-navy truncate">{item.name}</p>
          <div className="flex flex-wrap items-center gap-1.5 mt-1">
            <span
              className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                item.is_stockable ? 'bg-success-bg text-success-text' : 'bg-info-bg text-info-text'
              }`}
            >
              {item.is_stockable ? 'Stockable' : 'Service'}
            </span>
            {item.category_name ? (
              <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-neutral-bg text-navy truncate max-w-[12rem]">
                {item.category_name}
              </span>
            ) : null}
            {item.is_listed_in_shop ? (
              <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-info-bg text-info-text">En boutique</span>
            ) : null}
          </div>
          <p className="text-sm mt-1.5">
            <span className="font-semibold text-emerald">{formatGnf(item.price)}</span>
            {costPrice > 0 ? <span className="text-xs text-muted ml-2">coût {formatGnf(costPrice)}</span> : null}
          </p>
          {item.occupancy ? (
            <div className="mt-1.5">
              <OccupancyBadge occupancy={item.occupancy} />
            </div>
          ) : null}
        </div>
        <div className="text-right flex-shrink-0">
          {item.is_stockable ? (
            <>
              <p
                className={`text-xl font-bold ${
                  status === 'rupture' ? 'text-danger' : status === 'low' ? 'text-warning-text' : 'text-navy'
                }`}
              >
                {fmtQty(item.current_stock)}
              </p>
              <p className="text-xs text-muted">en stock</p>
              <div className="mt-1">
                <StatusPill status={status} />
              </div>
            </>
          ) : (
            <>
              <p className="text-xl">💼</p>
              <p className="text-xs text-muted">Sans inventaire</p>
            </>
          )}
        </div>
      </div>
      {item.is_stockable && threshold > 0 ? (
        <p className="text-xs text-muted mt-2">Seuil d’alerte : {fmtQty(threshold)}</p>
      ) : null}
    </button>
  );
}

export function StockPage({ shop }) {
  const navigate = useNavigate();
  const shopId = shop.id;
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [rows, setRows] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [summary, setSummary] = useState(null);
  const [allCategories, setAllCategories] = useState([]);
  const [search, setSearch] = useState('');
  const [scannerVisible, setScannerVisible] = useState(false);
  const [scannedCode, setScannedCode] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [offerType, setOfferType] = useState('stockable');
  const [statusFilter, setStatusFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState(null);
  const [showValue, setShowValue] = useState(true);
  const [exportVisible, setExportVisible] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [search]);

  const listParams = useMemo(
    () => ({
      page_size: PAGE_SIZE,
      shop_id: shopId,
      is_stockable: offerType === 'stockable' ? 'true' : 'false',
      search: debouncedSearch || undefined,
      category_id: categoryFilter || undefined,
      stock_status: offerType === 'stockable' && statusFilter !== 'all' ? statusFilter : undefined,
    }),
    [shopId, offerType, debouncedSearch, categoryFilter, statusFilter]
  );

  // Garde-fou contre les réponses obsolètes quand les filtres changent vite.
  const requestSeq = useRef(0);
  const pageRef = useRef(1);

  const load = useCallback(async () => {
    const seq = ++requestSeq.current;
    setLoading(true);
    setError('');
    pageRef.current = 1;
    try {
      const [productsJson, summaryJson, categoriesJson] = await Promise.all([
        listInventoryProducts({ ...listParams, page: 1 }),
        getInventorySummary({ shop_id: shopId }),
        listProductCategories({ page_size: 100, is_active: 'true', shop_id: shopId }),
      ]);
      if (seq !== requestSeq.current) return;
      const { results, count, next } = extractPagedResults(productsJson);
      setRows(results);
      setTotalCount(Number(count ?? results.length));
      setHasMore(Boolean(next));
      setSummary(summaryJson?.data ?? null);
      setAllCategories(extractPagedResults(categoriesJson).results);
    } catch (e) {
      if (seq !== requestSeq.current) return;
      setError(e instanceof ApiError ? e.message : 'Impossible de charger le stock.');
      setRows([]);
      setHasMore(false);
    } finally {
      if (seq === requestSeq.current) setLoading(false);
    }
  }, [listParams, shopId]);

  useEffect(() => {
    load();
  }, [load]);

  const loadMore = useCallback(async () => {
    if (loadingMore || loading || !hasMore) return;
    const seq = requestSeq.current;
    const nextPage = pageRef.current + 1;
    setLoadingMore(true);
    try {
      const json = await listInventoryProducts({ ...listParams, page: nextPage });
      if (seq !== requestSeq.current) return;
      const { results, next } = extractPagedResults(json);
      pageRef.current = nextPage;
      setRows((prev) => {
        const seen = new Set(prev.map((p) => String(p.id)));
        return [...prev, ...results.filter((p) => !seen.has(String(p.id)))];
      });
      setHasMore(Boolean(next));
    } catch {
      // Le prochain « Voir plus » retentera la page.
    } finally {
      if (seq === requestSeq.current) setLoadingMore(false);
    }
  }, [hasMore, listParams, loading, loadingMore]);

  // Chargement au défilement : sentinelle en bas de liste.
  const sentinelRef = useRef(null);
  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || !hasMore || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) loadMore();
      },
      { rootMargin: '300px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, loadMore]);

  const stockValue = Number(summary?.stock_value ?? 0);
  const countRupture = Number(summary?.rupture_count ?? 0);
  const countLow = Number(summary?.low_stock_count ?? 0);
  const stockableCount = Number(summary?.stockable_count ?? 0);
  const serviceCount = Number(summary?.service_count ?? 0);

  const categories = useMemo(
    () =>
      allCategories.filter((c) => (offerType === 'service' ? c.category_type === 'service' : c.category_type !== 'service')),
    [allCategories, offerType]
  );

  const isStock = offerType === 'stockable';

  function closeScanner() {
    setScannerVisible(false);
    setScannedCode('');
  }

  return (
    <>
      <PageHeader
        title="Gestion du stock"
        subtitle={shop.name || 'Produits stockables'}
        actions={
          <>
            <HeaderIcon to="/stock/inventaire" label="Inventaire rapide (douchette)">
              🔫
            </HeaderIcon>
            <HeaderIcon to="/stock/categories" label="Catégories">
              🏷️
            </HeaderIcon>
            <HeaderIcon to="/stock/import" label="Importer des produits depuis un fichier">
              📤
            </HeaderIcon>
            <HeaderIcon onClick={() => setExportVisible(true)} label="Exporter le stock en Excel">
              📊
            </HeaderIcon>
            <AppButton label="Ajouter" icon={<span>＋</span>} onPress={() => navigate('/stock/nouveau')} />
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] mb-4">
        <div className="bg-navy rounded-2xl p-5 text-white">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm text-white/70">{isStock ? 'Valeur du stock' : 'Catalogue services'}</p>
              <p className="text-2xl font-bold mt-1 break-words">
                {isStock ? (showValue ? formatGnf(stockValue) : '••••••') : String(serviceCount)}
              </p>
            </div>
            {isStock ? (
              <button
                type="button"
                onClick={() => setShowValue((v) => !v)}
                className="size-10 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
                aria-label={showValue ? 'Masquer la valeur' : 'Afficher la valeur'}
              >
                {showValue ? '👁' : '🙈'}
              </button>
            ) : (
              <span className="size-10 rounded-xl bg-white/10 flex items-center justify-center">💼</span>
            )}
          </div>
          <p className="text-xs text-white/70 mt-3">
            {isStock
              ? `${stockableCount} produit${stockableCount !== 1 ? 's' : ''} stockable${stockableCount !== 1 ? 's' : ''}`
              : `${serviceCount} service${serviceCount !== 1 ? 's' : ''} ou offre${serviceCount !== 1 ? 's' : ''} sans inventaire`}
          </p>
        </div>
        <div className="flex gap-3">
          {isStock ? (
            <>
              <SummaryCard icon="📦" label="Produits" value={stockableCount} />
              <SummaryCard icon="⛔" label="Ruptures" value={countRupture} />
              <SummaryCard icon="⚠️" label="Stock bas" value={countLow} />
            </>
          ) : (
            <SummaryCard icon="💼" label="Services" value={serviceCount} />
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-2 mb-3">
        {OFFER_TYPES.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => {
              setOfferType(t.key);
              setCategoryFilter(null);
            }}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium border cursor-pointer transition ${
              offerType === t.key ? 'bg-emerald border-emerald text-white' : 'bg-white border-border text-navy hover:bg-light-gray'
            }`}
          >
            <span>{t.icon}</span>
            {t.label}
          </button>
        ))}
      </div>

      <div className="mb-3 flex items-stretch gap-2">
        <div className="flex-1 min-w-0">
          <SearchField value={search} onChange={setSearch} placeholder="Rechercher nom ou code-barres…" />
        </div>
        {isStock ? (
          <button
            type="button"
            onClick={() => {
              setScannedCode('');
              setScannerVisible(true);
            }}
            className="w-12 flex-shrink-0 rounded-xl bg-emerald text-white text-lg flex items-center justify-center cursor-pointer hover:opacity-90"
            aria-label="Scanner pour rechercher"
            title="Scanner pour rechercher"
          >
            ▥
          </button>
        ) : null}
      </div>

      {categories.length ? (
        <div className="flex gap-2 overflow-x-auto pb-1 mb-3">
          <Chip active={!categoryFilter} onClick={() => setCategoryFilter(null)}>
            Toutes
          </Chip>
          {categories.map((c) => (
            <Chip key={c.id} active={categoryFilter === c.id} onClick={() => setCategoryFilter(c.id)}>
              {c.name}
            </Chip>
          ))}
        </div>
      ) : null}

      {isStock ? (
        <div className="flex gap-2 overflow-x-auto pb-1 mb-3">
          {STATUS_FILTERS.map((f) => (
            <Chip key={f.key} active={statusFilter === f.key} onClick={() => setStatusFilter(f.key)}>
              {f.label}
            </Chip>
          ))}
        </div>
      ) : null}

      {totalCount > 0 ? (
        <p className="text-sm text-muted mb-3">
          {totalCount} résultat{totalCount !== 1 ? 's' : ''}
          {rows.length < totalCount ? ` · ${rows.length} affichés` : ''}
        </p>
      ) : null}

      <ErrorBox title="Stock indisponible" message={error} onRetry={load} />

      {loading && !rows.length ? (
        <Spinner />
      ) : !rows.length && !error ? (
        <CenterMessage
          title={isStock ? 'Aucun produit trouvé.' : 'Aucun service trouvé.'}
          action={<AppButton label="Ajouter un produit" variant="secondary" onPress={() => navigate('/stock/nouveau')} />}
        />
      ) : (
        <>
          <div className="grid gap-2 md:grid-cols-2">
            {rows.map((item) => (
              <StockProductRow key={item.id} item={item} onOpen={() => navigate(`/stock/produits/${item.id}`)} />
            ))}
          </div>
          <div ref={sentinelRef} />
          <ListFooter
            loadingMore={loadingMore}
            hasMore={hasMore}
            remaining={Math.max(0, totalCount - rows.length)}
            shown={rows.length}
            onShowMore={loadMore}
          />
        </>
      )}

      <CodeScannerModal
        visible={scannerVisible}
        title="Scanner pour rechercher"
        hint="Placez le code-barres du produit dans le cadre."
        // Une lecture suffit (comme le mobile) : le code reste affiché jusqu'à « Voir le résultat ».
        paused={Boolean(scannedCode)}
        onScanned={(code) => {
          if (scannedCode) return;
          setScannedCode(code);
          setSearch(code);
        }}
        onClose={closeScanner}
        footer={
          scannedCode ? (
            <div className="text-center">
              <p className="text-xs text-muted">Recherche lancée avec</p>
              <p className="text-base font-semibold text-navy break-all">{scannedCode}</p>
              <button
                type="button"
                onClick={closeScanner}
                className="mt-2 w-full rounded-xl bg-emerald text-white py-2.5 text-sm font-semibold cursor-pointer"
              >
                Voir le résultat
              </button>
            </div>
          ) : null
        }
      />

      <ExportModal visible={exportVisible} onClose={() => setExportVisible(false)} mode="stock" shopId={shopId} />
    </>
  );
}
