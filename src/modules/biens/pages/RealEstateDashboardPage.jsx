/**
 * Onglet Biens — tableau de bord immobilier (koumi-pay RealEstateDashboardScreen).
 * Tant qu'aucun profil n'existe : onboarding « Créer mon profil immobilier ».
 */
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppButton } from '../../../components/ui';
import { PageHeader, Spinner } from '../../../components/layout/ModulePage';
import { BiensPage } from '../BiensPage';
import { getProperties, getRealEstateDashboard, getRealEstateProfile } from '../api';
import { PROPERTY_FILTERS, errorMessage, isProfileMissing, modulePaths } from '../constants';
import { usePagedList } from '../usePagedList';
import { ErrorState, FilterChips, LoadMore, PropertyCard, SearchBar, Shortcut, StatChip } from '../components/Common';

const P = modulePaths('biens');

export function Onboarding({ isHotel, onCreate }) {
  return (
    <div className="bg-white border border-border rounded-2xl p-8 text-center max-w-lg mx-auto">
      <div className="size-20 rounded-full bg-success-bg flex items-center justify-center text-4xl mx-auto">{isHotel ? '🛏️' : '🏘️'}</div>
      <p className="text-lg font-bold text-navy mt-4">{isHotel ? 'Bienvenue dans votre espace Hôtel' : 'Bienvenue dans votre espace Biens'}</p>
      <p className="text-sm text-muted mt-2">
        {isHotel
          ? 'Présentez votre établissement (localisation, WhatsApp, horaires) pour commencer à publier vos chambres dans KOUMI et recevoir des réservations.'
          : 'Configurez votre agence ou votre profil propriétaire pour commencer à publier vos biens.'}
      </p>
      <AppButton
        className="mt-5"
        label={isHotel ? 'Créer mon profil hôtel' : 'Créer mon profil immobilier'}
        icon={<span>👤</span>}
        onPress={onCreate}
      />
    </div>
  );
}

function Dashboard({ shop }) {
  const navigate = useNavigate();
  const [profileState, setProfileState] = useState({ loading: true, missing: false, profile: null, error: '' });
  const [stats, setStats] = useState({});
  const [filterKey, setFilterKey] = useState('');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    setProfileState((prev) => ({ ...prev, loading: true, error: '' }));
    (async () => {
      try {
        const res = await getRealEstateProfile();
        if (!alive) return;
        setProfileState({ loading: false, missing: false, profile: res?.data ?? res, error: '' });
        const dash = await getRealEstateDashboard().catch(() => null);
        if (alive && dash) setStats(dash?.data ?? dash ?? {});
      } catch (e) {
        if (!alive) return;
        if (isProfileMissing(e)) setProfileState({ loading: false, missing: true, profile: null, error: '' });
        else setProfileState({ loading: false, missing: false, profile: null, error: errorMessage(e, 'Impossible de charger vos biens.') });
      }
    })();
    return () => {
      alive = false;
    };
  }, [attempt]);

  const ready = !profileState.loading && !profileState.missing && !profileState.error;
  const fetchPage = useCallback(
    (page) => {
      if (!ready) return Promise.resolve({ data: [] });
      const filter = PROPERTY_FILTERS.find((f) => f.key === filterKey) || {};
      return getProperties({ ...(filter.params || {}), search: query.trim(), page });
    },
    [ready, filterKey, query]
  );
  const list = usePagedList(fetchPage, `${ready}|${filterKey}|${query}`);

  const header = (
    <PageHeader
      title="Biens"
      subtitle={profileState.profile?.display_name || profileState.profile?.name || shop.name || 'Activité immobilière'}
      actions={ready ? <AppButton size="sm" label="Ajouter un bien" icon={<span>＋</span>} onPress={() => navigate(P.create)} /> : null}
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
        <Onboarding onCreate={() => navigate(P.profile)} />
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

  return (
    <>
      {header}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4">
        <StatChip icon="🏘️" value={stats.properties_total ?? 0} label="Biens" />
        <StatChip icon="📥" value={stats.requests_total ?? 0} label="Demandes" />
        <StatChip icon="📅" value={stats.bookings_active ?? 0} label="Réservations" />
        <StatChip icon="👁" value={viewsTotal} label="Vues" />
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 mb-5">
        <Shortcut icon="📋" label="Mes biens" to={P.list} />
        <Shortcut icon="📥" label="Demandes" to={P.requests} />
        <Shortcut icon="🗓️" label="Visites" to={`${P.requests}?type=visit`} />
        <Shortcut icon="📅" label="Réservations" to={`${P.requests}?type=booking`} />
        <Shortcut icon="🔑" label="Locations" to={`${P.requests}?type=rental`} />
        <Shortcut icon="✏️" label="Disponibilités" to={`${P.list}?mode=availability`} />
        <Shortcut icon="⚙️" label="Profil agence" to={P.profile} />
      </div>

      <div className="flex flex-col gap-3 mb-4">
        <SearchBar value={search} onChange={setSearch} onSubmit={(v) => setQuery(v ?? search)} placeholder="Rechercher un bien…" />
        <FilterChips filters={PROPERTY_FILTERS} value={filterKey} onChange={setFilterKey} />
      </div>

      {list.loading ? (
        <Spinner />
      ) : list.error ? (
        <ErrorState message={list.error} onRetry={list.reload} />
      ) : !list.items.length ? (
        <div className="bg-white border border-border rounded-2xl p-8 text-center">
          <p className="text-3xl">🔎</p>
          <p className="text-base font-semibold text-navy mt-2">Aucun bien</p>
          <p className="text-sm text-muted mt-1">Publiez votre premier bien pour le rendre visible dans Koumi.</p>
          <AppButton className="mt-4" variant="secondary" size="sm" label="Ajouter mon premier bien" onPress={() => navigate(P.create)} />
        </div>
      ) : (
        <>
          <div className="grid gap-3 md:grid-cols-2">
            {list.items.map((item) => (
              <PropertyCard key={item.id} item={item} to={P.detail(item.id)} />
            ))}
          </div>
          <LoadMore hasMore={list.hasMore} loading={list.loadingMore} onPress={list.loadMore} />
        </>
      )}
    </>
  );
}

export function RealEstateDashboardPage() {
  return <BiensPage variant="biens">{(shop) => <Dashboard shop={shop} />}</BiensPage>;
}
