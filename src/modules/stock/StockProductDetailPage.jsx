/**
 * Fiche stock d'un produit (portage de StockProductDetailScreen) : stock
 * actuel et statut, informations, prix d'achat modifiable, Inventaire,
 * Historique, modification, réactivation, suppression (Master 2 §1.1) et
 * publication dans la boutique pour un produit du stock interne.
 */
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AppButton, AppModal, ConfirmModal } from '../../components/ui';
import { CenterMessage, PageHeader, Spinner } from '../../components/layout/ModulePage';
import { AmountInput } from '../../components/boutique/productForm/FormParts';
import { ApiError } from '../../api/client';
import { deactivateProduct, getProduct, reactivateProduct, updateProduct } from '../../api/partnerDomain';
import { formatGnf } from '../../utils/money';
import { toDecimalString } from '../../utils/productMedia';
import { deleteProduct } from './api';
import { OccupancyBadge } from './shared';
import { fmtQty, stockStatus, useStock } from './stockUtils';

const PRODUCT_LOCKED_MESSAGE =
  'Impossible de supprimer ce produit. Il est lié à des factures existantes. Vous pouvez le désactiver.';

function InfoRow({ icon, label, value, tone, onEdit }) {
  return (
    <div className="flex items-center gap-3 py-2.5 border-t border-border first:border-t-0">
      <span className="size-8 rounded-lg bg-success-bg flex items-center justify-center text-sm flex-shrink-0">{icon}</span>
      <div className="flex-1 min-w-0">
        <p className="text-xs text-muted">{label}</p>
        <p className={`text-sm font-medium break-words ${tone || 'text-navy'}`}>{value}</p>
      </div>
      {onEdit ? (
        <button
          type="button"
          onClick={onEdit}
          className="text-sm text-muted hover:text-navy border border-border rounded-lg px-2 py-1 cursor-pointer"
          aria-label={`Modifier : ${label}`}
        >
          ✏️
        </button>
      ) : null}
    </div>
  );
}

function ActionTile({ to, icon, label, sub, tone }) {
  return (
    <Link to={to} className="flex-1 min-w-0 bg-white border border-border rounded-2xl p-4 hover:shadow-md transition">
      <span className={`size-11 rounded-xl flex items-center justify-center text-xl ${tone}`}>{icon}</span>
      <p className="text-[15px] font-semibold text-navy mt-2">{label}</p>
      <p className="text-xs text-muted">{sub}</p>
    </Link>
  );
}

export function StockProductDetailPage({ productId }) {
  const navigate = useNavigate();
  const { showToast } = useStock();
  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const [costModal, setCostModal] = useState(false);
  const [newCostPrice, setNewCostPrice] = useState('');
  const [savingCost, setSavingCost] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const json = await getProduct(productId);
      setProduct(json?.data ?? json);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Produit introuvable.');
    } finally {
      setLoading(false);
    }
  }, [productId]);

  useEffect(() => {
    load();
  }, [load]);

  function openCostModal() {
    const current = Number(product.cost_price ?? 0);
    setNewCostPrice(current > 0 ? String(Math.round(current)) : '');
    setCostModal(true);
  }

  async function saveCostPrice() {
    const amount = Number(newCostPrice);
    if (!newCostPrice || Number.isNaN(amount) || amount < 0) {
      showToast({ message: "Entrez un prix d'achat valide.", type: 'error' });
      return;
    }
    setSavingCost(true);
    try {
      await updateProduct(product.id, { cost_price: toDecimalString(String(amount)) });
      await load();
      setCostModal(false);
      showToast({
        message: `Le nouveau prix d'achat est ${formatGnf(amount)}. La valeur du stock a été recalculée automatiquement.`,
        type: 'success',
        duration: 5000,
      });
    } catch (e) {
      showToast({ message: e instanceof ApiError ? e.message : 'Erreur réseau. Réessayez.', type: 'error' });
    } finally {
      setSavingCost(false);
    }
  }

  const ACTIONS = {
    deactivate: {
      title: 'Produit',
      message: 'Voulez-vous désactiver ce produit ?',
      confirmText: 'Désactiver',
      destructive: true,
      done: 'Produit désactivé.',
      run: () => deactivateProduct(product.id),
    },
    reactivate: {
      title: 'Produit',
      message: 'Voulez-vous réactiver ce produit ?',
      confirmText: 'Réactiver',
      done: 'Produit réactivé.',
      run: () => reactivateProduct(product.id),
    },
    remove: {
      title: 'Supprimer le produit',
      message: 'Êtes-vous sûr de vouloir supprimer ce produit ? Cette action est irréversible.',
      confirmText: 'Supprimer',
      destructive: true,
      leave: true,
      run: () => deleteProduct(product.id),
    },
  };

  async function run(action) {
    setBusy(true);
    try {
      await action.run();
      setConfirm(null);
      if (action.leave) {
        showToast({ message: `« ${product.name} » a été retiré définitivement.`, type: 'success' });
        navigate('/stock', { replace: true });
        return;
      }
      showToast({ message: action.done, type: 'success' });
      load();
    } catch (e) {
      const locked = e instanceof ApiError && e.status === 409;
      setConfirm(null);
      showToast({
        message: locked ? PRODUCT_LOCKED_MESSAGE : e instanceof ApiError ? e.message : 'Erreur réseau.',
        type: 'error',
        duration: 6000,
      });
    } finally {
      setBusy(false);
    }
  }

  if (loading && !product) {
    return (
      <>
        <PageHeader title="Détail stock" backTo="/stock" />
        <Spinner />
      </>
    );
  }
  if (!product) {
    return (
      <>
        <PageHeader title="Détail stock" backTo="/stock" />
        <CenterMessage message={error || 'Produit introuvable.'} />
      </>
    );
  }

  const status = stockStatus(product);
  const isStockable = Boolean(product.is_stockable);
  const qty = Number(product.current_stock ?? 0);
  const threshold = Number(product.low_stock_threshold ?? 0);
  const costPrice = Number(product.cost_price ?? 0);
  const stockVal = Math.max(0, qty) * costPrice;
  const canDelete = product.can_delete !== false;
  const current = confirm ? ACTIONS[confirm] : null;
  const historyUrl = `/stock/produits/${product.id}/historique`;

  const stockTone =
    status === 'rupture'
      ? 'bg-danger-bg-soft border-danger-border'
      : status === 'low'
        ? 'bg-warning-bg-soft border-warning-border'
        : 'bg-white border-border';

  return (
    <>
      <PageHeader
        title={product.name}
        subtitle={product.category_name ?? (isStockable ? 'Produit stockable' : 'Service / produit non stockable')}
        backTo="/stock"
      />

      <div className="grid gap-5 md:grid-cols-2 items-start">
        <div className="flex flex-col gap-4">
          {isStockable ? (
            <div className={`rounded-2xl border p-5 text-center ${stockTone}`}>
              <p className="text-sm text-muted">Stock actuel</p>
              <p
                className={`text-4xl font-bold mt-1 ${
                  status === 'rupture' ? 'text-danger' : status === 'low' ? 'text-warning-text' : 'text-navy'
                }`}
              >
                {fmtQty(qty)}
              </p>
              <p className="mt-2">
                {status === 'rupture' ? (
                  <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-danger-bg text-danger-text">
                    ⛔ Rupture de stock
                  </span>
                ) : status === 'low' ? (
                  <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-warning-bg text-warning-text">⚠️ Stock bas</span>
                ) : (
                  <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-success-bg text-success-text">✓ Stock OK</span>
                )}
              </p>
              {product.occupancy ? (
                <div className="mt-2">
                  <OccupancyBadge occupancy={product.occupancy} />
                </div>
              ) : null}
            </div>
          ) : (
            <div className="rounded-2xl border border-border bg-white p-5 text-center">
              <p className="text-3xl">💼</p>
              <p className="text-[15px] font-semibold text-navy mt-2">Service / produit non stockable</p>
              <p className="text-sm text-muted mt-1">
                Cette offre reste disponible pour les ventes et la facturation, sans inventaire ni mouvements de stock.
              </p>
            </div>
          )}

          <section className="bg-white border border-border rounded-2xl p-4">
            <p className="text-[15px] font-semibold text-navy mb-1">Informations</p>
            <InfoRow
              icon={isStockable ? '📦' : '💼'}
              label="Type d'offre"
              value={isStockable ? 'Produit stockable' : 'Service / non stockable'}
            />
            {product.category_name ? <InfoRow icon="🏷️" label="Catégorie" value={product.category_name} /> : null}
            <InfoRow icon="💰" label="Prix de vente" value={formatGnf(product.price)} />
            <InfoRow
              icon="🧾"
              label="Prix d'achat"
              value={costPrice > 0 ? formatGnf(costPrice) : '—'}
              onEdit={isStockable ? openCostModal : undefined}
            />
            {isStockable && threshold > 0 ? <InfoRow icon="🔔" label="Seuil d'alerte" value={fmtQty(threshold)} /> : null}
            {isStockable && stockVal > 0 ? (
              <InfoRow icon="📈" label="Valeur en stock" value={formatGnf(stockVal)} tone="text-emerald" />
            ) : null}
            <InfoRow
              icon={product.is_available ? '✅' : '⛔'}
              label="Disponibilité"
              value={product.is_available ? 'Disponible' : 'Indisponible'}
              tone={product.is_available ? 'text-emerald' : 'text-danger'}
            />
            <InfoRow
              icon="🏪"
              label="Boutique"
              value={product.is_listed_in_shop ? 'Visible en boutique' : 'Stock uniquement'}
              tone={product.is_listed_in_shop ? 'text-emerald' : 'text-muted'}
            />
            {product.barcode ? <InfoRow icon="▮▯" label="Code-barres" value={product.barcode} /> : null}
          </section>
        </div>

        <div className="flex flex-col gap-4">
          <section>
            <p className="text-[15px] font-semibold text-navy mb-2">{isStockable ? 'Actions' : 'Gestion'}</p>
            {!isStockable ? (
              <p className="text-xs rounded-xl px-3 py-2.5 bg-info-bg/50 text-info-text mb-3">
                ℹ️ Aucun inventaire n'est nécessaire pour ce service. Vous pouvez modifier ses informations et l'utiliser
                directement dans les ventes.
              </p>
            ) : null}
            <div className="flex gap-3">
              {isStockable ? (
                <ActionTile
                  to={`/stock/produits/${product.id}/ajuster`}
                  icon="📋"
                  label="Inventaire"
                  sub="Corriger le stock"
                  tone="bg-success-bg"
                />
              ) : null}
              <ActionTile
                to={historyUrl}
                icon="🕘"
                label="Historique"
                sub={isStockable ? 'Mouvements de stock' : 'Ventes de ce service'}
                tone="bg-info-bg"
              />
            </div>
          </section>

          <section className="flex flex-col gap-2">
            <AppButton
              label={isStockable ? 'Modifier les infos stock' : 'Modifier les infos service'}
              variant="ghost"
              icon={<span>✏️</span>}
              onPress={() => navigate(`/stock/produits/${product.id}/modifier`)}
            />
            {product.is_listed_in_shop ? (
              <AppButton
                label="Voir dans la boutique"
                variant="secondary"
                icon={<span>🏪</span>}
                onPress={() => navigate(`/boutique/produits/${product.id}`)}
              />
            ) : product.is_active !== false ? (
              <AppButton
                label="Publier dans la boutique"
                variant="secondary"
                icon={<span>🏪</span>}
                onPress={() => navigate(`/boutique/produits/${product.id}/modifier?intent=publish`)}
              />
            ) : null}
            {product.is_active === false ? (
              <AppButton
                label={busy ? 'Traitement…' : 'Réactiver le produit'}
                variant="secondary"
                icon={<span>↻</span>}
                disabled={busy}
                onPress={() => setConfirm('reactivate')}
              />
            ) : null}
            <button
              type="button"
              disabled={!canDelete || busy}
              onClick={() => setConfirm('remove')}
              className={`py-3 px-5 text-sm rounded-xl font-medium border cursor-pointer disabled:cursor-not-allowed ${
                canDelete ? 'border-danger text-danger hover:bg-danger-bg-soft' : 'border-border text-muted bg-neutral-bg'
              }`}
            >
              {canDelete ? '🗑 Supprimer le produit' : '🔒 Supprimer le produit'}
            </button>
            {!canDelete ? (
              <>
                <p className="text-xs text-warning-text-soft bg-warning-bg-soft border border-warning-border rounded-xl p-3">
                  {PRODUCT_LOCKED_MESSAGE}
                  {product.linked_documents_count
                    ? ` (${product.linked_documents_count} document${product.linked_documents_count > 1 ? 's' : ''} lié${
                        product.linked_documents_count > 1 ? 's' : ''
                      })`
                    : ''}
                </p>
                {product.is_active !== false ? (
                  <AppButton label="Désactiver le produit" variant="ghost" disabled={busy} onPress={() => setConfirm('deactivate')} />
                ) : null}
              </>
            ) : null}
          </section>
        </div>
      </div>

      <AppModal visible={costModal} onClose={() => !savingCost && setCostModal(false)} title="Prix d'achat">
        <p className="text-sm text-muted">
          {product.name} · Quantité en stock : {fmtQty(qty)}
        </p>
        <p className="text-xs font-semibold text-navy mt-4 mb-1.5">Nouveau prix d'achat (GNF)</p>
        <AmountInput value={newCostPrice} onChange={setNewCostPrice} placeholder="Ex : 45 000" />
        {newCostPrice ? (
          <p className="text-sm text-muted mt-3">
            📈 Nouvelle valeur en stock :{' '}
            <span className="font-semibold text-emerald">{formatGnf(Math.max(0, qty) * Number(newCostPrice || 0))}</span>
          </p>
        ) : null}
        <div className="flex gap-2 mt-5">
          <AppButton label="Annuler" variant="ghost" className="flex-1" disabled={savingCost} onPress={() => setCostModal(false)} />
          <AppButton label="Enregistrer" className="flex-1" loading={savingCost} onPress={saveCostPrice} />
        </div>
      </AppModal>

      <ConfirmModal
        visible={Boolean(current)}
        title={current?.title}
        message={current?.message}
        confirmText={current?.confirmText}
        destructive={current?.destructive}
        busy={busy}
        onConfirm={() => run(current)}
        onClose={() => !busy && setConfirm(null)}
      />
    </>
  );
}
