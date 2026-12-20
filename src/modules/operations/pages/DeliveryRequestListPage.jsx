/**
 * Livraison — portage de DeliveryRequestListScreen (mobile) : les demandes de
 * livreur du vendeur, brouillons compris (« Reprenez pour continuer »).
 *
 * **Refait par étapes** (spec « Livraisons : suivi par étapes, chronos et
 * alertes » v1.2 du 19 déc. 2026, §8) : une barre d'étapes toujours visible
 * remplace la grille de trois cartes, où les adresses étaient coupées. À
 * l'ouverture, l'écran montre ce qui est **en cours** (En attente, Assignée,
 * Colis récupéré, En cours), les plus récentes en haut ; le reste se demande en
 * touchant son étape. Les compteurs viennent du serveur (`meta.stages`),
 * calculés sur la file entière — jamais sur la page chargée.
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
import { STAGE_LIVE, stageBarItems, stageMeta } from '../../../utils/deliveryStages';
import { discardDeliveryRequestDraft, listDeliveries, listDeliveryRequests } from '../api';
import {
  DeliveredDeliveryRow,
  DeliveryStageBar,
  DeliveryStageCard,
} from '../components/deliveryStages';
import { LoadMoreButton } from '../components/shared';

const PAGE_SIZE = 50;

const ORDER_DELIVERY_LABELS = {
  pending: 'En attente',
  assigned: 'Confirmée',
  picked_up: 'Prête',
  delivered: 'Livrée',
  failed: 'Échec',
  cancelled: 'Annulée',
};

/**
 * Liste paginée par le serveur : suit `next` page par page (≤ 100 par page).
 *
 * `meta` est celui de la **première** page : il décrit la liste entière (les
 * compteurs d'étapes), pas la page servie. Le reprendre au chargement des
 * pages suivantes ne changerait rien, mais le relire là où il ne décrit plus
 * la même chose est précisément l'erreur à ne pas faire.
 */
function usePagedList(fetcher, deps) {
  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState(null);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const json = await fetcher(1);
      const { results, next } = extractPagedResults(json);
      setRows(results);
      setMeta(json?.meta || null);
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

  return { rows, meta, loading, loadingMore, error, hasMore, load, loadMore };
}

/** Les étapes servies en liste compacte : rien n'y bouge plus (§8.3). */
const CLOSED_STAGES = ['delivered', 'cancelled'];

function RequestsTab() {
  const navigate = useNavigate();
  const { toast, showToast } = useToast();
  const [stage, setStage] = useState(STAGE_LIVE);
  const [toDiscard, setToDiscard] = useState(null);
  const [discarding, setDiscarding] = useState(false);
  const list = usePagedList(
    (page) => listDeliveryRequests({ stage, page_size: PAGE_SIZE, page }),
    [stage]
  );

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

  const closedStage = CLOSED_STAGES.includes(stage);
  const openDetail = (item) => navigate(`/livraisons/${item.id}`);
  const resumeDraft = (item) => navigate(`/livraisons/nouvelle?brouillon=${item.id}`);

  return (
    <>
      {/* La barre reste au-dessus de la liste, jamais dans son défilement :
          la spécification la veut « toujours visible ». Elle est rendue même
          pendant le chargement — les compteurs de l'appel précédent valent
          mieux qu'une barre qui disparaît à chaque changement d'étape. */}
      <DeliveryStageBar
        items={stageBarItems(list.meta?.stages)}
        selected={stage}
        onSelect={setStage}
      />

      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="text-[13px] font-semibold text-navy">
          {stage === STAGE_LIVE
            ? 'Vos demandes en cours, les plus récentes en haut'
            : stageMeta(stage).label}
        </p>
        {stage !== STAGE_LIVE ? (
          <button
            type="button"
            onClick={() => setStage(STAGE_LIVE)}
            className="shrink-0 cursor-pointer text-xs font-medium text-emerald hover:opacity-80"
          >
            Voir les demandes en cours
          </button>
        ) : null}
      </div>

      {list.loading ? (
        <Spinner />
      ) : list.error || !list.rows.length ? (
        <CenterMessage
          title={list.error ? 'Erreur de chargement' : 'Aucune demande à cette étape'}
          message={
            list.error ||
            (stage === STAGE_LIVE
              ? 'Appuyez sur « Demander un livreur » pour créer votre première demande.'
              : 'Touchez une autre étape dans la barre ci-dessus.')
          }
          action={
            list.error ? (
              <button type="button" onClick={list.load} className="text-sm font-semibold text-emerald cursor-pointer">
                Réessayer
              </button>
            ) : null
          }
        />
      ) : (
        /* Une seule colonne, toute la largeur : c'est ce qui permet de lire
           les adresses en entier (§8.2). */
        <div className="flex flex-col gap-2.5">
          {list.rows.map((item) =>
            closedStage ? (
              <DeliveredDeliveryRow key={item.id} item={item} onOpen={openDetail} />
            ) : (
              <DeliveryStageCard
                key={item.id}
                item={item}
                onOpen={openDetail}
                onResumeDraft={resumeDraft}
                onDiscardDraft={setToDiscard}
                onTrack={openDetail}
              />
            )
          )}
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
