/**
 * Publication d'un bien / d'une chambre (koumi-pay PropertyCreateScreen) :
 * le bien d'abord (JSON), puis la galerie, puis la vidéo importée, puis le
 * statut s'il diffère de « Disponible ». Un échec après la création est
 * signalé, jamais masqué : le bien existe.
 */
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppButton, AppModal, AppToast, useToast } from '../../../components/ui';
import { PageHeader, Spinner } from '../../../components/layout/ModulePage';
import { BiensPage } from '../BiensPage';
import { createProperty, setPropertyAvailability, uploadPropertyPhotos, uploadPropertyVideo } from '../api';
import { errorMessage, modulePaths, serverFieldErrors } from '../constants';
import { ErrorState } from '../components/Common';
import { PropertyForm } from '../form/PropertyForm';
import { HOTEL_PROPERTY_TYPES, SELLER_PROPERTY_TYPES, VIDEO_MODES, buildPropertyPayload } from '../form/propertyValues';
import { useCatalog } from '../useCatalog';

function CreateProperty({ shop, variant }) {
  const isHotel = variant === 'hotel';
  const P = modulePaths(variant);
  const navigate = useNavigate();
  const { toast, showToast } = useToast();
  const { catalog, loading, error: loadError, reload } = useCatalog();
  const [saving, setSaving] = useState(false);
  const [videoUploading, setVideoUploading] = useState(false);
  const [error, setError] = useState('');
  const [serverErrors, setServerErrors] = useState({});
  const [done, setDone] = useState(null);
  const title = isHotel ? 'Ajouter une chambre' : 'Ajouter un bien';

  async function handleSubmit(values, typeInfo) {
    setSaving(true);
    setError('');
    setServerErrors({});
    const warnings = [];
    try {
      const payload = buildPropertyPayload(values, typeInfo, { mode: 'create', shopId: shop.id });
      const res = await createProperty(payload);
      const created = res?.data ?? res;
      if (!created?.id) throw new Error('Réponse inattendue du serveur.');

      if (values.images.length) {
        try {
          await uploadPropertyPhotos(
            created.id,
            values.images.map((img) => img.file)
          );
        } catch {
          warnings.push("les photos n'ont pas pu être envoyées");
        }
      }
      if (values.videoMode === VIDEO_MODES.UPLOAD && values.video) {
        setVideoUploading(true);
        try {
          await uploadPropertyVideo(created.id, values.video.file, values.video.durationSeconds, values.video.thumbnail);
        } catch (videoErr) {
          const detail = videoErr?.errors?.[0]?.message;
          warnings.push(detail ? `la vidéo n'a pas pu être envoyée (${detail})` : "la vidéo n'a pas pu être envoyée");
        } finally {
          setVideoUploading(false);
        }
      }
      if (values.availability && values.availability !== 'available') {
        try {
          await setPropertyAvailability(created.id, values.availability);
        } catch {
          warnings.push("le statut de disponibilité n'a pas pu être appliqué");
        }
      }
      setDone({
        id: created.id,
        title: isHotel ? 'Chambre publiée' : 'Bien publié',
        message: warnings.length
          ? `${isHotel ? 'La chambre' : 'Le bien'} est enregistré${isHotel ? 'e' : ''}, mais ${warnings.join(' ; ')}. Vous pouvez compléter depuis sa fiche.`
          : isHotel
            ? 'Votre chambre est publiée dans KOUMI et disponible à la réservation, en ligne comme à la caisse.'
            : 'Votre bien est publié dans KOUMI.',
      });
    } catch (e) {
      const fields = serverFieldErrors(e);
      setServerErrors(fields);
      setError(Object.keys(fields).length ? 'Vérifiez les champs signalés.' : errorMessage(e, 'Erreur réseau.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-3xl mx-auto">
      <PageHeader title={title} subtitle={shop.name || ''} backTo={P.home} />
      {loading ? (
        <Spinner />
      ) : loadError ? (
        <ErrorState message={loadError} onRetry={reload} />
      ) : (
        <PropertyForm
          mode="create"
          catalog={catalog}
          variant={variant}
          allowedTypes={isHotel ? HOTEL_PROPERTY_TYPES : SELLER_PROPERTY_TYPES}
          defaultType={isHotel ? 'hotel_room' : ''}
          onSubmit={handleSubmit}
          submitting={saving}
          videoUploading={videoUploading}
          globalError={error}
          serverErrors={serverErrors}
          onToast={(message, type) => showToast({ message, type })}
        />
      )}
      <AppModal visible={Boolean(done)} onClose={() => navigate(P.detail(done.id), { replace: true })} title={done?.title}>
        <p className="text-sm text-muted">{done?.message}</p>
        <div className="flex mt-5">
          <AppButton
            className="flex-1"
            label={isHotel ? 'Voir la chambre' : 'Voir le bien'}
            onPress={() => navigate(P.detail(done.id), { replace: true })}
          />
        </div>
      </AppModal>
      <AppToast {...toast} />
    </div>
  );
}

export function PropertyCreatePage({ variant = 'biens' }) {
  return <BiensPage variant={variant}>{(shop) => <CreateProperty shop={shop} variant={variant} />}</BiensPage>;
}
