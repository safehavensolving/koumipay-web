/**
 * Photos et vidéo d'un bien, version navigateur (koumi-pay
 * DishGalleryPicker / PropertyGalleryEditor / DishVideoSection).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { INPUT } from '../../../components/boutique/productForm/FormParts';
import { resolveApiAssetUrl } from '../../../api/client';
import { deletePropertyPhoto, getPropertyPhotos, setPropertyPrimaryPhoto, uploadPropertyPhotos } from '../api';
import { ConfirmDialog } from '../components/Common';
import { errorMessage } from '../constants';
import { DEFAULT_MAX_PHOTOS, VIDEO_MODES, inspectPropertyVideo } from './propertyValues';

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

function Thumb({ src, badge, onRemove, onStar, starred }) {
  return (
    <div className="relative size-24 rounded-xl overflow-hidden border border-border flex-shrink-0 bg-neutral-bg">
      <img src={src} alt="" className="size-full object-cover" />
      {badge ? <span className="absolute bottom-0 inset-x-0 bg-navy/75 text-white text-[10px] text-center py-0.5">{badge}</span> : null}
      {onStar ? (
        <button
          type="button"
          onClick={onStar}
          aria-label="Choisir comme photo principale"
          title="Photo principale"
          className={`absolute top-1 left-1 size-6 rounded-full text-xs cursor-pointer ${starred ? 'bg-warning-bright text-white' : 'bg-black/60 text-white'}`}
        >
          {starred ? '★' : '☆'}
        </button>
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

function AddTile({ onClick, busy }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      className="size-24 rounded-xl border-2 border-dashed border-emerald/50 text-emerald text-xs font-medium flex flex-col items-center justify-center gap-1 flex-shrink-0 cursor-pointer hover:bg-success-bg/40 disabled:opacity-60"
    >
      {busy ? <span className="size-5 rounded-full border-2 border-emerald border-t-transparent animate-spin" /> : <span className="text-xl">＋</span>}
      Ajouter
    </button>
  );
}

/** Création : photos gardées en mémoire, envoyées après la création du bien. */
export function NewPhotosPicker({ images, onChange, maxPhotos = DEFAULT_MAX_PHOTOS }) {
  const [input, open] = useFilePicker(
    (files) => {
      const next = files.slice(0, maxPhotos - images.length).map((file) => ({ file, url: URL.createObjectURL(file) }));
      onChange([...images, ...next]);
    },
    { accept: IMAGE_ACCEPT, multiple: true }
  );
  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <p className="text-xs font-semibold text-navy">Galerie photo</p>
        <p className="text-xs text-muted">
          {images.length}/{maxPhotos}
        </p>
      </div>
      <p className="text-xs text-muted mb-2">La première photo sera la principale.</p>
      <div className="flex flex-wrap gap-2">
        {images.map((img, i) => (
          <Thumb
            key={img.url}
            src={img.url}
            badge={i === 0 ? 'Principale' : null}
            onRemove={() => onChange(images.filter((_, j) => j !== i))}
            onStar={i === 0 ? null : () => onChange([img, ...images.filter((_, j) => j !== i)])}
          />
        ))}
        {images.length < maxPhotos ? <AddTile onClick={open} /> : null}
      </div>
      {input}
    </div>
  );
}

/** Édition : chaque ajout / suppression / photo principale part tout de suite au serveur. */
export function PropertyGalleryEditor({ propertyId, maxPhotos = DEFAULT_MAX_PHOTOS, onToast }) {
  const [photos, setPhotos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [toRemove, setToRemove] = useState(null);

  const reload = useCallback(async () => {
    try {
      const json = await getPropertyPhotos(propertyId);
      const rows = json?.data ?? json;
      setPhotos(Array.isArray(rows) ? rows : []);
    } catch {
      // la galerie reste telle quelle
    } finally {
      setLoading(false);
    }
  }, [propertyId]);

  useEffect(() => {
    reload();
  }, [reload]);

  const [input, open] = useFilePicker(
    async (files) => {
      const remaining = maxPhotos - photos.length;
      if (remaining <= 0) {
        onToast?.(`${maxPhotos} photos maximum par bien.`, 'error');
        return;
      }
      setBusy(true);
      try {
        await uploadPropertyPhotos(propertyId, files.slice(0, remaining));
        await reload();
      } catch (e) {
        onToast?.(errorMessage(e, "Les photos n'ont pas pu être envoyées."), 'error');
      } finally {
        setBusy(false);
      }
    },
    { accept: IMAGE_ACCEPT, multiple: true }
  );

  async function makePrimary(photo) {
    if (busy || photo.is_primary) return;
    setBusy(true);
    try {
      await setPropertyPrimaryPhoto(propertyId, photo.id);
      await reload();
    } catch (e) {
      onToast?.(errorMessage(e, 'Modification impossible.'), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    const photo = toRemove;
    setBusy(true);
    try {
      await deletePropertyPhoto(propertyId, photo.id);
      setToRemove(null);
      await reload();
    } catch (e) {
      setToRemove(null);
      onToast?.(errorMessage(e, "La photo n'a pas pu être supprimée."), 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <p className="text-xs font-semibold text-navy">Galerie photo</p>
        <p className="text-xs text-muted">
          {photos.length}/{maxPhotos}
        </p>
      </div>
      <p className="text-xs text-muted mb-2">Cliquez sur l'étoile pour choisir la photo principale.</p>
      {loading ? (
        <div className="py-4 flex justify-center">
          <span className="size-6 rounded-full border-4 border-emerald border-t-transparent animate-spin" />
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {photos.map((photo) => (
            <Thumb
              key={photo.id}
              src={resolveApiAssetUrl(photo.image_url)}
              starred={photo.is_primary}
              onStar={() => makePrimary(photo)}
              onRemove={() => !busy && setToRemove(photo)}
            />
          ))}
          {photos.length < maxPhotos ? <AddTile onClick={open} busy={busy} /> : null}
        </div>
      )}
      {input}
      <ConfirmDialog
        visible={Boolean(toRemove)}
        title="Supprimer cette photo"
        message="Elle sera retirée de la galerie du bien."
        confirmText="Supprimer"
        destructive
        busy={busy}
        onConfirm={remove}
        onClose={() => !busy && setToRemove(null)}
      />
    </div>
  );
}

/**
 * Vidéo de présentation : import (MP4/MOV, 90 s max) ou lien YouTube — une
 * seule option par annonce. En édition, l'import part immédiatement.
 */
export function PropertyVideoField({
  mode,
  onModeChange,
  selected,
  onSelect,
  existing,
  onRemoveExisting,
  link,
  onLinkChange,
  linkError,
  uploading,
  maxDurationSeconds,
}) {
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [input, open] = useFilePicker(
    async (files) => {
      setError('');
      setChecking(true);
      try {
        onSelect(await inspectPropertyVideo(files[0], maxDurationSeconds));
      } catch (e) {
        setError(e.message);
      } finally {
        setChecking(false);
      }
    },
    { accept: 'video/mp4,video/quicktime,.mp4,.mov,.m4v', multiple: false }
  );
  const existingThumb = existing?.thumbnail_url ? resolveApiAssetUrl(existing.thumbnail_url) : '';
  const existingUrl = existing?.video_url ? resolveApiAssetUrl(existing.video_url) : '';

  return (
    <div className="flex flex-col gap-3">
      <div className="flex bg-neutral-bg rounded-xl p-1 gap-1 w-fit">
        {[
          [VIDEO_MODES.UPLOAD, 'Importer une vidéo'],
          [VIDEO_MODES.LINK, 'Lien YouTube'],
        ].map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => onModeChange(key)}
            className={`px-3 py-1.5 rounded-lg text-[13px] font-medium cursor-pointer ${mode === key ? 'bg-white text-navy shadow-sm' : 'text-muted'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {mode === VIDEO_MODES.LINK ? (
        <div>
          <input value={link} onChange={(e) => onLinkChange(e.target.value)} placeholder="https://www.youtube.com/watch?v=…" className={INPUT} />
          {linkError ? <p className="text-xs text-danger mt-1">{linkError}</p> : null}
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {selected ? (
            <div className="flex items-center gap-3 flex-wrap">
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
            <div className="flex items-center gap-3 flex-wrap">
              {existingUrl ? (
                <video src={existingUrl} poster={existingThumb || undefined} preload="none" className="w-40 rounded-xl bg-black" controls muted />
              ) : (
                <span className="text-2xl">🎬</span>
              )}
              <div className="text-xs text-muted">
                <p className="text-navy font-medium">Vidéo actuelle</p>
                <p>
                  {existing.duration_seconds} s{existing.is_compressed ? ' · compressée' : ''}
                </p>
                {onRemoveExisting ? (
                  <button type="button" onClick={() => setConfirmRemove(true)} className="text-danger font-medium mt-1 cursor-pointer">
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
          <p className="text-xs text-muted">
            MP4 ou MOV — {maxDurationSeconds} secondes et 80 Mo au plus. La miniature se charge en premier ; la vidéo ne se lance qu'au clic.
            Compression automatique à l'envoi.
          </p>
          {error ? <p className="text-xs text-danger">{error}</p> : null}
        </div>
      )}
      {input}
      <ConfirmDialog
        visible={confirmRemove}
        title="Supprimer la vidéo"
        message="Cette vidéo sera retirée de l'annonce."
        confirmText="Supprimer"
        destructive
        onConfirm={() => {
          setConfirmRemove(false);
          onRemoveExisting?.();
        }}
        onClose={() => setConfirmRemove(false)}
      />
    </div>
  );
}
