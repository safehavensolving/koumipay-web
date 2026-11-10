/**
 * Onglet Restaurant — portage de components/restaurant/RestaurantDashboard.js
 * (Document Master 3) : compteurs, « Ajouter un plat », grille Menus /
 * Commandes / Ventes / Mon Wallet / Paramètres, filtres et liste des plats
 * avec bascule de disponibilité.
 *
 * Écart assumé : le mobile redemande la liste au serveur à chaque filtre et
 * calcule les compteurs sur la liste filtrée (« Disponibles » tombait à 0
 * sous le filtre « Indisponibles »). Ici la liste complète est chargée une
 * fois, les compteurs portent toujours sur tous les plats et le filtre est
 * appliqué localement.
 */
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AppButton } from '../../components/ui';
import { Chip, PageHeader, Spinner, CenterMessage } from '../../components/layout/ModulePage';
import { formatGnf } from '../../utils/money';
import { formatViews } from '../../utils/format';
import { asList, getFoodOrderCounts, getMenuItems, toggleMenuItemStatus } from './api';
import { DishStatusBadge, DishThumb, QuickTile, RestaurantPage, RetryButton } from './shared';
import { errorMessage } from './utils';

const PENDING_STATUSES = ['received', 'preparing', 'ready', 'delivering'];

const FILTERS = [
  { key: null, label: 'Tous' },
  { key: 'available', label: 'Disponibles' },
  { key: 'unavailable', label: 'Indisponibles' },
];

function StatChip({ icon, label, value, tone }) {
  return (
    <div className="flex-1 text-center">
      <p className="text-sm">{icon}</p>
      <p className={`text-xl font-bold ${tone}`}>{value}</p>
      <p className="text-xs text-muted">{label}</p>
    </div>
  );
}

function AvailabilitySwitch({ on, busy, onToggle, name }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={`${on ? 'Rendre indisponible' : 'Rendre disponible'} : ${name}`}
      title={on ? 'Disponible — cliquer pour masquer du menu' : 'Indisponible — cliquer pour remettre au menu'}
      disabled={busy}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      className={`relative w-11 h-6 rounded-full flex-shrink-0 transition cursor-pointer disabled:opacity-50 ${
        on ? 'bg-emerald' : 'bg-border'
      }`}
    >
      <span
        className={`absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow transition ${on ? 'translate-x-5' : ''}`}
      />
    </button>
  );
}

function DishCard({ dish, onOpen, onToggle, busy }) {
  const category = dish.category_name || dish.dish_type?.name;
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => (e.key === 'Enter' ? onOpen() : null)}
      className="flex items-center gap-3 bg-white border border-border rounded-2xl p-3 cursor-pointer hover:shadow-md transition"
    >
      <DishThumb url={dish.image_url} />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5">
          <p className="text-sm font-semibold text-navy truncate flex-1">{dish.name}</p>
          {dish.is_sponsored ? (
            <span className="text-[10px] font-semibold text-amber-700 bg-amber-100 px-1.5 py-0.5 rounded-full whitespace-nowrap">
              📣 Sponsorisé
            </span>
          ) : null}
        </div>
        {category ? <p className="text-xs text-muted truncate">{category}</p> : null}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-1">
          <span className="text-sm font-bold text-emerald">{formatGnf(dish.price)}</span>
          {dish.original_price ? (
            <span className="text-xs text-muted line-through">{formatGnf(dish.original_price)}</span>
          ) : null}
          {dish.prep_time_minutes > 0 ? <span className="text-xs text-muted">🕒 {dish.prep_time_minutes} min</span> : null}
          <span className="text-xs text-muted">👁 {formatViews(dish.views_count)}</span>
        </div>
        <div className="mt-1">
          <DishStatusBadge status={dish.status} />
        </div>
      </div>
      <AvailabilitySwitch on={dish.status === 'available'} busy={busy} onToggle={onToggle} name={dish.name} />
    </div>
  );
}

function Dashboard({ shop }) {
  const navigate = useNavigate();
  const shopId = shop.id;
  const [dishes, setDishes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusFilter, setStatusFilter] = useState(null);
  const [ordersPending, setOrdersPending] = useState(0);
  const [togglingId, setTogglingId] = useState(null);

  const loadDishes = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setDishes(asList(await getMenuItems({ shopId })));
    } catch (e) {
      setError(errorMessage(e, 'Impossible de charger les plats.'));
    } finally {
      setLoading(false);
    }
  }, [shopId]);

  useEffect(() => {
    loadDishes();
    getFoodOrderCounts({ shopId })
      .then((counts) =>
        setOrdersPending(
          Number(counts?.in_progress ?? 0) ||
            PENDING_STATUSES.reduce((t, k) => t + (Number(counts?.by_status?.[k]) || 0), 0)
        )
      )
      // Pastille absente plutôt que chiffre faux.
      .catch(() => {});
  }, [shopId, loadDishes]);

  async function handleToggle(dish) {
    const next = dish.status === 'available' ? 'unavailable' : 'available';
    setTogglingId(dish.id);
    try {
      const updated = await toggleMenuItemStatus(dish.id, next);
      setDishes((prev) => prev.map((d) => (d.id === dish.id ? { ...d, ...(updated || { status: next }) } : d)));
    } catch {
      // le statut affiché reste celui du serveur
    } finally {
      setTogglingId(null);
    }
  }

  const total = dishes.length;
  const available = dishes.filter((d) => d.status === 'available').length;
  const unavailable = total - available;
  const visible =
    statusFilter === 'available'
      ? dishes.filter((d) => d.status === 'available')
      : statusFilter === 'unavailable'
        ? dishes.filter((d) => d.status !== 'available')
        : dishes;

  const hidden = shop.is_active === false || shop.is_approved === false;

  return (
    <>
      <PageHeader
        title="Restaurant"
        subtitle={shop.name}
        actions={
          <>
            <Link
              to="/restaurant/parametres"
              className="size-10 rounded-xl bg-white border border-border flex items-center justify-center hover:bg-light-gray"
              aria-label="Paramètres du restaurant"
              title="Paramètres du restaurant"
            >
              ⚙️
            </Link>
            <AppButton label="Ajouter un plat" onPress={() => navigate('/restaurant/plats/nouveau')} icon={<span>＋</span>} />
          </>
        }
      />

      {hidden ? (
        <div className="flex gap-3 bg-warning-bg-soft border border-warning-border rounded-2xl p-4 mb-4">
          <span>🙈</span>
          <div>
            <p className="text-sm font-bold text-navy">
              {shop.is_active === false ? 'Restaurant désactivé' : 'En attente de validation KOUMI'}
            </p>
            <p className="text-xs text-muted mt-0.5">
              {shop.is_active === false
                ? 'Vos plats ne sont pas visibles par les clients.'
                : 'Vos plats sont enregistrés mais pas encore visibles par les clients. Ils le seront automatiquement dès que KOUMI aura validé votre restaurant.'}
            </p>
          </div>
        </div>
      ) : null}

      <div className="flex items-center bg-white border border-border rounded-2xl p-4 mb-4 divide-x divide-border">
        <StatChip icon="🍴" label="Plats" value={loading ? '–' : total} tone="text-navy" />
        <StatChip icon="✅" label="Disponibles" value={loading ? '–' : available} tone="text-emerald" />
        <StatChip icon="⛔" label="Indisponibles" value={loading ? '–' : unavailable} tone="text-red-500" />
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mb-6">
        <QuickTile to="/restaurant/menus" icon="📖" label="Menus" />
        <QuickTile to="/restaurant/commandes" icon="📋" label="Commandes" badge={ordersPending} />
        <QuickTile to="/restaurant/ventes" icon="📈" label="Ventes" />
        <QuickTile to="/wallet" icon="👛" label="Mon Wallet" highlight />
        <QuickTile to="/restaurant/parametres" icon="⚙️" label="Paramètres" />
      </div>

      <div className="flex items-center justify-between gap-3 mb-4">
        <div className="flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <Chip key={String(f.key)} active={statusFilter === f.key} onClick={() => setStatusFilter(f.key)}>
              {f.label}
            </Chip>
          ))}
        </div>
        <span className="text-sm text-muted whitespace-nowrap">
          {visible.length ? `${visible.length} plat${visible.length > 1 ? 's' : ''}` : ''}
        </span>
      </div>

      {loading ? (
        <Spinner />
      ) : error ? (
        <CenterMessage title="Plats indisponibles" message={error} action={<RetryButton onClick={loadDishes} />} />
      ) : !visible.length ? (
        <CenterMessage
          title="Aucun plat"
          message={total ? 'Aucun plat ne correspond à ce filtre.' : 'Ajoutez votre premier plat au menu.'}
          action={
            !total ? <AppButton label="Ajouter un plat" onPress={() => navigate('/restaurant/plats/nouveau')} /> : null
          }
        />
      ) : (
        <div className="grid gap-2 md:grid-cols-2">
          {visible.map((dish) => (
            <DishCard
              key={dish.id}
              dish={dish}
              busy={togglingId === dish.id}
              onOpen={() => navigate(`/restaurant/plats/${dish.id}`)}
              onToggle={() => handleToggle(dish)}
            />
          ))}
        </div>
      )}
    </>
  );
}

export function RestaurantDashboardPage() {
  return <RestaurantPage>{(shop) => <Dashboard shop={shop} />}</RestaurantPage>;
}
