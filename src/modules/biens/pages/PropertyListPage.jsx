/**
 * Mes biens / Mes chambres (koumi-pay PropertyListScreen) : recherche, filtres,
 * pagination serveur, changement rapide de disponibilité (⋮).
 * `?mode=availability` : entrée « Disponibilités » du tableau de bord.
 */
import { useCallback, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AppButton, AppToast, useToast } from '../../../components/ui';
import { PageHeader, Spinner } from '../../../components/layout/ModulePage';
import { BiensPage } from '../BiensPage';
import { getProperties, setPropertyAvailability } from '../api';
import { AVAILABILITY_OPTIONS, HOTEL_PROPERTY_FILTERS, PROPERTY_FILTERS, errorMessage, modulePaths } from '../constants';
import { usePagedList } from '../usePagedList';
import { ErrorState, FilterChips, LoadMore, OptionsModal, PropertyCard, SearchBar } from '../components/Common';

function PropertyList({ variant }) {
  const isHotel = variant === 'hotel';
  const P = modulePaths(variant);
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { toast, showToast } = useToast();
  const filters = isHotel ? HOTEL_PROPERTY_FILTERS : PROPERTY_FILTERS;
  const [filterKey, setFilterKey] = useState('');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);

  const fetchPage = useCallback(
    (page) => {
      const filter = filters.find((f) => f.key === filterKey) || {};
      return getProperties({ ...(filter.params || {}), ...(isHotel ? { module: 'hotel' } : {}), search: query.trim(), page });
    },
    [filters, filterKey, isHotel, query]
  );
  const list = usePagedList(fetchPage, `${filterKey}|${query}`);

  async function changeAvailability(value) {
    const item = editing;
    setBusy(true);
    try {
      await setPropertyAvailability(item.id, value);
      setEditing(null);
      list.reload();
    } catch (e) {
      setEditing(null);
      showToast({ message: errorMessage(e, 'Modification impossible.'), type: 'error', duration: 5000 });
    } finally {
      setBusy(false);
    }
  }

  const addLabel = isHotel ? 'Ajouter une chambre' : 'Ajouter un bien';

  return (
    <>
      <PageHeader
        title={isHotel ? 'Mes chambres' : 'Mes biens'}
        subtitle={params.get('mode') === 'availability' ? 'Disponibilités' : ''}
        backTo={P.home}
        actions={<AppButton size="sm" label={addLabel} icon={<span>＋</span>} onPress={() => navigate(P.create)} />}
      />
      {params.get('mode') === 'availability' ? (
        <p className="text-sm text-muted mb-3">
          Changez le statut d'une annonce avec ⋮, ou ouvrez sa fiche pour bloquer des dates dans son calendrier.
        </p>
      ) : null}

      <div className="flex flex-col gap-3 mb-4">
        <SearchBar
          value={search}
          onChange={setSearch}
          onSubmit={(v) => setQuery(v ?? search)}
          placeholder={isHotel ? 'Rechercher une chambre…' : 'Rechercher un bien…'}
        />
        <FilterChips filters={filters} value={filterKey} onChange={setFilterKey} />
      </div>

      {list.loading ? (
        <Spinner />
      ) : list.error ? (
        <ErrorState message={list.error} onRetry={list.reload} />
      ) : !list.items.length ? (
        <div className="bg-white border border-border rounded-2xl p-8 text-center">
          <p className="text-3xl">🔎</p>
          <p className="text-base font-semibold text-navy mt-2">{isHotel ? 'Aucune chambre' : 'Aucun bien'}</p>
          <p className="text-sm text-muted mt-1">
            {isHotel ? 'Aucune chambre ne correspond à ce filtre.' : 'Aucun bien ne correspond à ce filtre.'}
          </p>
          <AppButton className="mt-4" variant="secondary" size="sm" label={addLabel} onPress={() => navigate(P.create)} />
        </div>
      ) : (
        <>
          {list.count ? <p className="text-xs text-muted mb-2">{list.count} annonce{list.count > 1 ? 's' : ''}</p> : null}
          <div className="grid gap-3 md:grid-cols-2">
            {list.items.map((item) => (
              <PropertyCard key={item.id} item={item} isHotel={isHotel} to={P.detail(item.id)} onMore={() => setEditing(item)} />
            ))}
          </div>
          <LoadMore hasMore={list.hasMore} loading={list.loadingMore} onPress={list.loadMore} />
        </>
      )}

      <OptionsModal
        visible={Boolean(editing)}
        title="Disponibilité"
        subtitle={editing?.title}
        options={AVAILABILITY_OPTIONS}
        current={editing?.availability}
        busy={busy}
        onSelect={changeAvailability}
        onClose={() => !busy && setEditing(null)}
      />
      <AppToast {...toast} />
    </>
  );
}

export function PropertyListPage({ variant = 'biens' }) {
  return <BiensPage variant={variant}>{() => <PropertyList variant={variant} />}</BiensPage>;
}
