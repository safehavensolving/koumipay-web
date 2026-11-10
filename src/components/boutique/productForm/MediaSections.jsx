/** Photos et vidéo du formulaire produit, version navigateur. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ConfirmModal } from '../../ui';
import { ApiError, resolveApiAssetUrl } from '../../../api/client';
import { deleteProductPhoto, listProductPhotos, uploadProductPhotos } from '../../../api/partnerDomain';
import { MAX_PRODUCT_PHOTOS, inspectVideoFile } from '../../../utils/productMedia';
import { INPUT } from './FormParts';
import { VIDEO_MODES } from './productValues';

const IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp';

function useFilePicker(onFiles, { accept, multiple }) {
  const ref = useRef(null);
  const input = (
    <input
      ref={ref}
      type="file"
      accept={accept}
      multiple={multiple}
      className="hidden"
      onChange={(e) => {
        const files = Array.from(e.target.files || []);
        e.target.value = '';
        if (files.length) onFiles(files);
      }}
    />
  );
  return [input, () => ref.current?.click()];
}

function Thumb({ src, label, onRemove }) {
  return (
    <div className="relative size-24 rounded-xl overflow-hidden border border-border flex-shrink-0 bg-neutral-bg">
      <img src={src} alt="" className="size-full object-cover" />
      {label ? (
        <span className="absolute bottom-0 inset-x-0 bg-navy/75 text-white text-[10px] text-center py-0.5">{label}</span>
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

/** Création : 1 à 8 photos gardées en mémoire, envoyées à la publication. */
export function NewPhotosPicker({ images, onChange }) {
  const [input, open] = useFilePicker(
    (files) => {
      const next = files.slice(0, MAX_PRODUCT_PHOTOS - images.length).map((file) => ({ file, url: URL.createObjectURL(file) }));
      onChange([...images, ...next]);
    },
    { accept: IMAGE_ACCEPT, multiple: true }
  );
  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <p className="text-xs font-semibold text-navy">Photos du produit</p>
        <p className="text-xs text-muted">
          {images.length}/{MAX_PRODUCT_PHOTOS}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {images.map((img, i) => (
          <Thumb
            key={img.url}
            src={img.url}
            label={i === 0 ? 'Principale' : ''}
            onRemove={() => onChange(images.filter((x) => x !== img))}
          />
        ))}
        {images.length < MAX_PRODUCT_PHOTOS ? <AddTile onClick={open} /> : null}
      </div>
      <p className="text-xs text-muted mt-2">La première photo sera la principale. JPEG, PNG ou WebP.</p>
      {input}
    </div>
  );
}

/** Édition : photo principale (remplacée à l'enregistrement) + galerie mise à jour aussitôt. */
export function EditPhotos({ productId, mainImage, mainImageUrl, clearMainImage, onMainChange, onMainRemove, onToast }) {
  const [mainInput, openMain] = useFilePicker((files) => onMainChange({ file: files[0], url: URL.createObjectURL(files[0]) }), {
    accept: IMAGE_ACCEPT,
    multiple: false,
  });
  const [photos, setPhotos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(null);

  const reload = useCallback(async () => {
    try {
      const json = await listProductPhotos(productId);
      setPhotos(Array.isArray(json?.data) ? json.data : []);
    } catch {
      // galerie illisible : on garde l'état courant
    } finally {
      setLoading(false);
    }
  }, [productId]);

  useEffect(() => {
    reload();
  }, [reload]);

  const [galleryInput, openGallery] = useFilePicker(
    async (files) => {
      const remaining = MAX_PRODUCT_PHOTOS - photos.length;
      if (remaining <= 0) return;
      setBusy(true);
      try {
        await uploadProductPhotos(productId, files.slice(0, remaining));
        await reload();
      } catch (e) {
        onToast?.(e instanceof ApiError ? e.message : "Les photos n'ont pas pu être envoyées.", 'error');
      } finally {
        setBusy(false);
      }
    },
    { accept: IMAGE_ACCEPT, multiple: true }
  );

  async function confirmRemove() {
    setBusy(true);
    try {
      await deleteProductPhoto(productId, removing);
      setPhotos((prev) => prev.filter((p) => p.id !== removing));
    } catch (e) {
      onToast?.(e instanceof ApiError ? e.message : "La photo n'a pas pu être supprimée.", 'error');
    } finally {
      setBusy(false);
      setRemoving(null);
    }
  }

  const mainSrc = mainImage?.url || (clearMainImage ? '' : resolveApiAssetUrl(mainImageUrl));

  return (
    <div className="flex flex-col gap-4">
      <div>
        <p className="text-xs font-semibold text-navy mb-2">Photo principale</p>
        <div className="flex gap-2">
          {mainSrc ? <Thumb src={mainSrc} onRemove={onMainRemove} /> : null}
          <AddTile onClick={openMain} label={mainSrc ? 'Remplacer' : 'Ajouter'} />
        </div>
        {mainInput}
      </div>
      <div>
        <div className="flex items-center justify-between mb-2">
          <p className="text-xs font-semibold text-navy">Galerie</p>
          <p className="text-xs text-muted">
            {photos.length}/{MAX_PRODUCT_PHOTOS}
          </p>
        </div>
        {loading ? (
          <p className="text-sm text-muted">Chargement…</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {photos.map((p) => (
              <Thumb key={p.id} src={resolveApiAssetUrl(p.image_url)} onRemove={busy ? undefined : () => setRemoving(p.id)} />
            ))}
            {photos.length < MAX_PRODUCT_PHOTOS ? <AddTile onClick={openGallery} busy={busy} /> : null}
          </div>
        )}
        <p className="text-xs text-muted mt-2">Les photos de la galerie sont ajoutées ou retirées immédiatement.</p>
        {galleryInput}
      </div>
      <ConfirmModal
        visible={Boolean(removing)}
        title="Supprimer cette photo"
        message="Elle sera retirée de la galerie du produit."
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
 * Vidéo : fichier (MP4/MOV/AVI ≤ 50 Mo ≤ 60 s) ou lien YouTube / TikTok.
 * Une seule des deux options par produit (le serveur retire l'autre).
 */
export function VideoSection({ mode, onModeChange, selected, onSelect, existing, onRemoveExisting, link, onLinkChange, linkError, uploading }) {
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);
  const [input, open] = useFilePicker(
    async (files) => {
      setError('');
      setChecking(true);
      try {
        onSelect(await inspectVideoFile(files[0]));
      } catch (e) {
        setError(e.message);
      } finally {
        setChecking(false);
      }
    },
    { accept: 'video/mp4,video/quicktime,video/x-msvideo,.mp4,.mov,.m4v,.avi', multiple: false }
  );

  const existingUrl = existing ? resolveApiAssetUrl(existing.url || existing.video_url || existing.file_url || '') : '';

  return (
    <div className="flex flex-col gap-3">
      <div className="flex bg-neutral-bg rounded-xl p-1 gap-1 w-fit">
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
            placeholder="https://www.youtube.com/watch?v=… ou https://www.tiktok.com/@…"
            className={INPUT}
          />
          {linkError ? <p className="text-xs text-danger mt-1">{linkError}</p> : null}
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {selected ? (
            <div className="flex items-center gap-3">
              <video src={selected.previewUrl} className="w-40 rounded-xl bg-black" controls muted />
              <div className="text-xs text-muted">
                <p className="text-navy font-medium">{selected.file.name}</p>
                <p>
                  {Math.round(selected.durationSeconds)} s · {(selected.file.size / (1024 * 1024)).toFixed(1)} Mo
                </p>
                <button type="button" onClick={() => onSelect(null)} className="text-danger font-medium mt-1 cursor-pointer">
                  Retirer
                </button>
              </div>
            </div>
          ) : existing ? (
            <div className="flex items-center gap-3">
              {existingUrl ? <video src={existingUrl} className="w-40 rounded-xl bg-black" controls muted /> : <span>🎬</span>}
              <div className="text-xs text-muted">
                <p className="text-navy font-medium">Vidéo actuelle</p>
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
          <p className="text-xs text-muted">MP4, MOV ou AVI — 60 secondes et 50 Mo au plus.</p>
          {error ? <p className="text-xs text-danger">{error}</p> : null}
        </div>
      )}
      {input}
    </div>
  );
}
