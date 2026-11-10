/**
 * Fiche d'un plat — portage de DishDetailScreen : lecture complète (galerie,
 * vidéo, catégorie, spécialité, prix barré, options, mise en avant,
 * disponibilité) et édition par le formulaire unique `DishForm`.
 *
 * Ajout web : « Copier le lien » / « Partager » du plat (`/plat/<id>` sur
 * koumiapp.com), selon la règle « Copier et partager le lien d'un article »
 * (8 nov. 2026) — le mobile ne l'a pas encore sur cet écran.
 */
import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AppButton, AppToast, ConfirmModal, useToast } from '../../components/ui';
import { CenterMessage, PageHeader, Spinner } from '../../components/layout/ModulePage';
import { Toggle } from '../../components/boutique/productForm/FormParts';
import { resolveApiAssetUrl } from '../../api/client';
import { formatGnf } from '../../utils/money';
import { formatViews } from '../../utils/format';
import { copyToClipboard } from '../../utils/shareLinks';
import {
  asList,
  deleteMenuItem,
  deleteMenuItemVideo,
  deleteVariantImage,
  getMenuCategories,
  getMenuItemComposition,
  saveMenuItemComposition,
  setMenuItemSponsorship,
  toggleMenuItemStatus,
  updateMenuItem,
  uploadMenuItemVideo,
  uploadVariantImage,
} from './api';
import { DishForm } from './dishForm/DishForm';
import { DishSponsorshipSection } from './dishForm/DishOptions';
import { VIDEO_MODES, buildCompositionPayload, buildUpdatePayload, dishValuesFromApi } from './dishForm/dishValues';
import { DishStatusBadge, RestaurantPage, RetryButton } from './shared';
import { dishPublicLink, errorMessage, shareOrCopy } from './utils';

const PROVIDER_LABELS = { youtube: 'YouTube', tiktok: 'TikTok' };

function Tag({ children, tone }) {
  const cls = tone === 'gold' ? 'bg-amber-100 text-amber-700' : 'bg-neutral-bg text-navy';
  return <span className={`text-xs font-medium px-2.5 py-1 rounded-full ${cls}`}>{children}</span>;
}

function Gallery({ photos, video }) {
  const [index, setIndex] = useState(0);
  const items = [...photos.map((url) => ({ type: 'photo', url })), ...(video?.video_url ? [{ type: 'video', ...video }] : [])];
  if (!items.length) {
    return <div className="aspect-[4/3] rounded-2xl bg-light-gray flex items-center justify-center text-5xl">🍽️</div>;
  }
  const current = items[Math.min(index, items.length - 1)];
  return (
    <div>
      <div className="aspect-[4/3] rounded-2xl overflow-hidden bg-black/5">
        {current.type === 'video' ? (
          <video
            src={resolveApiAssetUrl(current.video_url)}
            poster={current.thumbnail_url ? resolveApiAssetUrl(current.thumbnail_url) : undefined}
            controls
            className="size-full object-contain bg-black"
          />
        ) : (
          <img src={resolveApiAssetUrl(current.url)} alt="" className="size-full object-cover" />
        )}
      </div>
      {items.length > 1 ? (
        <div className="flex gap-2 mt-2 overflow-x-auto pb-1">
          {items.map((item, i) => (
            <button
              key={`${item.type}-${i}`}
              type="button"
              onClick={() => setIndex(i)}
              className={`size-16 rounded-xl overflow-hidden border-2 flex-shrink-0 cursor-pointer ${
                i === index ? 'border-emerald' : 'border-transparent'
              }`}
            >
              {item.type === 'video' ? (
                item.thumbnail_url ? (
                  <span className="relative block size-full">
                    <img src={resolveApiAssetUrl(item.thumbnail_url)} alt="" className="size-full object-cover" />
                    <span className="absolute inset-0 flex items-center justify-center text-white text-xl bg-black/30">▶</span>
                  </span>
                ) : (
                  <span className="size-full bg-navy text-white flex items-center justify-center">▶</span>
                )
              ) : (
                <img src={resolveApiAssetUrl(item.url)} alt="" className="size-full object-cover" />
              )}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function OptionRow({ left, name, right }) {
  return (
    <div className="flex items-center gap-3 py-2 border-t border-border first:border-t-0">
      {left}
      <span className="flex-1 text-sm text-navy">{name}</span>
      <span className="text-sm font-semibold text-navy">{right}</span>
    </div>
  );
}

function DishDetail({ shop, dishId }) {
  const navigate = useNavigate();
  const { toast, showToast } = useToast();
  const [dish, setDish] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [globalError, setGlobalError] = useState('');
  const [categories, setCategories] = useState([]);
  const [videoUploading, setVideoUploading] = useState(false);
  const [sponsorBusy, setSponsorBusy] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [notice, setNotice] = useState('');

  const loadDish = useCallback(async () => {
    try {
      setDish(await getMenuItemComposition(dishId));
      setLoadError('');
    } catch (e) {
      setLoadError(errorMessage(e, 'Impossible de charger le plat.'));
    } finally {
      setLoading(false);
    }
  }, [dishId]);

  useEffect(() => {
    loadDish();
  }, [loadDish]);

  useEffect(() => {
    getMenuCategories({ shopId: shop.id })
      .then((data) => setCategories(asList(data)))
      .catch(() => {});
  }, [shop.id]);

  const toastError = (e, fallback) => showToast({ message: errorMessage(e, fallback), type: 'error', duration: 5000 });

  async function handleToggleStatus() {
    const next = dish.status === 'available' ? 'unavailable' : 'available';
    setStatusBusy(true);
    try {
      const updated = await toggleMenuItemStatus(dish.id, next);
      setDish((prev) => ({ ...prev, ...(updated || { status: next }) }));
    } catch (e) {
      toastError(e, 'Erreur réseau.');
    } finally {
      setStatusBusy(false);
    }
  }

  async function handleToggleSponsorship(enabled) {
    if (sponsorBusy) return;
    setSponsorBusy(true);
    try {
      await setMenuItemSponsorship(dish.id, enabled);
      await loadDish();
    } catch (e) {
      toastError(e, "La mise en avant n'a pas pu être modifiée.");
    } finally {
      setSponsorBusy(false);
    }
  }

  // Édition : la vidéo importée part immédiatement, la fiche est rechargée ensuite.
  async function handleVideoSelected(video) {
    setVideoUploading(true);
    try {
      await uploadMenuItemVideo(dish.id, video.file, video.durationSeconds, video.thumbnail);
      await loadDish();
      showToast({ message: 'Vidéo enregistrée.', type: 'success' });
    } catch (e) {
      toastError(e, "La vidéo n'a pas pu être envoyée.");
    } finally {
      setVideoUploading(false);
    }
  }

  async function handleRemoveExistingVideo() {
    try {
      await deleteMenuItemVideo(dish.id);
      await loadDish();
    } catch (e) {
      toastError(e, "La vidéo n'a pas pu être supprimée.");
    }
  }

  async function handleSave(values) {
    setSaving(true);
    setGlobalError('');
    const warnings = [];
    try {
      // JSON d'abord (les valeurs nulles y sont transmises), puis la photo principale seule en multipart.
      await updateMenuItem(dish.id, buildUpdatePayload(values, dishValuesFromApi(dish)));
      if (values.mainImage?.file) {
        try {
          await updateMenuItem(dish.id, { image: values.mainImage.file });
        } catch {
          warnings.push("la photo principale n'a pas pu être remplacée");
        }
      }
      try {
        const saved = await saveMenuItemComposition(dish.id, buildCompositionPayload(values));
        const savedVariants = Array.isArray(saved?.variants) ? saved.variants : [];
        for (const variant of values.variantsEnabled ? values.variants : []) {
          const match = savedVariants.find((v) => v.name === variant.name.trim());
          if (!match) continue;
          if (variant.image?.file) {
            try {
              await uploadVariantImage(dish.id, match.id, variant.image.file);
            } catch {
              warnings.push(`la photo de la variante « ${variant.name.trim()} » n'a pas pu être envoyée`);
            }
          } else if (variant.removeImage && variant.imageUrl) {
            try {
              await deleteVariantImage(dish.id, match.id);
            } catch {
              warnings.push(`la photo de la variante « ${variant.name.trim()} » n'a pas pu être retirée`);
            }
          }
        }
      } catch (e) {
        warnings.push(
          e?.message
            ? `les options du plat n'ont pas pu être enregistrées (${e.message})`
            : "les options du plat n'ont pas pu être enregistrées"
        );
      }
      if (values.videoMode === VIDEO_MODES.LINK && values.videoUrl.trim() && dish.video) {
        try {
          await deleteMenuItemVideo(dish.id);
        } catch {
          warnings.push("l'ancienne vidéo importée n'a pas pu être retirée");
        }
      }
      await loadDish();
      setEditing(false);
      if (warnings.length) setNotice(`Les modifications sont enregistrées, mais ${warnings.join(' ; ')}.`);
      else showToast({ message: 'Plat enregistré.', type: 'success' });
    } catch (e) {
      setGlobalError(errorMessage(e, 'Erreur lors de la sauvegarde.'));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    setDeleting(true);
    try {
      await deleteMenuItem(dish.id);
      navigate('/restaurant', { replace: true });
    } catch (e) {
      setDeleting(false);
      setConfirmDelete(false);
      toastError(e, 'Erreur réseau.');
    }
  }

  async function copyLink() {
    const ok = await copyToClipboard(dishPublicLink(dish.id));
    showToast(
      ok
        ? { message: 'Lien copié : il ouvre ce plat sur KOUMI.', type: 'success' }
        : { message: 'Copie impossible — sélectionnez le lien à la main.', type: 'error' }
    );
  }

  async function share() {
    const result = await shareOrCopy(dishPublicLink(dish.id), dish.name);
    if (result === 'copied') showToast({ message: 'Lien copié : il ouvre ce plat sur KOUMI.', type: 'success' });
    else if (result === 'failed') showToast({ message: 'Partage impossible sur ce navigateur.', type: 'error' });
  }

  if (loading) {
    return (
      <>
        <PageHeader title="Plat" backTo="/restaurant" />
        <Spinner />
      </>
    );
  }
  if (!dish) {
    return (
      <>
        <PageHeader title="Plat" backTo="/restaurant" />
        <CenterMessage title="Plat introuvable" message={loadError} action={<RetryButton onClick={loadDish} />} />
      </>
    );
  }

  if (editing) {
    return (
      <div className="max-w-3xl mx-auto">
        <PageHeader title="Modifier le plat" subtitle={dish.name} />
        <DishForm
          mode="edit"
          shopId={shop.id}
          dishId={dish.id}
          initial={dish}
          categories={categories}
          onCategoryCreated={(c) => setCategories((prev) => (prev.some((x) => x.id === c.id) ? prev : [...prev, c]))}
          onSubmit={handleSave}
          submitting={saving}
          globalError={globalError}
          videoUploading={videoUploading}
          existingVideo={dish.video}
          onVideoSelected={handleVideoSelected}
          onRemoveExistingVideo={handleRemoveExistingVideo}
          onPhotosChange={loadDish}
          mainImageUrl={dish.image_url}
          sponsorshipStats={dish.sponsorship}
          onCancel={() => {
            setEditing(false);
            setGlobalError('');
          }}
          onToast={(message, type) => showToast({ message, type })}
        />
        <AppToast {...toast} />
      </div>
    );
  }

  const gallery = Array.isArray(dish.gallery) && dish.gallery.length ? dish.gallery : dish.image_url ? [dish.image_url] : [];
  const variants = Array.isArray(dish.variants) ? dish.variants : [];
  const supplements = Array.isArray(dish.supplements) ? dish.supplements : [];
  const accompaniments = Array.isArray(dish.accompaniments) ? dish.accompaniments : [];
  const hasOptions = variants.length || supplements.length || accompaniments.length;

  return (
    <>
      <PageHeader
        title={dish.name}
        subtitle={shop.name}
        backTo="/restaurant"
        actions={<AppButton label="Modifier" icon={<span>✏️</span>} onPress={() => setEditing(true)} />}
      />

      {notice ? (
        <div className="bg-warning-bg-soft border border-warning-border rounded-2xl p-4 mb-4 flex gap-3">
          <p className="flex-1 text-sm text-navy">{notice}</p>
          <button type="button" onClick={() => setNotice('')} className="text-muted cursor-pointer" aria-label="Fermer">
            ✕
          </button>
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[1fr_360px] items-start">
        <div className="flex flex-col gap-4 min-w-0">
          <Gallery photos={gallery} video={dish.video} />

          <section className="bg-white border border-border rounded-2xl p-4">
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-lg font-bold text-navy">{dish.name}</h2>
              <DishStatusBadge status={dish.status} long />
            </div>
            {/* Visibilité côté acheteur — calculée par le serveur, jamais devinée ici. */}
            {typeof dish.is_publicly_visible === 'boolean' && dish.visibility_message ? (
              <p
                className={`text-xs mt-2 rounded-xl px-3 py-2 ${
                  dish.is_publicly_visible ? 'bg-success-bg text-success-text' : 'bg-warning-bg-soft text-warning-text-soft border border-warning-border'
                }`}
              >
                {dish.is_publicly_visible ? '👁 ' : '🙈 '}
                {dish.visibility_message}
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2 mt-3">
              {dish.is_sponsored ? <Tag tone="gold">📣 Sponsorisé</Tag> : null}
              {dish.dish_type?.name ? <Tag>🏷 {dish.dish_type.name}</Tag> : null}
              {dish.category_name ? <Tag>📖 {dish.category_name}</Tag> : null}
              {dish.cuisine_type?.name ? <Tag>🌍 Cuisine {dish.cuisine_type.name.toLowerCase()}</Tag> : null}
            </div>
            <div className="flex items-baseline gap-3 mt-3">
              <span className="text-xl font-bold text-emerald">{formatGnf(dish.price)}</span>
              {dish.original_price ? <span className="text-sm text-muted line-through">{formatGnf(dish.original_price)}</span> : null}
            </div>
            {variants.length ? <p className="text-xs text-muted">Prix de base — remplacé par le prix de la variante choisie.</p> : null}
            <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-sm text-muted">
              {dish.prep_time_minutes > 0 ? <span>🕒 {dish.prep_time_minutes} min de préparation</span> : null}
              <span>👁 {formatViews(dish.views_count)} sur KOUMI</span>
            </div>
            {dish.description ? <p className="text-sm text-navy mt-3 whitespace-pre-line">{dish.description}</p> : null}
          </section>

          {hasOptions ? (
            <section className="bg-white border border-border rounded-2xl p-4 flex flex-col gap-4">
              <h2 className="text-[15px] font-semibold text-navy">Options du plat</h2>
              {variants.length ? (
                <div>
                  <p className="text-xs font-semibold text-muted mb-1">Variantes — le client en choisit une</p>
                  {variants.map((v) => (
                    <OptionRow
                      key={v.id}
                      left={
                        v.image_url ? (
                          <img src={resolveApiAssetUrl(v.image_url)} alt="" className="size-9 rounded-lg object-cover" />
                        ) : (
                          <span className="size-9 rounded-lg bg-light-gray flex items-center justify-center">🍽️</span>
                        )
                      }
                      name={v.name}
                      right={formatGnf(v.price)}
                    />
                  ))}
                </div>
              ) : null}
              {supplements.length ? (
                <div>
                  <p className="text-xs font-semibold text-muted mb-1">Suppléments payants — choix multiple</p>
                  {supplements.map((item) => (
                    <OptionRow key={item.id} left={<span className="text-emerald">⊕</span>} name={item.name} right={`+ ${formatGnf(item.price)}`} />
                  ))}
                </div>
              ) : null}
              {accompaniments.length ? (
                <div>
                  <p className="text-xs font-semibold text-muted mb-1">
                    Accompagnements gratuits — {dish.accompaniment_selection === 'multiple' ? 'plusieurs choix' : 'un seul choix'}
                    {dish.accompaniment_required ? ' · obligatoire' : ' · facultatif'}
                  </p>
                  {accompaniments.map((item) => (
                    <OptionRow key={item.id} left={<span className="text-muted">✓</span>} name={item.name} right={<span className="text-emerald font-medium">Gratuit</span>} />
                  ))}
                </div>
              ) : null}
            </section>
          ) : null}

          {dish.video_url ? (
            <a
              href={dish.video_url}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-3 bg-white border border-border rounded-2xl p-4 hover:shadow-md transition"
            >
              <span className="text-xl">▶️</span>
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-semibold text-navy">Vidéo {PROVIDER_LABELS[dish.video_provider] || 'en ligne'}</span>
                <span className="block text-xs text-muted truncate">{dish.video_url}</span>
              </span>
              <span className="text-muted">↗</span>
            </a>
          ) : null}
        </div>

        <div className="flex flex-col gap-4">
          <section className="bg-white border border-border rounded-2xl p-4">
            <Toggle
              checked={dish.status === 'available'}
              onChange={statusBusy ? () => {} : handleToggleStatus}
              label="Disponible à la commande"
              sub={dish.status === 'available' ? 'Le plat est visible dans le menu.' : 'Le plat est masqué du menu.'}
            />
          </section>

          <section className="bg-white border border-border rounded-2xl p-4">
            <h2 className="text-[15px] font-semibold text-navy mb-2">Lien du plat</h2>
            <p className="text-xs text-muted break-all">{dishPublicLink(dish.id)}</p>
            <div className="flex gap-2 mt-3">
              <AppButton label="Copier le lien" variant="secondary" size="sm" className="flex-1" onPress={copyLink} />
              <AppButton label="Partager" variant="secondary" size="sm" className="flex-1" onPress={share} />
            </div>
            <p className="text-xs text-muted mt-2">Le lien ouvre le plat sur le site KOUMI, avec ou sans l’application.</p>
          </section>

          <section className="bg-white border border-border rounded-2xl p-4">
            <DishSponsorshipSection
              enabled={Boolean(dish.is_sponsored)}
              onToggle={handleToggleSponsorship}
              stats={dish.sponsorship}
              disabled={sponsorBusy}
            />
          </section>

          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="flex items-center justify-center gap-2 rounded-2xl border border-danger-border bg-white text-red-500 text-sm font-semibold py-3 cursor-pointer hover:bg-danger-bg-soft"
          >
            🗑 Supprimer ce plat
          </button>
        </div>
      </div>

      <ConfirmModal
        visible={confirmDelete}
        title="Supprimer ce plat ?"
        message="Cette action est irréversible."
        confirmText="Supprimer"
        destructive
        busy={deleting}
        onConfirm={handleDelete}
        onClose={() => !deleting && setConfirmDelete(false)}
      />
      <AppToast {...toast} />
    </>
  );
}

export function DishDetailPage() {
  const { dishId } = useParams();
  return <RestaurantPage wide>{(shop) => <DishDetail key={dishId} shop={shop} dishId={dishId} />}</RestaurantPage>;
}
