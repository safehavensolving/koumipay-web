/**
 * « Publier dans la boutique » — nouveau produit. Enchaînement identique au
 * mobile : POST /products/ (champs + 1re photo) → POST …/photos/ (le reste)
 * → POST …/video/. Un échec après la création est signalé, jamais masqué.
 */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppButton, AppModal, AppToast, useToast } from '../../components/ui';
import { BoutiqueLayout, PageHeader } from '../../components/boutique/BoutiqueLayout';
import { LocationRequiredCard, shopHasLocation } from '../../components/boutique/LocationRequired';
import { ProductForm } from '../../components/boutique/productForm/ProductForm';
import { createProductCategory } from '../../modules/stock/api';
import { VIDEO_MODES, buildProductPayload } from '../../components/boutique/productForm/productValues';
import { ApiError, extractPagedResults } from '../../api/client';
import { createProduct, listProductCategories, uploadProductPhotos, uploadProductVideo } from '../../api/partnerDomain';

function CreateProduct({ shop }) {
  const navigate = useNavigate();
  const { toast, showToast } = useToast();
  const [internalCategories, setInternalCategories] = useState([]);
  const [saving, setSaving] = useState(false);
  const [videoUploading, setVideoUploading] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(null);

  useEffect(() => {
    listProductCategories({ shop_id: shop.id, is_active: 'true', page_size: 100 })
      .then((json) => setInternalCategories(extractPagedResults(json).results))
      .catch(() => setInternalCategories([]));
  }, [shop.id]);

  async function handleSubmit(values) {
    setSaving(true);
    setError('');
    const warnings = [];
    try {
      const files = values.images.map((img) => img.file);
      const response = await createProduct({ shop_id: shop.id, ...buildProductPayload(values, { mode: 'create' }), image: files[0] });
      const product = response?.data;
      if (!product?.id) throw new Error('Réponse inattendue du serveur.');

      if (files.length > 1) {
        try {
          await uploadProductPhotos(product.id, files.slice(1));
        } catch {
          warnings.push("certaines photos n'ont pas pu être envoyées");
        }
      }
      if (values.videoMode === VIDEO_MODES.UPLOAD && values.video) {
        setVideoUploading(true);
        try {
          await uploadProductVideo(product.id, values.video.file, values.video.durationSeconds, values.video.thumbnail);
        } catch (e) {
          warnings.push(
            e instanceof ApiError && e.message ? `la vidéo n'a pas pu être envoyée (${e.message})` : "la vidéo n'a pas pu être envoyée"
          );
        } finally {
          setVideoUploading(false);
        }
      }
      setDone({
        id: product.id,
        message: warnings.length
          ? `Le produit est publié, mais ${warnings.join(' ; ')}. Vous pouvez compléter depuis sa fiche.`
          : 'Le produit a été ajouté au catalogue.',
      });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Erreur réseau. Veuillez réessayer.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-3xl mx-auto">
      <PageHeader title="Publier dans la boutique" subtitle={shop.name} backTo="/boutique" />
      {!shopHasLocation(shop) ? (
        <LocationRequiredCard what="ce produit" />
      ) : (
        <ProductForm
          mode="create"
          internalCategories={internalCategories}
          onCreateInternalCategory={async (name) => {
            const json = await createProductCategory({ shop_id: shop.id, name, category_type: 'stockable' });
            const created = json?.data;
            if (created?.id) setInternalCategories((prev) => [...prev, created]);
            showToast({ message: `Rayon « ${name} » créé.`, type: 'success' });
            return created;
          }}
          onSubmit={handleSubmit}
          submitting={saving}
          videoUploading={videoUploading}
          globalError={error}
          onCancel={() => navigate('/boutique')}
          onToast={(message, type) => showToast({ message, type })}
        />
      )}
      <AppModal visible={Boolean(done)} onClose={() => navigate('/boutique')} title="Produit publié">
        <p className="text-sm text-muted">{done?.message}</p>
        <div className="flex gap-2 mt-5">
          <AppButton label="Retour boutique" variant="ghost" className="flex-1" onPress={() => navigate('/boutique')} />
          <AppButton label="Voir le produit" className="flex-1" onPress={() => navigate(`/boutique/produits/${done.id}`, { replace: true })} />
        </div>
      </AppModal>
      <AppToast {...toast} />
    </div>
  );
}

export function ProductCreatePage() {
  return <BoutiqueLayout>{(shop) => <CreateProduct shop={shop} />}</BoutiqueLayout>;
}
