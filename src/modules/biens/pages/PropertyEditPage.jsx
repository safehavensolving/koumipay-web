/**
 * Modification d'un bien publié (koumi-pay PropertyEditScreen) — même
 * formulaire qu'à la création. Galerie et vidéo importée partent immédiatement ;
 * le reste à l'enregistrement.
 */
import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AppButton, AppModal, AppToast, useToast } from '../../../components/ui';
import { PageHeader, Spinner } from '../../../components/layout/ModulePage';
import { BiensPage } from '../BiensPage';
import { deletePropertyVideo, getProperty, setPropertyAvailability, updateProperty, uploadPropertyVideo } from '../api';
import { errorMessage, modulePaths, serverFieldErrors } from '../constants';
import { ErrorState } from '../components/Common';
import { PropertyForm } from '../form/PropertyForm';
import { HOTEL_PROPERTY_TYPES, SELLER_PROPERTY_TYPES, buildPropertyPayload } from '../form/propertyValues';
import { loadCatalog } from '../useCatalog';

function EditProperty({ propertyId, variant }) {
  const P = modulePaths(variant);
  const navigate = useNavigate();
  const { toast, showToast } = useToast();
  const [catalog, setCatalog] = useState([]);
  const [item, setItem] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [videoUploading, setVideoUploading] = useState(false);
  const [error, setError] = useState('');
  const [serverErrors, setServerErrors] = useState({});
  const [done, setDone] = useState(null);
  const isHotel = item?.property_type === 'hotel_room' || variant === 'hotel';

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [rows, itemRes] = await Promise.all([loadCatalog(), getProperty(propertyId)]);
      setCatalog(rows);
      setItem(itemRes?.data ?? itemRes);
    } catch (e) {
      setLoadError(errorMessage(e, 'Impossible de charger ce bien.'));
    } finally {
      setLoading(false);
    }
  }, [propertyId]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleVideoSelected(video) {
    setVideoUploading(true);
    try {
      await uploadPropertyVideo(propertyId, video.file, video.durationSeconds, video.thumbnail);
      const res = await getProperty(propertyId);
      setItem(res?.data ?? res);
      showToast({ message: 'Vidéo envoyée.', type: 'success' });
    } catch (e) {
      showToast({ message: errorMessage(e, "La vidéo n'a pas pu être envoyée."), type: 'error', duration: 5000 });
    } finally {
      setVideoUploading(false);
    }
  }

  async function handleRemoveExistingVideo() {
    try {
      await deletePropertyVideo(propertyId);
      setItem((prev) => (prev ? { ...prev, video: null } : prev));
    } catch (e) {
      showToast({ message: errorMessage(e, "La vidéo n'a pas pu être supprimée."), type: 'error' });
    }
  }

  async function handleSubmit(values, typeInfo) {
    setSaving(true);
    setError('');
    setServerErrors({});
    const warnings = [];
    try {
      await updateProperty(propertyId, buildPropertyPayload(values, typeInfo, { mode: 'edit' }));
      if (values.availability && values.availability !== item?.availability) {
        try {
          await setPropertyAvailability(propertyId, values.availability);
        } catch {
          warnings.push("le statut de disponibilité n'a pas pu être appliqué");
        }
      }
      setDone({
        title: isHotel ? 'Chambre mise à jour' : 'Bien mis à jour',
        message: warnings.length ? `Les informations sont enregistrées, mais ${warnings.join(' ; ')}.` : 'Les informations ont été enregistrées.',
      });
    } catch (e) {
      const fields = serverFieldErrors(e);
      setServerErrors(fields);
      setError(Object.keys(fields).length ? 'Vérifiez les champs signalés.' : errorMessage(e, 'Erreur réseau.'));
    } finally {
      setSaving(false);
    }
  }

  const backTo = P.detail(propertyId);
  const goToDetail = () => navigate(backTo, { replace: true });

  if (loading) {
    return (
      <>
        <PageHeader title={variant === 'hotel' ? 'Modifier la chambre' : 'Modifier le bien'} backTo={backTo} />
        <Spinner />
      </>
    );
  }
  if (loadError || !item) {
    return (
      <>
        <PageHeader title={variant === 'hotel' ? 'Modifier la chambre' : 'Modifier le bien'} backTo={backTo} />
        <ErrorState message={loadError || 'Bien introuvable.'} onRetry={load} />
      </>
    );
  }

  return (
    <div className="max-w-3xl mx-auto">
      <PageHeader title={isHotel ? 'Modifier la chambre' : 'Modifier le bien'} subtitle={item.title} backTo={backTo} />
      <PropertyForm
        mode="edit"
        catalog={catalog}
        variant={isHotel ? 'hotel' : 'biens'}
        allowedTypes={isHotel ? HOTEL_PROPERTY_TYPES : SELLER_PROPERTY_TYPES}
        propertyId={propertyId}
        initial={item}
        onSubmit={handleSubmit}
        submitting={saving}
        videoUploading={videoUploading}
        globalError={error}
        serverErrors={serverErrors}
        existingVideo={item.video}
        onVideoSelected={handleVideoSelected}
        onRemoveExistingVideo={handleRemoveExistingVideo}
        onCancel={goToDetail}
        onToast={(message, type) => showToast({ message, type })}
      />
      <AppModal visible={Boolean(done)} onClose={goToDetail} title={done?.title}>
        <p className="text-sm text-muted">{done?.message}</p>
        <div className="flex mt-5">
          <AppButton className="flex-1" label="OK" onPress={goToDetail} />
        </div>
      </AppModal>
      <AppToast {...toast} />
    </div>
  );
}

export function PropertyEditPage({ variant = 'biens' }) {
  const { propertyId } = useParams();
  return <BiensPage variant={variant}>{() => <EditProperty propertyId={propertyId} variant={variant} />}</BiensPage>;
}
