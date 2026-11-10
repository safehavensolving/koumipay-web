/**
 * Fiche d'un bien / d'une chambre côté vendeur (koumi-pay PropertyDetailScreen) :
 * galerie, modération (consultée, jamais modifiée), vidéo, caractéristiques,
 * disponibilité, lien public `https://koumiapp.com/bien/<id>` (copier / partager).
 */
import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AppButton, AppToast, useToast } from '../../../components/ui';
import { PageHeader, Spinner } from '../../../components/layout/ModulePage';
import { resolveApiAssetUrl } from '../../../api/client';
import { copyToClipboard } from '../../../utils/shareLinks';
import { BiensPage } from '../BiensPage';
import { getProperty, setPropertyAvailability } from '../api';
import { AVAILABILITY_OPTIONS, DATE_BASED_PROPERTY_TYPES, errorMessage, modulePaths, propertyShareLink } from '../constants';
import { ErrorState, InfoRow, OptionsModal, RoomOccupancyBadge, Section } from '../components/Common';
import { loadCatalog } from '../useCatalog';

function Gallery({ photos, title }) {
  const [index, setIndex] = useState(0);
  const images = photos.map((p) => ({ id: p.id, src: resolveApiAssetUrl(p.image_url) })).filter((p) => p.src);
  if (!images.length) {
    return (
      <div className="aspect-[4/3] bg-neutral-bg rounded-2xl flex flex-col items-center justify-center text-muted gap-1">
        <span className="text-4xl">🖼️</span>
        <span className="text-sm">Aucune photo</span>
      </div>
    );
  }
  const current = images[Math.min(index, images.length - 1)];
  return (
    <div>
      <img src={current.src} alt={title} className="w-full aspect-[4/3] object-cover rounded-2xl bg-neutral-bg" />
      {images.length > 1 ? (
        <div className="flex gap-2 mt-2 overflow-x-auto">
          {images.map((img, i) => (
            <button
              key={img.id}
              type="button"
              onClick={() => setIndex(i)}
              className={`size-16 rounded-xl overflow-hidden border-2 flex-shrink-0 cursor-pointer ${i === index ? 'border-emerald' : 'border-transparent'}`}
            >
              <img src={img.src} alt="" className="size-full object-cover" />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function PropertyDetail({ propertyId, variant }) {
  const P = modulePaths(variant);
  const navigate = useNavigate();
  const { toast, showToast } = useToast();
  const [item, setItem] = useState(null);
  const [typeInfo, setTypeInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [availabilityOpen, setAvailabilityOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await getProperty(propertyId);
      const data = res?.data ?? res;
      setItem(data);
      const catalog = await loadCatalog().catch(() => []);
      setTypeInfo(catalog.find((entry) => entry.value === data?.property_type) || null);
    } catch (e) {
      setError(errorMessage(e, 'Impossible de charger ce bien.'));
    } finally {
      setLoading(false);
    }
  }, [propertyId]);

  useEffect(() => {
    load();
  }, [load]);

  const link = propertyShareLink(propertyId);

  async function copyLink() {
    if (await copyToClipboard(link)) showToast({ message: 'Lien copié : collez-le où vous voulez, il ouvre ce bien sur KOUMI.', type: 'success' });
    else showToast({ message: `Copie impossible : ${link}`, type: 'error', duration: 6000 });
  }

  async function share() {
    if (navigator.share) {
      try {
        await navigator.share({ title: item.title, text: `${item.title} — ${item.price_display}`, url: link });
      } catch {
        // partage annulé
      }
      return;
    }
    copyLink();
  }

  async function changeAvailability(value) {
    setBusy(true);
    try {
      const res = await setPropertyAvailability(propertyId, value);
      const next = res?.data ?? res;
      setItem((prev) => (next && next.id ? next : { ...prev, availability: value }));
      setAvailabilityOpen(false);
      showToast({ message: 'Disponibilité mise à jour.', type: 'success' });
    } catch (e) {
      setAvailabilityOpen(false);
      showToast({ message: errorMessage(e, 'Échec.'), type: 'error', duration: 5000 });
    } finally {
      setBusy(false);
    }
  }

  const fallbackTitle = variant === 'hotel' ? 'Chambre' : 'Bien';
  if (loading && !item) {
    return (
      <>
        <PageHeader title={fallbackTitle} backTo={P.list} />
        <Spinner />
      </>
    );
  }
  if (error || !item) {
    return (
      <>
        <PageHeader title={fallbackTitle} backTo={P.list} />
        <ErrorState message={error || 'Bien introuvable.'} onRetry={load} />
      </>
    );
  }

  const photos = item.photos || [];
  const isDateBased = typeInfo?.is_date_based ?? DATE_BASED_PROPERTY_TYPES.includes(item.property_type);
  const uploadedVideo = item.video || null;
  const videoLink = item.video_url || '';
  const videoHref = uploadedVideo?.video_url ? resolveApiAssetUrl(uploadedVideo.video_url) : videoLink;
  const availabilityOptions = (typeInfo?.availability_options || []).length ? typeInfo.availability_options : AVAILABILITY_OPTIONS;
  const amenities = item.amenities_display || item.amenities || [];

  return (
    <>
      <PageHeader title={item.title} subtitle={item.type_label} backTo={P.list} />

      <div className="grid gap-5 md:grid-cols-[minmax(0,420px)_1fr] items-start">
        <div className="flex flex-col gap-4">
          <Gallery photos={photos} title={item.title} />
          {uploadedVideo || videoLink ? (
            <a
              href={videoHref}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-3 bg-white border border-border rounded-2xl p-3 hover:bg-light-gray"
            >
              {uploadedVideo?.thumbnail_url ? (
                <img src={resolveApiAssetUrl(uploadedVideo.thumbnail_url)} alt="" className="w-20 h-14 rounded-lg object-cover bg-black" />
              ) : (
                <span className="w-20 h-14 rounded-lg bg-navy text-white flex items-center justify-center">▶</span>
              )}
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-semibold text-navy">
                  {uploadedVideo ? 'Vidéo de présentation importée' : 'Vidéo de présentation YouTube'}
                </span>
                <span className="block text-xs text-muted truncate">
                  {uploadedVideo ? `${uploadedVideo.duration_seconds} s${uploadedVideo.is_compressed ? ' · compressée' : ''}` : videoLink}
                </span>
              </span>
              <span className="text-muted">↗</span>
            </a>
          ) : null}
        </div>

        <div className="flex flex-col gap-4">
          {item.moderation_status !== 'approved' ? (
            <div
              className={`rounded-2xl p-4 border ${
                item.moderation_status === 'rejected' || item.moderation_status === 'blocked'
                  ? 'bg-danger-bg-soft border-danger-border'
                  : 'bg-warning-bg-soft border-warning-border'
              }`}
            >
              <p className="text-sm font-semibold text-navy">{item.moderation_label}</p>
              <p className="text-sm text-muted mt-1">{item.rejection_reason || "Ce bien n'est pas encore visible dans Koumi."}</p>
            </div>
          ) : null}

          <Section>
            <p className="text-2xl font-bold text-emerald">{item.price_display}</p>
            <div className="flex flex-wrap items-center gap-2 mt-1">
              <span className="text-sm text-navy font-medium">{item.availability_label}</span>
              {item.occupancy ? <RoomOccupancyBadge occupancy={item.occupancy} /> : null}
            </div>
            {item.description ? <p className="text-sm text-navy mt-3 whitespace-pre-line">{item.description}</p> : null}
          </Section>

          <Section title="Lien de l’annonce">
            <div className="flex flex-wrap gap-2">
              <input
                readOnly
                value={link}
                onFocus={(e) => e.target.select()}
                className="flex-1 min-w-0 basis-48 bg-light-gray border border-border rounded-xl px-3 py-2 text-sm"
              />
              <AppButton label="Copier le lien" variant="secondary" size="sm" onPress={copyLink} />
              <AppButton label="Partager" size="sm" onPress={share} />
            </div>
          </Section>

          <div className="flex flex-wrap gap-2">
            <AppButton label="Modifier" icon={<span>✏️</span>} onPress={() => navigate(P.edit(propertyId))} />
            {isDateBased ? (
              <AppButton label="Calendrier" variant="secondary" icon={<span>🗓️</span>} onPress={() => navigate(P.calendar(propertyId))} />
            ) : null}
            <AppButton label="Disponibilité" variant="ghost" icon={<span>⇄</span>} onPress={() => setAvailabilityOpen(true)} />
            <AppButton
              label={variant === 'hotel' ? 'Réservations' : 'Demandes'}
              variant="ghost"
              icon={<span>📥</span>}
              onPress={() => navigate(`${P.requests}?bien=${encodeURIComponent(propertyId)}`)}
            />
            {variant === 'hotel' && item.catalog_product?.id && item.availability === 'available' ? (
              <AppButton
                label="Réserver"
                variant="secondary"
                icon={<span>📅</span>}
                onPress={() => navigate(`/venterapide?reserveProductId=${encodeURIComponent(item.catalog_product.id)}`)}
              />
            ) : null}
          </div>

          {(item.characteristics_display || []).length ? (
            <Section title="Caractéristiques">
              {item.characteristics_display.map((c) => (
                <InfoRow key={c.key} label={c.label} value={c.display ?? (typeof c.value === 'boolean' ? (c.value ? 'Oui' : 'Non') : c.value)} />
              ))}
            </Section>
          ) : null}

          {amenities.length ? (
            <Section title={variant === 'hotel' ? 'Ce que propose cette chambre' : 'Ce que propose ce bien'}>
              <p className="text-sm text-navy">
                {amenities.map((a) => (typeof a === 'string' ? a : a.label)).join(' · ')}
              </p>
            </Section>
          ) : null}

          {(item.documents_display || []).length ? (
            <Section title="Documents disponibles">
              <p className="text-sm text-navy">{item.documents_display.map((d) => (typeof d === 'string' ? d : d.label)).join(' · ')}</p>
            </Section>
          ) : null}

          <Section title="Localisation">
            <InfoRow label="Ville" value={item.city} />
            <InfoRow label="Commune" value={item.commune} />
            <InfoRow label="Quartier" value={item.district} />
            <InfoRow label="Adresse" value={item.address} />
            <InfoRow label="Coordonnées" value={item.latitude && item.longitude ? `${item.latitude}, ${item.longitude}` : null} />
          </Section>

          <Section title="Activité">
            <InfoRow label="Demandes reçues" value={item.requests_count} />
            <InfoRow label="Vues" value={item.views_count ?? 0} />
            <InfoRow label="Favoris" value={item.favorites_count} />
          </Section>
        </div>
      </div>

      <OptionsModal
        visible={availabilityOpen}
        title="Changer la disponibilité"
        subtitle={item.title}
        options={availabilityOptions}
        current={item.availability}
        busy={busy}
        onSelect={changeAvailability}
        onClose={() => !busy && setAvailabilityOpen(false)}
      />
      <AppToast {...toast} />
    </>
  );
}

export function PropertyDetailPage({ variant = 'biens' }) {
  const { propertyId } = useParams();
  return <BiensPage variant={variant}>{() => <PropertyDetail propertyId={propertyId} variant={variant} />}</BiensPage>;
}
