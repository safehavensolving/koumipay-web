/**
 * Publier un plat — portage de DishCreateScreen. Enchaînement identique au
 * mobile : POST /restaurant/menu/items/ (champs + 1re photo) → POST …/photos/
 * → PUT …/composition/ → POST …/variants/<id>/image/ → POST …/video/.
 * Un échec après la création est signalé, jamais masqué : le plat existe déjà.
 * Pas de publication sans position (15 oct. 2026) : la carte remplace le formulaire.
 */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppButton, AppModal, AppToast, useToast } from '../../components/ui';
import { PageHeader } from '../../components/layout/ModulePage';
import { LocationRequiredCard, shopHasLocation } from '../../components/boutique/LocationRequired';
import {
  asList,
  createMenuItem,
  getMenuCategories,
  saveMenuItemComposition,
  uploadMenuItemPhotos,
  uploadMenuItemVideo,
  uploadVariantImage,
} from './api';
import { DishForm } from './dishForm/DishForm';
import { VIDEO_MODES, buildCompositionPayload, buildCreatePayload } from './dishForm/dishValues';
import { RestaurantPage } from './shared';
import { errorMessage } from './utils';

function withDetail(e, text) {
  return e?.message ? `${text} (${e.message})` : text;
}

function CreateDish({ shop }) {
  const navigate = useNavigate();
  const { toast, showToast } = useToast();
  const [categories, setCategories] = useState([]);
  const [saving, setSaving] = useState(false);
  const [videoUploading, setVideoUploading] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(null);

  useEffect(() => {
    getMenuCategories({ shopId: shop.id })
      .then((data) => setCategories(asList(data)))
      // le vendeur garde les catégories par défaut
      .catch(() => {});
  }, [shop.id]);

  async function handleSubmit(values) {
    setSaving(true);
    setError('');
    const warnings = [];
    try {
      const created = await createMenuItem(buildCreatePayload(values, shop.id));
      if (!created?.id) throw new Error('Réponse inattendue du serveur.');

      const files = values.images.map((img) => img.file);
      if (files.length > 1) {
        try {
          await uploadMenuItemPhotos(created.id, files.slice(1));
        } catch {
          warnings.push("certaines photos n'ont pas pu être envoyées");
        }
      }

      const composition = buildCompositionPayload(values);
      if (composition.variants.length || composition.supplement_ids.length || composition.accompaniment_ids.length) {
        try {
          const saved = await saveMenuItemComposition(created.id, composition);
          const savedVariants = Array.isArray(saved?.variants) ? saved.variants : [];
          for (const variant of values.variantsEnabled ? values.variants : []) {
            if (!variant.image?.file) continue;
            const match = savedVariants.find((v) => v.name === variant.name.trim());
            if (!match) continue;
            try {
              await uploadVariantImage(created.id, match.id, variant.image.file);
            } catch {
              warnings.push(`la photo de la variante « ${variant.name.trim()} » n'a pas pu être envoyée`);
            }
          }
        } catch (e) {
          warnings.push(withDetail(e, "les options du plat n'ont pas pu être enregistrées"));
        }
      }

      // Vidéo importée : en dernier, la plus lourde.
      if (values.videoMode === VIDEO_MODES.UPLOAD && values.video) {
        setVideoUploading(true);
        try {
          await uploadMenuItemVideo(created.id, values.video.file, values.video.durationSeconds, values.video.thumbnail);
        } catch (e) {
          warnings.push(withDetail(e, "la vidéo n'a pas pu être envoyée"));
        } finally {
          setVideoUploading(false);
        }
      }

      const pendingApproval = shop.is_approved === false;
      if (warnings.length || pendingApproval) {
        setDone({
          id: created.id,
          message:
            (warnings.length
              ? `Le plat a été enregistré, mais ${warnings.join(' ; ')}. Vous pouvez compléter depuis la fiche du plat.`
              : 'Votre plat est enregistré.') +
            (pendingApproval ? ' Il sera visible par les clients dès que KOUMI aura validé votre restaurant.' : ''),
        });
      } else {
        navigate('/restaurant', { replace: true });
      }
    } catch (e) {
      setError(errorMessage(e, 'Une erreur est survenue. Veuillez réessayer.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-3xl mx-auto">
      <PageHeader title="Publier un plat" subtitle={shop.name} backTo="/restaurant" />
      {!shopHasLocation(shop) ? (
        <LocationRequiredCard what="ce plat" />
      ) : (
        <DishForm
          mode="create"
          shopId={shop.id}
          categories={categories}
          onCategoryCreated={(c) => setCategories((prev) => (prev.some((x) => x.id === c.id) ? prev : [...prev, c]))}
          onSubmit={handleSubmit}
          submitting={saving}
          videoUploading={videoUploading}
          globalError={error}
          onCancel={() => navigate('/restaurant')}
          onToast={(message, type) => showToast({ message, type })}
        />
      )}
      <AppModal visible={Boolean(done)} onClose={() => navigate('/restaurant')} title="Plat publié">
        <p className="text-sm text-muted">{done?.message}</p>
        <div className="flex gap-2 mt-5">
          <AppButton label="Retour au restaurant" variant="ghost" className="flex-1" onPress={() => navigate('/restaurant')} />
          <AppButton
            label="Voir le plat"
            className="flex-1"
            onPress={() => navigate(`/restaurant/plats/${done.id}`, { replace: true })}
          />
        </div>
      </AppModal>
      <AppToast {...toast} />
    </div>
  );
}

export function DishCreatePage() {
  return <RestaurantPage>{(shop) => <CreateDish shop={shop} />}</RestaurantPage>;
}
