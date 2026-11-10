/**
 * Photos et vidéo d'un plat, version navigateur — portage de
 * DishGalleryPicker, DishMediaEditor et DishVideoSection (koumi-pay).
 * Pas de caméra : `<input type="file">`.
 */
import { useCallback, useEffect, useState } from 'react';
import { ConfirmModal } from '../../../components/ui';
import { resolveApiAssetUrl } from '../../../api/client';
import { inspectVideoFile, videoLinkProvider } from '../../../utils/productMedia';
import { INPUT } from '../../../components/boutique/productForm/FormParts';
import { asList, deleteMenuItemPhoto, getMenuItemPhotos, uploadMenuItemPhotos } from '../api';
import { errorMessage } from '../utils';
import { MAX_DISH_PHOTOS, VIDEO_MODES } from './dishValues';
import { IMAGE_ACCEPT, useFilePicker } from './filePicker';

const DISH_VIDEO_EXTENSIONS = ['mp4', 'mov', 'm4v'];
const PROVIDER_LABELS = { youtube: 'YouTube', tiktok: 'TikTok' };

function Thumb({ src, badge, onRemove, onClick, title }) {
  return (
    <div className="relative size-24 rounded-xl overflow-hidden border border-border flex-shrink-0 bg-neutral-bg">
      <button type="button" onClick={onClick} disabled={!onClick} title={title} className="size-full cursor-pointer disabled:cursor-default">
        <img src={src} alt="" className="size-full object-cover" />
      </button>
      {badge ? (
        <span className="absolute bottom-0 inset-x-0 bg-navy/75 text-white text-[10px] text-center py-0.5 pointer-events-none">
          {badge}
        </span>
      ) : null}
      {onRemove ? (
        <button
          type="button"
          onClick={onRemove}
          aria-label="Retirer la photo"
          className="absolute top-1 right-1 size-6 rounded-full bg-black/60 text-white text-xs cursor-pointer"
        >
          ✕
        </button>
      ) : null}
    </div>
  );
}

function AddTile({ onClick, busy, label = 'Ajouter' }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      className="size-24 rounded-xl border-2 border-dashed border-emerald/50 text-emerald text-xs font-medium flex flex-col items-center justify-center gap-1 flex-shrink-0 cursor-pointer hover:bg-success-bg/40 disabled:opacity-60"
    >
      {busy ? <span className="size-5 rounded-full border-2 border-emerald border-t-transparent animate-spin" /> : <span className="text-xl">＋</span>}
      {label}
    </button>
  );
}

/** Création : 1 à 8 photos gardées en mémoire ; un clic sur une vignette la rend principale. */
export function NewDishPhotos({ images, onChange }) {
  const [input, open] = useFilePicker(
    (files) => {
      const next = files.slice(0, MAX_DISH_PHOTOS - images.length).map((file) => ({ file, url: URL.createObjectURL(file) }));
      onChange([...images, ...next]);
    },
    { accept: IMAGE_ACCEPT, multiple: true }
  );
  function makePrimary(index) {
    if (index === 0) return;
    const next = [...images];
    const [picked] = next.splice(index, 1);
    onChange([picked, ...next]);
  }
  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <p className="text-xs font-semibold text-navy">Photos</p>
        <p className="text-xs text-muted">
          {images.length}/{MAX_DISH_PHOTOS}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {images.map((img, i) => (
          <Thumb
            key={img.url}
            src={img.url}
            badge={i === 0 ? 'Principale' : ''}
            title={i === 0 ? 'Photo principale' : 'Définir comme photo principale'}
            onClick={i === 0 ? undefined : () => makePrimary(i)}
            onRemove={() => onChange(images.filter((x) => x !== img))}
          />
        ))}
        {images.length < MAX_DISH_PHOTOS ? <AddTile onClick={open} label={images.length ? 'Ajouter' : 'Ajouter des images'} /> : null}
      </div>
      <p className="text-xs text-muted mt-2">
        La première photo sera la principale (cliquez sur une vignette pour la mettre en tête). JPEG, PNG ou WebP.
      </p>
      {input}
    </div>
  );
}

/** Édition : photo principale (remplacée à l'enregistrement) + galerie mise à jour aussitôt. */
export function EditDishPhotos({ dishId, mainImage, mainImageUrl, onMainChange, onPhotosChange, onToast }) {
  const [mainInput, openMain] = useFilePicker((files) => onMainChange({ file: files[0], url: URL.createObjectURL(files[0]) }), {
    accept: IMAGE_ACCEPT,
  });
  const [photos, setPhotos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(null);

  const reload = useCallback(async () => {
    try {
      setPhotos(asList(await getMenuItemPhotos(dishId)));
    } catch {
      // galerie illisible : la photo principale reste affichée
    } finally {
      setLoading(false);
    }
  }, [dishId]);

  useEffect(() => {
    reload();
  }, [reload]);

  const [galleryInput, openGallery] = useFilePicker(
    async (files) => {
      const remaining = MAX_DISH_PHOTOS - photos.length;
      if (remaining <= 0) {
        onToast?.(`${MAX_DISH_PHOTOS} photos maximum par plat.`, 'error');
        return;
      }
      setBusy(true);
      try {
        await uploadMenuItemPhotos(dishId, files.slice(0, remaining));
        await reload();
        onPhotosChange?.();
      } catch (e) {
        onToast?.(errorMessage(e, "Les photos n'ont pas pu être envoyées."), 'error');
      } finally {
        setBusy(false);
      }
    },
    { accept: IMAGE_ACCEPT, multiple: true }
  );

  async function confirmRemove() {
    setBusy(true);
    try {
      await deleteMenuItemPhoto(dishId, removing);
      setPhotos((prev) => prev.filter((p) => p.id !== removing));
      onPhotosChange?.();
    } catch (e) {
      onToast?.(errorMessage(e, "La photo n'a pas pu être supprimée."), 'error');
    } finally {
      setBusy(false);
      setRemoving(null);
    }
  }

  const mainSrc = mainImage?.url || resolveApiAssetUrl(mainImageUrl || '');

  return (
    <div className="flex flex-col gap-4">
      <div>
        <p className="text-xs font-semibold text-navy mb-2">Photo principale</p>
        <div className="flex gap-2">
          {mainSrc ? <Thumb src={mainSrc} onRemove={mainImage ? () => onMainChange(null) : undefined} /> : null}
          <AddTile onClick={openMain} label={mainSrc ? 'Remplacer' : 'Ajouter'} />
        </div>
        {mainImage ? <p className="text-xs text-muted mt-1">Nouvelle photo : remplacée à l’enregistrement.</p> : null}
        {mainInput}
      </div>
      <div>
        <div className="flex items-center justify-between mb-2">
          <p className="text-xs font-semibold text-navy">Photos du plat</p>
          <p className="text-xs text-muted">
            {photos.length}/{MAX_DISH_PHOTOS}
          </p>
        </div>
        {loading ? (
          <p className="text-sm text-muted">Chargement…</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {photos.map((p) => (
              <Thumb key={p.id} src={resolveApiAssetUrl(p.image_url)} onRemove={busy ? undefined : () => setRemoving(p.id)} />
            ))}
            {photos.length < MAX_DISH_PHOTOS ? <AddTile onClick={openGallery} busy={busy} /> : null}
          </div>
        )}
        <p className="text-xs text-muted mt-2">Les photos de la galerie sont ajoutées ou retirées immédiatement.</p>
        {galleryInput}
      </div>
      <ConfirmModal
        visible={Boolean(removing)}
        title="Supprimer cette photo"
        message="Elle sera retirée de la galerie du plat."
        confirmText="Supprimer"
        destructive
        busy={busy}
        onConfirm={confirmRemove}
        onClose={() => !busy && setRemoving(null)}
      />
    </div>
  );
}

/**
 * Vidéo du plat : fichier MP4 / MOV (≤ 50 Mo, ≤ 60 s) ou lien YouTube / TikTok.
 * Une seule des deux options (le serveur retire l'autre).
 */
export function DishVideoSection({ mode, onModeChange, selected, onSelect, existing, onRemoveExisting, link, onLinkChange, linkError, uploading }) {
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);
  const [input, open] = useFilePicker(
    async (files) => {
      setError('');
      const ext = String(files[0].name || '').split('.').pop().toLowerCase();
      if (!DISH_VIDEO_EXTENSIONS.includes(ext)) {
        setError('Format vidéo non pris en charge : envoyez un fichier MP4 ou MOV.');
        return;
      }
      setChecking(true);
      try {
        onSelect(await inspectVideoFile(files[0]));
      } catch (e) {
        setError(e.message);
      } finally {
        setChecking(false);
      }
    },
    { accept: 'video/mp4,video/quicktime,.mp4,.mov,.m4v' }
  );

  const provider = videoLinkProvider(link);
  const existingUrl = existing ? resolveApiAssetUrl(existing.video_url || '') : '';

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-muted">Optionnelle mais fortement recommandée : une vidéo augmente les commandes.</p>
      <div className="flex flex-wrap bg-neutral-bg rounded-xl p-1 gap-1 w-fit">
        {[
          [VIDEO_MODES.UPLOAD, 'Importer une vidéo'],
          [VIDEO_MODES.LINK, 'Lien YouTube / TikTok'],
        ].map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => onModeChange(key)}
            className={`px-3 py-1.5 rounded-lg text-[13px] font-medium cursor-pointer ${
              mode === key ? 'bg-white text-navy shadow-sm' : 'text-muted'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {mode === VIDEO_MODES.LINK ? (
        <div>
          <input
            value={link}
            onChange={(e) => onLinkChange(e.target.value)}
            placeholder="https://youtube.com/… ou https://tiktok.com/…"
            inputMode="url"
            className={INPUT}
          />
          {linkError ? (
            <p className="text-xs text-danger mt-1">{linkError}</p>
          ) : provider && PROVIDER_LABELS[provider] ? (
            <p className="text-xs text-emerald mt-1">
              ✓ Lien {PROVIDER_LABELS[provider]} reconnu — la vidéo sera lue depuis {PROVIDER_LABELS[provider]}.
            </p>
          ) : (
            <p className="text-xs text-muted mt-1">
              Seuls les liens YouTube (youtube.com, youtu.be) et TikTok (tiktok.com) sont acceptés. Pas de limite de taille.
            </p>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {selected ? (
            <div className="flex flex-wrap items-center gap-3">
              <video src={selected.previewUrl} className="w-40 rounded-xl bg-black" controls muted />
              <div className="text-xs text-muted">
                <p className="text-navy font-medium break-all">{selected.file.name}</p>
                <p>
                  {Math.round(selected.durationSeconds)} s · {(selected.file.size / (1024 * 1024)).toFixed(1)} Mo
                </p>
                <button type="button" onClick={() => onSelect(null)} className="text-danger font-medium mt-1 cursor-pointer">
                  Retirer
                </button>
              </div>
            </div>
          ) : existing ? (
            <div className="flex flex-wrap items-center gap-3">
              {existingUrl ? (
                <video src={existingUrl} poster={resolveApiAssetUrl(existing.thumbnail_url || '') || undefined} className="w-40 rounded-xl bg-black" controls muted />
              ) : (
                <span>🎬</span>
              )}
              <div className="text-xs text-muted">
                <p className="text-navy font-medium">Vidéo actuelle</p>
                {existing.duration_seconds ? <p>{Math.round(existing.duration_seconds)} s</p> : null}
                {onRemoveExisting ? (
                  <button type="button" onClick={onRemoveExisting} className="text-danger font-medium mt-1 cursor-pointer">
                    Supprimer la vidéo
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}
          <button
            type="button"
            onClick={open}
            disabled={checking || uploading}
            className="w-fit px-4 py-2.5 rounded-xl border border-emerald text-emerald text-sm font-medium cursor-pointer hover:bg-success-bg/40 disabled:opacity-60"
          >
            {uploading ? 'Envoi de la vidéo…' : checking ? 'Lecture de la vidéo…' : selected || existing ? 'Choisir une autre vidéo' : 'Choisir une vidéo'}
          </button>
          <p className="text-xs text-muted">MP4 ou MOV — 60 secondes et 50 Mo au plus.</p>
          {error ? <p className="text-xs text-danger">{error}</p> : null}
        </div>
      )}
      {input}
    </div>
  );
}
