/**
 * Onglet Hôtel — même workflow que l'onglet Biens (koumi-pay HotelDashboardScreen) :
 * compteurs, séjours en cours et à venir (caisse / facturation) avec Libérer /
 * Annuler, chambres publiées avec statut d'occupation temps réel et « Réserver »
 * (→ caisse `/venterapide?reserveProductId=<id du service catalogue>`).
 * Tout vient du serveur : aucun statut ni compteur recalculé ici.
 */
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AppButton, AppToast, useToast } from '../../../components/ui';
import { PageHeader, Spinner } from '../../../components/layout/ModulePage';
import { toApiDate } from '../../../utils/format';
import { BiensPage } from '../BiensPage';
import { getProperties, getRealEstateDashboard, getRealEstateProfile, listShopOccupations, releaseOccupation } from '../api';
import { HOTEL_PROPERTY_FILTERS, errorMessage, formatDay, isProfileMissing, modulePaths } from '../constants';
import { usePagedList } from '../usePagedList';
import { ConfirmDialog, ErrorState, FilterChips, LoadMore, PropertyCard, SearchBar, Shortcut, StatChip } from '../components/Common';
import { Onboarding } from './RealEstateDashboardPage';

const P = modulePaths('hotel');
const VISIBLE_STAYS = 5;

function isCurrent(stay, today) {
  return stay.start_date <= today && stay.end_date >= today;
}

function StayRow({ stay, today, releasing, onRelease }) {
  const current = isCurrent(stay, today);
  return (
    <div className="flex items-center gap-3 py-3 border-t border-border first:border-t-0">
      <span className={`size-2.5 rounded-full flex-shrink-0 ${current ? 'bg-[#DC2626]' : 'bg-[#2563EB]'}`} />
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-navy truncate">{stay.product_name}</p>
        <p className="text-xs text-navy">
          Du {formatDay(stay.start_date)} au {formatDay(stay.end_date)} · {stay.nights} nuit{stay.nights > 1 ? 's' : ''}
        </p>
        <p className="text-xs text-muted truncate">
          {current ? 'En cours' : 'À venir'}
          {stay.customer_name ? ` · ${stay.customer_name}` : ''}
          {stay.document_number ? ` · ${stay.document_number}` : ''}
        </p>
      </div>
      <AppButton size="sm" variant="ghost" label={current ? 'Libérer' : 'Annuler'} loading={releasing} onPress={onRelease} />
    </div>
  );
}

function Dashboard({ shop }) {
  const navigate = useNavigate();
  const { toast, showToast } = useToast();
  const [profileState, setProfileState] = useState({ loading: true, missing: false, profile: null, error: '' });
  const [attempt, setAttempt] = useState(0);
  const [stats, setStats] = useState({});
  const [stays, setStays] = useState([]);
  const [occupancy, setOccupancy] = useState(null);
  const [today, setToday] = useState(() => toApiDate(new Date()));
  const [showAllStays, setShowAllStays] = useState(false);
  const [filterKey, setFilterKey] = useState('');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [confirmStay, setConfirmStay] = useState(null);
  const [releasingId, setReleasingId] = useState(null);

  const loadSide = useCallback(async () => {
    const [dash, staysRes] = await Promise.all([
      getRealEstateDashboard().catch(() => null),
      listShopOccupations({ shop_id: shop.id }).catch(() => null),
    ]);
    if (dash) setStats(dash?.data ?? dash ?? {});
    const staysData = staysRes?.data ?? staysRes ?? {};
    setStays(Array.isArray(staysData.occupations) ? staysData.occupations : []);
    setOccupancy(staysData.summary || null);
    if (staysData.today) setToday(String(staysData.today));
  }, [shop.id]);

  useEffect(() => {
    let alive = true;
    setProfileState((prev) => ({ ...prev, loading: true, error: '' }));
    (async () => {
      try {
        const res = await getRealEstateProfile();
        if (!alive) return;
        setProfileState({ loading: false, missing: false, profile: res?.data ?? res, error: '' });
        await loadSide();
      } catch (e) {
        if (!alive) return;
        if (isProfileMissing(e)) setProfileState({ loading: false, missing: true, profile: null, error: '' });
        else setProfileState({ loading: false, missing: false, profile: null, error: errorMessage(e, 'Impossible de charger vos chambres.') });
      }
    })();
    return () => {
      alive = false;
    };
  }, [attempt, loadSide]);

  const ready = !profileState.loading && !profileState.missing && !profileState.error;
  const fetchPage = useCallback(
    (page) => {
      if (!ready) return Promise.resolve({ data: [] });
      const filter = HOTEL_PROPERTY_FILTERS.find((f) => f.key === filterKey) || {};
      return getProperties({ ...(filter.params || {}), module: 'hotel', search: query.trim(), page });
    },
    [ready, filterKey, query]
  );
  const list = usePagedList(fetchPage, `${ready}|${filterKey}|${query}`);

  async function release() {
    const stay = confirmStay;
    if (!stay) return;
    const current = isCurrent(stay, today);
    setReleasingId(stay.id);
    try {
      await releaseOccupation(stay.id);
      setConfirmStay(null);
      showToast({
        message: `${current ? 'Chambre libérée' : 'Réservation annulée'} : ${stay.product_name} est de nouveau disponible.`,
        type: 'success',
      });
      await loadSide();
      list.reload();
    } catch (e) {
      setConfirmStay(null);
      showToast({ message: errorMessage(e, 'La libération a échoué.'), type: 'error', duration: 5000 });
    } finally {
      setReleasingId(null);
    }
  }

  const header = (
    <PageHeader
      title="Hôtel"
      subtitle={profileState.profile?.display_name || profileState.profile?.name || shop.name || 'Hôtel / Résidence'}
      actions={
        ready ? (
          <>
            <Link
              to={P.profile}
              aria-label="Profil de l'établissement"
              title="Profil de l'établissement"
              className="size-9 rounded-xl bg-white border border-border flex items-center justify-center hover:bg-light-gray"
            >
              ⚙️
            </Link>
            <AppButton size="sm" label="Ajouter une chambre" icon={<span>＋</span>} onPress={() => navigate(P.create)} />
          </>
        ) : null
      }
    />
  );

  if (profileState.loading) {
    return (
      <>
        {header}
        <Spinner />
      </>
    );
  }
  if (profileState.missing) {
    return (
      <>
        {header}
        <Onboarding isHotel onCreate={() => navigate(P.profile)} />
      </>
    );
  }
  if (profileState.error) {
    return (
      <>
        {header}
        <ErrorState message={profileState.error} onRetry={() => setAttempt((n) => n + 1)} />
      </>
    );
  }

  const viewsTotal = stats.views_total ?? list.items.reduce((sum, item) => sum + Number(item.views_count || 0), 0);
  const visibleStays = showAllStays ? stays : stays.slice(0, VISIBLE_STAYS);
  const confirmCurrent = confirmStay ? isCurrent(confirmStay, today) : false;

  return (
    <>
      {header}
      {/* Pas de « Demandes » : pour des chambres, la seule demande est une réservation. */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-2">
        <StatChip icon="🛏️" value={stats.properties_total ?? 0} label="Chambres" />
        <StatChip icon="📅" value={stats.bookings_active ?? 0} label="Réservations" />
        <StatChip icon="✅" value={occupancy?.available ?? 0} label="Disponibles" valueClass="text-emerald" />
        <StatChip icon="👁" value={viewsTotal} label="Vues" />
      </div>
      {occupancy ? (
        <div className="grid grid-cols-3 gap-2 mb-4">
          <StatChip icon="🧳" value={occupancy.occupied ?? 0} label="Occupées" valueClass="text-[#DC2626]" />
          <StatChip icon="⏳" value={occupancy.soon_free ?? 0} label="Bientôt libres" valueClass="text-[#F97316]" />
          <StatChip icon="🗓️" value={occupancy.stays_current ?? 0} label="Séjours en cours" valueClass="text-[#2563EB]" />
        </div>
      ) : (
        <div className="mb-4" />
      )}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-5">
        <Shortcut icon="📋" label="Mes chambres" to={P.list} />
        <Shortcut icon="📅" label="Réservations" to={P.requests} />
        <Shortcut icon="✏️" label="Disponibilités" to={`${P.list}?mode=availability`} />
        {/* Le client arrive et montre son code : c'est ce geste qui déclenche
            le versement de KOUMI — il a sa place sur l'accueil (koumi-pay). */}
        <Shortcut icon="🔳" label="Arrivée client" to={P.arrival} />
      </div>

      {stays.length ? (
        <section className="bg-white border border-border rounded-2xl p-4 mb-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-[15px] font-semibold text-navy">Séjours en cours et à venir</h2>
            <span className="text-xs text-muted">
              {occupancy?.stays_current ?? 0} en cours · {occupancy?.stays_upcoming ?? 0} à venir
            </span>
          </div>
          <div className="mt-1">
            {visibleStays.map((stay) => (
              <StayRow
                key={stay.id}
                stay={stay}
                today={today}
                releasing={releasingId === stay.id}
                onRelease={() => setConfirmStay(stay)}
              />
            ))}
          </div>
          {stays.length > VISIBLE_STAYS ? (
            <button type="button" onClick={() => setShowAllStays((v) => !v)} className="text-xs text-emerald font-medium mt-2 cursor-pointer">
              {showAllStays ? 'Réduire' : `+ ${stays.length - VISIBLE_STAYS} autre(s) séjour(s)`}
            </button>
          ) : null}
        </section>
      ) : null}

      <div className="flex flex-col gap-3 mb-4">
        <SearchBar value={search} onChange={setSearch} onSubmit={(v) => setQuery(v ?? search)} placeholder="Rechercher une chambre…" />
        <FilterChips filters={HOTEL_PROPERTY_FILTERS} value={filterKey} onChange={setFilterKey} />
      </div>

      {list.loading ? (
        <Spinner />
      ) : list.error ? (
        <ErrorState message={list.error} onRetry={list.reload} />
      ) : !list.items.length ? (
        <div className="bg-white border border-border rounded-2xl p-8 text-center">
          <p className="text-3xl">🛏️</p>
          <p className="text-base font-semibold text-navy mt-2">Aucune chambre</p>
          <p className="text-sm text-muted mt-1">
            Publiez votre première chambre pour la rendre visible dans KOUMI et la réserver à la caisse.
          </p>
          <AppButton className="mt-4" variant="secondary" size="sm" label="Ajouter ma première chambre" onPress={() => navigate(P.create)} />
        </div>
      ) : (
        <>
          <div className="grid gap-3 md:grid-cols-2">
            {list.items.map((item) => {
              const canReserve = Boolean(item.catalog_product?.id) && item.availability === 'available';
              return (
                <PropertyCard
                  key={item.id}
                  item={item}
                  isHotel
                  to={P.detail(item.id)}
                  action={
                    canReserve ? (
                      <Link
                        to={`/venterapide?reserveProductId=${encodeURIComponent(item.catalog_product.id)}`}
                        title={`Réserver ${item.title} à la caisse`}
                        className="px-3 py-2 rounded-xl bg-emerald text-white text-xs font-semibold hover:bg-emerald/90 whitespace-nowrap"
                      >
                        📅 Réserver
                      </Link>
                    ) : null
                  }
                />
              );
            })}
          </div>
          <LoadMore hasMore={list.hasMore} loading={list.loadingMore} onPress={list.loadMore} />
        </>
      )}

      <ConfirmDialog
        visible={Boolean(confirmStay)}
        title={confirmCurrent ? 'Libérer la chambre' : 'Annuler la réservation'}
        message={
          confirmStay
            ? confirmCurrent
              ? `${confirmStay.product_name} redevient disponible immédiatement (départ anticipé). La vente ou la facture n'est pas modifiée.`
              : `La réservation de ${confirmStay.product_name} du ${formatDay(confirmStay.start_date)} au ${formatDay(
                  confirmStay.end_date
                )} sera annulée. La vente ou la facture n'est pas modifiée.`
            : ''
        }
        confirmText={confirmCurrent ? 'Libérer' : 'Annuler la réservation'}
        cancelText="Retour"
        destructive
        busy={Boolean(releasingId)}
        onConfirm={release}
        onClose={() => !releasingId && setConfirmStay(null)}
      />
      <AppToast {...toast} />
    </>
  );
}

export function HotelDashboardPage() {
  return <BiensPage variant="hotel">{(shop) => <Dashboard shop={shop} />}</BiensPage>;
}
