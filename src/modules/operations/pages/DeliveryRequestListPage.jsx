/**
 * Livraison — portage de DeliveryRequestListScreen (mobile) : les demandes de
 * livreur du vendeur, brouillons compris (« Reprenez pour continuer »).
 *
 * Second onglet (`?onglet=commandes`) : DeliveriesScreen, le suivi des
 * livraisons liées aux commandes boutique (lecture seule — les étapes sont
 * confirmées par l'équipe KOUMI).
 */
import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { CenterMessage, ModulePage, PageHeader, Spinner } from '../../../components/layout/ModulePage';
import { AppButton, AppToast, ConfirmModal, useToast } from '../../../components/ui';
import { extractPagedResults } from '../../../api/client';
import { formatGnf } from '../../../utils/money';
import { discardDeliveryRequestDraft, listDeliveries, listDeliveryRequests } from '../api';
import { DeliveryStatusPill, LoadMoreButton } from '../components/shared';

const PAGE_SIZE = 50;

const ORDER_DELIVERY_LABELS = {
  pending: 'En attente',
  assigned: 'Confirmée',
  picked_up: 'Prête',
  delivered: 'Livrée',
  failed: 'Échec',
  cancelled: 'Annulée',
};

/** Liste paginée par le serveur : suit `next` page par page (≤ 100 par page). */
function usePagedList(fetcher, deps) {
  const [rows, setRows] = useState([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { results, next } = extractPagedResults(await fetcher(1));
      setRows(results);
      setPage(1);
      setHasMore(Boolean(next));
    } catch (e) {
      setRows([]);
      setHasMore(false);
      setError(e?.message || 'Impossible de charger la liste.');
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  const loadMore = useCallback(async () => {
    setLoadingMore(true);
    try {
      const { results, next } = extractPagedResults(await fetcher(page + 1));
      setRows((prev) => [...prev, ...results]);
      setPage((p) => p + 1);
      setHasMore(Boolean(next));
    } catch {
      setHasMore(false);
    } finally {
      setLoadingMore(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, ...deps]);

  useEffect(() => {
    load();
  }, [load]);

  return { rows, loading, loadingMore, error, hasMore, load, loadMore };
}

function RequestCard({ item, onOpen, onDiscard }) {
  const isDraft = item.status === 'draft';
  return (
    <div className="bg-white border border-border rounded-2xl p-4 flex flex-col gap-3 hover:shadow-md transition">
      <button type="button" onClick={onOpen} className="text-left cursor-pointer flex flex-col gap-3 flex-1">
        <div className="flex items-center justify-between gap-2">
          <span className="text-lg">{isDraft ? '📝' : '🛵'}</span>
          <DeliveryStatusPill status={item.status} />
        </div>
        <div className="flex flex-col gap-1 min-w-0">
          <p className="flex items-center gap-2 text-[13px] text-navy min-w-0">
            <span className="size-2 rounded-full bg-emerald shrink-0" />
            <span className="truncate">{item.pickup_address || 'Départ non renseigné'}</span>
          </p>
          <span className="ml-[3px] w-px h-3 bg-border" />
          <p className="flex items-center gap-2 text-[13px] text-navy min-w-0">
            <span className="size-2 rounded-full bg-navy shrink-0" />
            <span className="truncate">{item.dropoff_address || 'Arrivée non renseignée'}</span>
          </p>
        </div>
      </button>
      <div className="border-t border-border pt-3 flex items-center justify-between gap-2">
        {isDraft ? (
          <>
            <span className="text-xs text-muted">Reprenez pour continuer</span>
            <button
              type="button"
              onClick={onDiscard}
              className="text-danger text-sm cursor-pointer hover:opacity-80"
              aria-label="Abandonner ce brouillon"
              title="Abandonner ce brouillon"
            >
              🗑️
            </button>
          </>
        ) : (
          <div className="min-w-0">
            <p className="text-[15px] font-bold text-navy">{formatGnf(Number(item.price_amount || 0))}</p>
            <p className="text-xs text-muted truncate">
              📏 {item.distance_km} km{item.deliverer_name ? ` · ${item.deliverer_name}` : ''}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

function RequestsTab() {
  const navigate = useNavigate();
  const { toast, showToast } = useToast();
  const [toDiscard, setToDiscard] = useState(null);
  const [discarding, setDiscarding] = useState(false);
  const list = usePagedList((page) => listDeliveryRequests({ page_size: PAGE_SIZE, page }), []);

  async function confirmDiscard() {
    if (!toDiscard) return;
    setDiscarding(true);
    try {
      await discardDeliveryRequestDraft(toDiscard.id);
      setToDiscard(null);
      list.load();
    } catch (e) {
      showToast({ message: e?.message || "Impossible d'abandonner ce brouillon.", type: 'error' });
    } finally {
      setDiscarding(false);
    }
  }

  if (list.loading) return <Spinner />;
  return (
    <>
      {list.error || !list.rows.length ? (
        <CenterMessage
          title={list.error ? 'Erreur de chargement' : 'Aucune demande de livraison'}
          message={list.error || 'Appuyez sur « Demander un livreur » pour créer votre première demande.'}
          action={
            list.error ? (
              <button type="button" onClick={list.load} className="text-sm font-semibold text-emerald cursor-pointer">
                Réessayer
              </button>
            ) : null
          }
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {list.rows.map((item) => (
            <RequestCard
              key={item.id}
              item={item}
              onOpen={() =>
                item.status === 'draft'
                  ? navigate(`/livraisons/nouvelle?brouillon=${item.id}`)
                  : navigate(`/livraisons/${item.id}`)
              }
              onDiscard={() => setToDiscard(item)}
            />
          ))}
        </div>
      )}
      <LoadMoreButton hasMore={list.hasMore} loading={list.loadingMore} onPress={list.loadMore} />
      <ConfirmModal
        visible={Boolean(toDiscard)}
        title="Abandonner ce brouillon ?"
        message="Cette demande de livraison en cours de préparation sera définitivement supprimée."
        confirmText="Abandonner"
        destructive
        busy={discarding}
        onConfirm={confirmDiscard}
        onClose={() => setToDiscard(null)}
      />
      <AppToast {...toast} />
    </>
  );
}

function OrderDeliveriesTab({ shop }) {
  const list = usePagedList((page) => listDeliveries({ page_size: PAGE_SIZE, page, shop_id: shop.id }), [shop.id]);
  if (list.loading) return <Spinner />;
  return (
    <>
      <p className="text-sm text-muted mb-3">Suivi des livraisons liées aux commandes boutique.</p>
      {list.error || !list.rows.length ? (
        <CenterMessage
          title={list.error ? 'Erreur de chargement' : 'Aucune livraison'}
          message={list.error || "Les livraisons s'afficheront lorsque des commandes seront expédiées."}
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {list.rows.map((item) => (
            <div key={item.id} className="bg-white border border-border rounded-2xl p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[15px] font-semibold text-navy truncate">{item.shop_name || 'Livraison'}</p>
                <span className="text-xs font-semibold rounded-full px-2.5 py-0.5 bg-neutral-bg text-navy shrink-0">
                  {ORDER_DELIVERY_LABELS[item.status] || item.status}
                </span>
              </div>
              <p className="text-xs text-muted mt-1">Commande #{String(item.order_id || '').slice(0, 8)}</p>
              {item.delivery_person_name ? (
                <p className="text-xs text-muted mt-0.5">
                  {item.delivery_person_name}
                  {item.delivery_person_phone ? ` · ${item.delivery_person_phone}` : ''}
                </p>
              ) : null}
            </div>
          ))}
        </div>
      )}
      <LoadMoreButton hasMore={list.hasMore} loading={list.loadingMore} onPress={list.loadMore} />
    </>
  );
}

function Deliveries({ shop }) {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = params.get('onglet') === 'commandes' ? 'commandes' : 'demandes';
  const tabs = [
    { key: 'demandes', label: 'Demandes de livreur' },
    { key: 'commandes', label: 'Livraisons des commandes' },
  ];
  return (
    <>
      <PageHeader
        title="Livraison"
        subtitle="Vos demandes de livreur"
        actions={<AppButton label="Demander un livreur" icon="＋" size="sm" onPress={() => navigate('/livraisons/nouvelle')} />}
      />
      <div className="flex gap-2 overflow-x-auto pb-2 mb-3" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setParams(t.key === 'demandes' ? {} : { onglet: t.key }, { replace: true })}
            className={`px-3.5 py-2 rounded-full text-[13px] font-medium border whitespace-nowrap cursor-pointer ${
              tab === t.key ? 'bg-navy border-navy text-white' : 'bg-white border-border text-navy hover:bg-light-gray'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'demandes' ? <RequestsTab /> : <OrderDeliveriesTab shop={shop} />}
    </>
  );
}

export function DeliveryRequestListPage() {
  return <ModulePage wide>{(shop) => <Deliveries shop={shop} />}</ModulePage>;
}
