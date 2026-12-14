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
import { deliveryVehiclesWithTariffs, useOrderFees } from '../../hooks/useOrderFees';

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

function Section({ title, subtitle, children }) {
  return (
    <section className="bg-white border border-border rounded-2xl p-4">
      <p className="text-[15px] font-semibold text-navy">{title}</p>
      {subtitle ? <p className="text-xs text-muted">{subtitle}</p> : null}
      <div className="mt-2">{children}</div>
    </section>
  );
}

function Metric({ label, value, danger = false }) {
  return (
    <div className="bg-light-gray rounded-xl px-3 py-2">
      <p className="text-[11px] text-muted">{label}</p>
      <p className={`text-sm font-bold ${danger ? 'text-danger' : 'text-navy'}`}>{value}</p>
    </div>
  );
}

function ProductDetail({ productId }) {
  const orderFees = useOrderFees();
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
  // Sections reprises de koumi-pay PartnerProductDetailScreen : marge, couleurs,
  // livraison et frais, vidéo, détails.
  const margin = Number(product.price || 0) - Number(product.cost_price || 0);
  const promoMargin = product.has_promo ? Number(product.promotional_price || 0) - Number(product.cost_price || 0) : null;
  const productColors = Array.isArray(product.colors) ? product.colors : [];
  const legacyVariants = Array.isArray(product.variants) ? product.variants : [];
  const vehicles = deliveryVehiclesWithTariffs(orderFees.deliveryTariffs);
  const vehicle = vehicles.find((v) => v.id === product.delivery_vehicle) || vehicles[0];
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
            <div className="flex flex-wrap gap-1.5 mt-2">
              <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${product.is_available === false ? 'bg-warning-bg-soft text-warning-text-soft' : 'bg-success-bg text-emerald'}`}>
                {product.is_available === false ? 'Indisponible' : 'Disponible'}
              </span>
              {product.has_promo ? (
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-success-bg text-emerald">Promo</span>
              ) : null}
            </div>
            {product.description ? <p className="text-sm text-navy mt-3 whitespace-pre-line">{product.description}</p> : null}
            {product.is_free_delivery ? (
              <p className="inline-flex items-center gap-1.5 mt-3 text-xs font-medium text-emerald bg-success-bg rounded-full px-3 py-1">
                🚚 Livraison gratuite affichée sur KOUMI
              </p>
            ) : null}
          </section>

          <Section title="Prix et marge" subtitle="Lecture rapide du produit">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <Metric label="Prix vente" value={formatGnf(Number(product.price || 0))} />
              <Metric label="Prix achat" value={formatGnf(Number(product.cost_price || 0))} />
              <Metric label="Marge" value={formatGnf(margin)} danger={margin < 0} />
              <Metric label="Stock" value={String(Number(product.current_stock ?? 0))} />
            </div>
            {product.has_promo ? (
              <div className="mt-3">
                <Info label="Prix promotionnel" value={formatGnf(Number(product.promotional_price || 0))} />
                {promoMargin !== null ? (
                  <div className="flex justify-between gap-4 py-1.5 text-sm border-t border-border">
                    <span className="text-muted">Marge avec promo</span>
                    <span className={promoMargin < 0 ? 'text-danger font-semibold' : 'text-navy'}>{formatGnf(promoMargin)}</span>
                  </div>
                ) : null}
              </div>
            ) : null}
          </Section>

          {product.video || product.video_url ? (
            <Section title="Vidéo">
              {product.video ? (
                <div className="flex items-center gap-3">
                  {product.video.thumbnail_url ? (
                    <img src={resolveApiAssetUrl(product.video.thumbnail_url)} alt="" className="w-20 h-14 rounded-lg object-cover" />
                  ) : (
                    <span className="w-20 h-14 rounded-lg bg-navy text-white flex items-center justify-center">▶</span>
                  )}
                  <span className="text-sm text-navy">Vidéo importée · {product.video.duration_seconds} s</span>
                </div>
              ) : null}
              {product.video_url ? (
                <a href={product.video_url} target="_blank" rel="noreferrer" className="block text-sm text-emerald truncate mt-2">
                  ▶ Lien {product.video_provider === 'tiktok' ? 'TikTok' : 'YouTube'} : {product.video_url}
                </a>
              ) : null}
            </Section>
          ) : null}

          <Section title="Couleurs disponibles" subtitle={productColors.length ? `${productColors.length} couleur(s)` : 'Aucune'}>
            {productColors.length ? (
              <div className="flex flex-wrap gap-2">
                {productColors.map((c, i) => (
                  <span key={i} className="inline-flex items-center gap-1.5 text-sm text-navy bg-light-gray rounded-full px-2.5 py-1">
                    <span className="size-3.5 rounded-full border border-border" style={{ backgroundColor: c.hex || '#CBD5E1' }} />
                    {c.name}
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted">Aucune couleur définie pour ce produit.</p>
            )}
          </Section>

          <Section title="Livraison et frais" subtitle="Paramètres appliqués à chaque commande">
            <Info label="Véhicule de livraison" value={`${vehicle.label} · ${formatGnf(Number(product.delivery_tariff || vehicle.tariff))}`} />
            <Info label="Frais de livraison" value="Livraison payante (à la charge du client)" />
            <Info label="Frais KOUMI (selon barème)" value={formatGnf(Number(product.koumi_fee || 0))} />
            <Info label="Prix affiché sur KOUMI" value={formatGnf(Number(product.koumi_display_price || product.price || 0))} />
            <Info label={`Frais de service KOUMI (${formatGnf(orderFees.serviceFee)})`} value="À la charge du client, en ligne séparée" />
          </Section>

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
            <Info label="Seuil stock bas" value={String(Number(product.low_stock_threshold ?? 0))} />
          </section>

          {legacyVariants.length ? (
            <Section title="Variantes" subtitle={legacyVariants.map((v) => v.name).join(', ')}>
              {legacyVariants.map((v, i) => (
                <div key={i} className="py-1.5">
                  <p className="text-sm font-medium text-navy">{v.name}</p>
                  <div className="flex flex-wrap gap-1.5 mt-1">
                    {(v.values || []).map((val, j) => (
                      <span key={j} className="text-xs bg-light-gray text-navy rounded-full px-2.5 py-0.5">
                        {val}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </Section>
          ) : null}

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
