/**
 * Boutique — catalogue des produits publiés (portage de BoutiqueScreen mobile,
 * Document Master 2) : compteurs Commandes / Ventes / Produits sur 30 jours,
 * tuiles Commandes · Ventes · Mon Wallet, recherche, catégories, actifs /
 * inactifs, grille ou liste.
 */
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AppButton, AppModal } from '../../components/ui';
import { BoutiqueLayout, Chip, PageHeader, Spinner, CenterMessage } from '../../components/boutique/BoutiqueLayout';
import { ProductCard } from '../../components/boutique/ProductCard';
import { ApiError, extractPagedResults } from '../../api/client';
import { getShopStats, listProductCategories, listProducts } from '../../api/partnerDomain';
import { getShopOrderCounts, pendingShopOrders } from '../../api/boutiqueOnline';
import { toApiDate } from '../../utils/format';

const VIEW_MODE_KEY = 'koumi:boutique:viewMode';

function readViewMode() {
  try {
    const v = window.localStorage.getItem(VIEW_MODE_KEY);
    return v === 'list' ? 'list' : 'grid';
  } catch {
    return 'grid';
  }
}

function StatChip({ label, value, tone }) {
  return (
    <div className="flex-1 text-center">
      <p className={`text-xl font-bold ${tone}`}>{value}</p>
      <p className="text-xs text-muted">{label}</p>
    </div>
  );
}

function QuickTile({ to, icon, label, badge, highlight }) {
  return (
    <Link
      to={to}
      className={`relative flex flex-col items-center justify-center gap-1 rounded-2xl border py-4 text-sm font-medium transition hover:shadow-md ${
        highlight ? 'border-navy bg-info-bg/40 text-navy' : 'border-border bg-white text-navy'
      }`}
    >
      <span className="text-xl">{icon}</span>
      {label}
      {badge > 0 ? (
        <span className="absolute top-2 right-2 min-w-5 h-5 px-1.5 rounded-full bg-danger text-white text-[11px] font-bold flex items-center justify-center">
          {badge > 99 ? '99+' : badge}
        </span>
      ) : null}
    </Link>
  );
}

function AddOption({ icon, title, text, onClick, disabled }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="w-full flex items-center gap-3 py-4 border-b border-border text-left cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
    >
      <span className="size-11 rounded-xl bg-success-bg flex items-center justify-center text-xl">{icon}</span>
      <span className="flex-1">
        <span className="block text-[15px] font-semibold text-navy">{title}</span>
        <span className="block text-xs text-muted mt-0.5">{text}</span>
      </span>
      {!disabled ? <span className="text-muted">›</span> : null}
    </button>
  );
}

function Catalogue({ shop }) {
  const navigate = useNavigate();
  const shopId = shop.id;
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [categoryId, setCategoryId] = useState(null);
  const [statusFilter, setStatusFilter] = useState('active');
  const [viewMode, setViewMode] = useState(readViewMode);
  const [stats, setStats] = useState(null);
  const [ordersPending, setOrdersPending] = useState(0);
  const [showAdd, setShowAdd] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    const now = new Date();
    const past = new Date(now);
    past.setDate(past.getDate() - 30);
    getShopStats({ shopId, dateFrom: toApiDate(past), dateTo: toApiDate(now) })
      .then((json) => setStats(json.data))
      .catch(() => {});
    // Pastille absente plutôt que chiffre faux.
    getShopOrderCounts({ shopId })
      .then((counts) => setOrdersPending(pendingShopOrders(counts)))
      .catch(() => {});
    listProductCategories({ shop_id: shopId, is_active: 'true', page_size: 100 })
      .then((json) => setCategories(extractPagedResults(json).results))
      .catch(() => setCategories([]));
  }, [shopId]);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const json = await listProducts({
        page_size: 100,
        shop_id: shopId,
        search: debouncedSearch || undefined,
        category_id: categoryId || undefined,
        is_active: statusFilter === 'active' ? 'true' : 'false',
      });
      setProducts(extractPagedResults(json).results);
    } catch (e) {
      setProducts([]);
      setError(e instanceof ApiError ? e.message : 'Impossible de charger les produits.');
    } finally {
      setLoading(false);
    }
  }, [shopId, debouncedSearch, categoryId, statusFilter]);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  function changeViewMode(mode) {
    setViewMode(mode);
    try {
      window.localStorage.setItem(VIEW_MODE_KEY, mode);
    } catch {
      // préférence non mémorisée, sans conséquence
    }
  }

  const filtered = Boolean(debouncedSearch || categoryId);

  return (
    <>
      <PageHeader
        title="Boutique"
        subtitle={shop.name}
        actions={
          <>
            <Link
              to="/boutique/parametres"
              className="size-10 rounded-xl bg-white border border-border flex items-center justify-center hover:bg-light-gray"
              aria-label="Paramètres de la boutique"
              title="Paramètres de la boutique"
            >
              ⚙️
            </Link>
            <AppButton label="Ajouter un produit" onPress={() => setShowAdd(true)} icon={<span>＋</span>} />
          </>
        }
      />

      <div className="flex items-center bg-white border border-border rounded-2xl p-4 mb-4 divide-x divide-border">
        <StatChip label="Commandes" value={stats?.period?.orders_count ?? '–'} tone="text-emerald" />
        {/* Ventes EN LIGNE uniquement (commandes KOUMI livrées) — jamais la caisse. */}
        <StatChip label="Ventes" value={stats?.period?.sales_count ?? '–'} tone="text-indigo-600" />
        <StatChip label="Produits" value={stats?.standard?.products_count ?? '–'} tone="text-amber-600" />
      </div>
      <p className="text-xs text-muted -mt-2 mb-4">30 derniers jours · ventes en ligne KOUMI uniquement</p>

      <div className="grid grid-cols-3 gap-3 mb-6">
        <QuickTile to="/boutique/commandes" icon="📋" label="Commandes" badge={ordersPending} />
        <QuickTile to="/boutique/ventes" icon="📈" label="Ventes" />
        <QuickTile to="/wallet" icon="👛" label="Mon Wallet" highlight />
      </div>

      <div className="flex items-center gap-2 bg-white border border-border rounded-xl px-3 py-2.5 mb-3 focus-within:border-emerald">
        <span className="text-muted">🔍</span>
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Rechercher un produit…"
          className="flex-1 outline-none text-sm bg-transparent"
        />
        {search ? (
          <button type="button" onClick={() => setSearch('')} className="text-muted cursor-pointer" aria-label="Effacer">
            ✕
          </button>
        ) : null}
      </div>

      {categories.length ? (
        <div className="flex gap-2 overflow-x-auto pb-1 mb-3">
          <Chip active={!categoryId} onClick={() => setCategoryId(null)}>
            Toutes
          </Chip>
          {categories.map((c) => (
            <Chip key={c.id} active={categoryId === c.id} onClick={() => setCategoryId(c.id)}>
              {c.name}
            </Chip>
          ))}
        </div>
      ) : null}

      <div className="flex items-center justify-between gap-3 mb-4">
        <div className="flex gap-2">
          <Chip active={statusFilter === 'active'} onClick={() => setStatusFilter('active')}>
            Actifs
          </Chip>
          <Chip active={statusFilter === 'inactive'} onClick={() => setStatusFilter('inactive')}>
            Inactifs
          </Chip>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-sm text-muted">
            {products.length ? `${products.length} produit${products.length > 1 ? 's' : ''}` : ''}
          </span>
          <div className="flex bg-neutral-bg rounded-xl p-1 gap-0.5">
            {[
              ['grid', '▦', 'Grille'],
              ['list', '☰', 'Liste'],
            ].map(([mode, icon, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => changeViewMode(mode)}
                aria-label={label}
                title={label}
                className={`size-8 rounded-lg text-sm cursor-pointer ${
                  viewMode === mode ? 'bg-navy text-white' : 'text-muted'
                }`}
              >
                {icon}
              </button>
            ))}
          </div>
        </div>
      </div>

      {error ? (
        <div className="bg-danger-bg-soft border border-danger-border rounded-2xl p-4 mb-4">
          <p className="text-sm font-semibold text-danger">Catalogue indisponible</p>
          <p className="text-sm text-danger-text mt-1">{error}</p>
          <button type="button" onClick={loadProducts} className="text-sm font-medium text-danger mt-2 cursor-pointer">
            Réessayer
          </button>
        </div>
      ) : null}

      {loading ? (
        <Spinner />
      ) : !products.length && !error ? (
        <CenterMessage
          title={filtered ? 'Aucun produit trouvé' : 'Boutique vide'}
          message={
            filtered
              ? 'Modifiez la recherche ou les filtres.'
              : 'Ajoutez votre premier produit depuis le stock ou créez-en un nouveau.'
          }
        />
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {products.map((p) => (
            <ProductCard key={p.id} product={p} mode="grid" onClick={() => navigate(`/boutique/produits/${p.id}`)} />
          ))}
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {products.map((p) => (
            <ProductCard key={p.id} product={p} mode="list" onClick={() => navigate(`/boutique/produits/${p.id}`)} />
          ))}
        </div>
      )}

      <AppModal visible={showAdd} onClose={() => setShowAdd(false)} title="Ajouter un produit">
        <AddOption
          icon="📦"
          title="Depuis le stock"
          text="Publiez un produit existant de votre stock dans la boutique."
          onClick={() => {
            setShowAdd(false);
            navigate('/boutique/ajouter');
          }}
        />
        <AddOption
          icon="➕"
          title="Nouveau produit"
          text="Créez un nouveau produit directement dans la boutique."
          onClick={() => {
            setShowAdd(false);
            navigate('/boutique/produits/nouveau');
          }}
        />
        <AppButton label="Annuler" variant="ghost" className="w-full mt-4" onPress={() => setShowAdd(false)} />
      </AppModal>
    </>
  );
}

export function BoutiquePage() {
  return <BoutiqueLayout>{(shop) => <Catalogue shop={shop} />}</BoutiqueLayout>;
}
