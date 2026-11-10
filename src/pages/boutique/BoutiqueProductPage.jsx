/**
 * Fiche d'un produit de la boutique — consultation, lien public (copier /
 * partager), retrait de la boutique, désactivation et suppression.
 */
import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AppButton, AppToast, ConfirmModal, useToast } from '../../components/ui';
import { BoutiqueLayout, CenterMessage, PageHeader, Spinner } from '../../components/boutique/BoutiqueLayout';
import { ApiError, resolveApiAssetUrl } from '../../api/client';
import { deactivateProduct, getProduct, reactivateProduct, updateProduct } from '../../api/partnerDomain';
import { deleteProduct } from '../../api/boutiqueOnline';
import { formatGnf } from '../../utils/money';
import { formatViews } from '../../utils/format';
import { copyToClipboard, shareLinks } from '../../utils/shareLinks';

const PRODUCT_LOCKED_MESSAGE =
  'Impossible de supprimer ce produit. Il est lié à des factures existantes. Vous pouvez le désactiver.';

function Info({ label, value }) {
  if (value === null || value === undefined || value === '') return null;
  return (
    <div className="flex justify-between gap-4 py-1.5 text-sm border-t border-border first:border-t-0">
      <span className="text-muted">{label}</span>
      <span className="text-navy text-right">{value}</span>
    </div>
  );
}

function Gallery({ product }) {
  const images = (Array.isArray(product.gallery) && product.gallery.length ? product.gallery : [product.image_url])
    .filter(Boolean)
    .map((url) => resolveApiAssetUrl(url));
  const [index, setIndex] = useState(0);
  if (!images.length) {
    return <div className="aspect-square bg-neutral-bg rounded-2xl flex items-center justify-center text-5xl">📦</div>;
  }
  return (
    <div>
      <img src={images[index] || images[0]} alt={product.name} className="w-full aspect-square object-cover rounded-2xl bg-neutral-bg" />
      {images.length > 1 ? (
        <div className="flex gap-2 mt-2 overflow-x-auto">
          {images.map((src, i) => (
            <button
              key={src}
              type="button"
              onClick={() => setIndex(i)}
              className={`size-16 rounded-xl overflow-hidden border-2 flex-shrink-0 cursor-pointer ${
                i === index ? 'border-emerald' : 'border-transparent'
              }`}
            >
              <img src={src} alt="" className="size-full object-cover" />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function ProductDetail({ productId }) {
  const navigate = useNavigate();
  const { toast, showToast } = useToast();
  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(null);
  const [busy, setBusy] = useState(false);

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

  const link = product?.id ? shareLinks.product(product.id) : '';

  async function copyLink() {
    if (await copyToClipboard(link)) showToast({ message: 'Lien copié : il ouvre cet article sur KOUMI.', type: 'success' });
    else showToast({ message: 'Copie impossible.', type: 'error' });
  }

  async function share() {
    const price = product.promotional_price ? `${formatGnf(product.promotional_price)} (prix promo)` : formatGnf(product.price);
    const text = [`🛍️ ${product.name}`, `💰 Prix : ${price}`].join('\n');
    if (navigator.share) {
      try {
        await navigator.share({ title: product.name, text, url: link });
      } catch {
        // partage annulé
      }
      return;
    }
    copyLink();
  }

  async function run(action) {
    setBusy(true);
    try {
      await action.run();
      setConfirm(null);
      if (action.leave) {
        navigate('/boutique', { replace: true });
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

  const ACTIONS = {
    unlist: {
      title: 'Retirer de la boutique',
      message: 'Ce produit ne sera plus visible dans votre boutique. Il reste dans votre stock, et vous pourrez le republier.',
      confirmText: 'Retirer',
      destructive: true,
      leave: true,
      run: () => updateProduct(product.id, { is_listed_in_shop: false }),
    },
    deactivate: {
      title: 'Désactiver le produit',
      message: 'Le produit restera dans votre stock mais ne sera plus vendable.',
      confirmText: 'Désactiver',
      destructive: true,
      done: 'Produit désactivé.',
      run: () => deactivateProduct(product.id),
    },
    reactivate: {
      title: 'Réactiver le produit',
      message: 'Le produit redevient vendable et visible dans votre boutique.',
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

  if (loading && !product) {
    return (
      <>
        <PageHeader title="Produit" backTo="/boutique" />
        <Spinner />
      </>
    );
  }
  if (!product) {
    return (
      <>
        <PageHeader title="Produit" backTo="/boutique" />
        <CenterMessage message={error || 'Produit introuvable.'} />
      </>
    );
  }

  const promo = product.has_promo && Number(product.promotional_price) > 0;
  const options = Array.isArray(product.variant_options) ? product.variant_options : [];
  const variantName = product.variant_type === 'autre' ? product.variant_type_label || 'Autre' : product.variant_type;
  const canDelete = product.can_delete !== false;
  const current = confirm ? ACTIONS[confirm] : null;

  return (
    <>
      <PageHeader title={product.name} subtitle={product.shop_name || 'Boutique'} backTo="/boutique" />

      {product.is_blocked ? (
        <div className="bg-danger-bg-soft border border-danger-border rounded-2xl p-4 mb-4">
          <p className="text-sm font-semibold text-danger">Retiré de KOUMI par l’administration</p>
          <p className="text-sm text-danger-text mt-1">{product.block_reason || 'Aucun motif renseigné.'}</p>
        </div>
      ) : null}

      <div className="grid gap-5 md:grid-cols-[minmax(0,380px)_1fr] items-start">
        <Gallery product={product} />

        <div className="flex flex-col gap-4">
          <section className="bg-white border border-border rounded-2xl p-4">
            <div className="flex items-baseline gap-3 flex-wrap">
              <span className="text-2xl font-bold text-emerald">{formatGnf(promo ? product.promotional_price : product.price)}</span>
              {promo ? <span className="text-sm text-muted line-through">{formatGnf(product.price)}</span> : null}
            </div>
            {product.koumi_display_price ? (
              <p className="text-xs text-muted mt-1">Prix affiché sur KOUMI : {formatGnf(product.koumi_display_price)}</p>
            ) : null}
            <p className="text-xs text-muted mt-1">
              👁 {formatViews(product.views_count)} · {product.is_active === false ? 'Inactif' : 'Actif'}
            </p>
            {product.description ? <p className="text-sm text-navy mt-3 whitespace-pre-line">{product.description}</p> : null}
          </section>

          <section className="bg-white border border-border rounded-2xl p-4">
            <p className="text-xs font-semibold text-muted mb-2">Lien de l’article</p>
            <div className="flex gap-2">
              <input
                readOnly
                value={link}
                onFocus={(e) => e.target.select()}
                className="flex-1 min-w-0 bg-light-gray border border-border rounded-xl px-3 py-2 text-sm"
              />
              <AppButton label="Copier" variant="secondary" size="sm" onPress={copyLink} />
              <AppButton label="Partager" size="sm" onPress={share} />
            </div>
          </section>

          <section className="bg-white border border-border rounded-2xl p-4">
            <Info
              label="Catégorie KOUMI"
              value={[product.boutique_category_label, product.boutique_subcategory_label].filter(Boolean).join(' › ')}
            />
            <Info label="Rayon interne" value={product.category_name} />
            <Info label="Type" value={product.is_stockable ? 'Produit stockable' : 'Service / hors stock'} />
            {product.is_stockable ? <Info label="Stock" value={Math.round(Number(product.current_stock) || 0)} /> : null}
          </section>

          {options.length ? (
            <section className="bg-white border border-border rounded-2xl p-4">
              <p className="text-[15px] font-semibold text-navy mb-2">Variantes{variantName ? ` — ${variantName}` : ''}</p>
              {options.map((o) => (
                <div key={o.id || o.label} className="flex justify-between gap-3 py-1.5 text-sm border-t border-border first:border-t-0">
                  <span className="text-navy flex-1">{o.label}</span>
                  {product.is_stockable ? <span className="text-muted">Stock : {Math.round(Number(o.stock) || 0)}</span> : null}
                  <span className="font-medium text-navy">{formatGnf(o.price)}</span>
                </div>
              ))}
            </section>
          ) : null}

          <section className="flex flex-col gap-2">
            <AppButton label="Modifier le produit" onPress={() => navigate(`/boutique/produits/${product.id}/modifier`)} />
            <AppButton label="Retirer de la boutique" variant="ghost" onPress={() => setConfirm('unlist')} disabled={busy} />
            {product.is_active === false ? (
              <AppButton label="Réactiver le produit" variant="secondary" onPress={() => setConfirm('reactivate')} disabled={busy} />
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
                  <AppButton label="Désactiver le produit" variant="ghost" onPress={() => setConfirm('deactivate')} disabled={busy} />
                ) : null}
              </>
            ) : null}
          </section>
        </div>
      </div>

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
      <AppToast {...toast} />
    </>
  );
}

export function BoutiqueProductPage() {
  const { productId } = useParams();
  return <BoutiqueLayout>{() => <ProductDetail productId={productId} />}</BoutiqueLayout>;
}
