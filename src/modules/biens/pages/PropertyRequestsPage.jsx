/**
 * Demandes reçues — visites, réservations, locations (koumi-pay PropertyRequestsScreen).
 * Variante hôtel : « Réservations » uniquement, sans onglets.
 * `?type=visit|booking|rental` : onglet initial ; `?bien=<id>` : demandes d'un seul bien.
 * Montants et nuits/jours viennent du serveur.
 */
import { useCallback } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { PageHeader, Spinner, Chip } from '../../../components/layout/ModulePage';
import { BiensPage } from '../BiensPage';
import { getPropertyRequests } from '../api';
import { REQUEST_BUCKETS, REQUEST_STATUS_TONES, formatAmount, formatDay, modulePaths } from '../constants';
import { usePagedList } from '../usePagedList';
import { ErrorState, LoadMore, Tag } from '../components/Common';

function RequestCard({ item, to }) {
  const amount = Math.round(Number(item.total_amount ?? 0)) ? formatAmount(item.total_amount, item.currency_snapshot) : null;
  const period =
    item.start_date && item.end_date ? `${formatDay(item.start_date)} → ${formatDay(item.end_date)}` : formatDay(item.visit_date);
  return (
    <Link to={to} className="bg-white border border-border rounded-2xl p-4 flex flex-col gap-1 hover:shadow-md transition">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-muted truncate">{item.reference || '—'}</span>
        <Tag className={REQUEST_STATUS_TONES[item.status]}>{item.status_label}</Tag>
      </div>
      <p className="text-[15px] font-semibold text-navy truncate">{item.customer_name}</p>
      <p className="text-xs text-muted truncate">
        {item.type_label} · {item.property_title}
      </p>
      {period ? <p className="text-xs text-navy">🗓️ {period}</p> : null}
      {amount || item.is_paid ? (
        <div className="flex items-center justify-between gap-2 mt-1">
          <span className="flex items-center gap-2">
            {item.units_count > 0 ? (
              <span className="text-xs text-muted">
                {item.units_count} unité{item.units_count > 1 ? 's' : ''}
              </span>
            ) : null}
            {item.is_paid ? <Tag className="bg-success-bg text-success-text">Payé en ligne</Tag> : null}
          </span>
          {amount ? <span className="text-sm font-bold text-emerald">{amount}</span> : null}
        </div>
      ) : null}
    </Link>
  );
}

function PropertyRequests({ variant }) {
  const isHotel = variant === 'hotel';
  const P = modulePaths(variant);
  const [params, setParams] = useSearchParams();
  const bucket = isHotel ? 'booking' : params.get('type') || '';
  const propertyId = params.get('bien') || '';

  const fetchPage = useCallback(
    (page) => getPropertyRequests({ requestType: bucket || undefined, propertyId: propertyId || undefined, page }),
    [bucket, propertyId]
  );
  const list = usePagedList(fetchPage, `${bucket}|${propertyId}`);

  function selectBucket(key) {
    const next = new URLSearchParams(params);
    if (key) next.set('type', key);
    else next.delete('type');
    setParams(next, { replace: true });
  }

  function clearProperty() {
    const next = new URLSearchParams(params);
    next.delete('bien');
    setParams(next, { replace: true });
  }

  return (
    <>
      <PageHeader title={isHotel ? 'Réservations' : 'Demandes'} backTo={propertyId ? P.detail(propertyId) : P.home} />
      {isHotel ? null : (
        <div className="flex gap-2 overflow-x-auto pb-1 mb-3">
          {REQUEST_BUCKETS.map((b) => (
            <Chip key={b.key || 'all'} active={b.key === bucket} onClick={() => selectBucket(b.key)}>
              {b.label}
            </Chip>
          ))}
        </div>
      )}
      {propertyId ? (
        <div className="flex flex-wrap items-center gap-2 mb-3 text-sm">
          <span className="text-muted">
            {isHotel ? 'Réservations de cette chambre' : 'Demandes de ce bien'}
            {list.items[0]?.property_title ? ` : ${list.items[0].property_title}` : ''}
          </span>
          <button type="button" onClick={clearProperty} className="text-emerald font-medium cursor-pointer">
            {isHotel ? 'Voir toutes les réservations' : 'Voir toutes les demandes'}
          </button>
        </div>
      ) : null}

      {list.loading ? (
        <Spinner />
      ) : list.error ? (
        <ErrorState message={list.error} onRetry={list.reload} />
      ) : !list.items.length ? (
        <div className="bg-white border border-border rounded-2xl p-8 text-center">
          <p className="text-3xl">📭</p>
          <p className="text-base font-semibold text-navy mt-2">Aucune demande</p>
          <p className="text-sm text-muted mt-1">Les demandes de vos clients apparaîtront ici.</p>
        </div>
      ) : (
        <>
          <div className="grid gap-3 md:grid-cols-2">
            {list.items.map((item) => (
              <RequestCard key={item.id} item={item} to={P.request(item.id)} />
            ))}
          </div>
          <LoadMore hasMore={list.hasMore} loading={list.loadingMore} onPress={list.loadMore} />
        </>
      )}
    </>
  );
}

export function PropertyRequestsPage({ variant = 'biens' }) {
  return <BiensPage variant={variant}>{() => <PropertyRequests variant={variant} />}</BiensPage>;
}
