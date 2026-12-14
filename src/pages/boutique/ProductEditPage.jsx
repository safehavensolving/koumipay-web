/**
 * « Modifier le produit » et « Publier dans la boutique » d'un produit du
 * stock (`?intent=publish`) : même formulaire, seuls le titre et le bouton
 * changent (Master 2 §2.6). La publication exige la position et une photo
 * principale ; la simple modification d'un produit en ligne reste libre.
 */
import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { AppButton, AppModal, AppToast, useToast } from '../../components/ui';
import { BoutiqueLayout, CenterMessage, PageHeader, Spinner } from '../../components/boutique/BoutiqueLayout';
import { LocationRequiredCard, shopHasLocation } from '../../components/boutique/LocationRequired';
import { ProductForm } from '../../components/boutique/productForm/ProductForm';
import { createProductCategory } from '../../modules/stock/api';
import { VIDEO_MODES, buildProductPayload } from '../../components/boutique/productForm/productValues';
import { ApiError, extractPagedResults } from '../../api/client';
import {
  deleteProductVideo,
  getProduct,
  listProductCategories,
  updateProduct,
  updateProductWithFile,
  uploadProductVideo,
} from '../../api/partnerDomain';
import { formatGnf } from '../../utils/money';

function EditProduct({ shop, productId, isPublish }) {
  const navigate = useNavigate();
  const { toast, showToast } = useToast();
  const [product, setProduct] = useState(null);
  const [internalCategories, setInternalCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [videoUploading, setVideoUploading] = useState(false);
  const [error, setError] = useState('');
  const [costPrompt, setCostPrompt] = useState(null);
  const [done, setDone] = useState(null);

  const backTo = isPublish ? '/boutique/ajouter' : `/boutique/produits/${productId}`;

  const load = useCallback(async () => {
    try {
      const [productJson, categoryJson] = await Promise.all([
        getProduct(productId),
        listProductCategories({ shop_id: shop.id, page_size: 100 }),
      ]);
      setProduct(productJson.data);
      setInternalCategories(extractPagedResults(categoryJson).results);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Chargement impossible.');
    } finally {
      setLoading(false);
    }
  }, [productId, shop.id]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleVideoSelected(video) {
    setVideoUploading(true);
    try {
      await uploadProductVideo(productId, video.file, video.durationSeconds, video.thumbnail);
      const json = await getProduct(productId);
      setProduct(json.data);
      showToast({ message: 'Vidéo envoyée.', type: 'success' });
    } catch (e) {
      showToast({ message: e instanceof ApiError ? e.message : "La vidéo n'a pas pu être envoyée.", type: 'error', duration: 5000 });
    } finally {
      setVideoUploading(false);
    }
  }

  async function handleRemoveExistingVideo() {
    try {
      await deleteProductVideo(productId);
      setProduct((prev) => (prev ? { ...prev, video: null } : prev));
    } catch (e) {
      showToast({ message: e instanceof ApiError ? e.message : "La vidéo n'a pas pu être supprimée.", type: 'error' });
    }
  }

  async function saveProduct(values, costPrice) {
    setCostPrompt(null);
    setSaving(true);
    setError('');
    const warnings = [];
    try {
      const payload = buildProductPayload({ ...values, costPrice }, { mode: 'edit' });
      if (isPublish) payload.is_listed_in_shop = true;
      await updateProduct(productId, payload);
      if (values.mainImage) {
        try {
          await updateProductWithFile(productId, { image: values.mainImage.file });
        } catch {
          warnings.push("la photo principale n'a pas pu être remplacée");
        }
      } else if (values.clearMainImage) {
        await updateProduct(productId, { clear_image: true });
      }
      if (values.videoMode === VIDEO_MODES.LINK && values.videoUrl.trim() && product?.video) {
        try {
          await deleteProductVideo(productId);
        } catch {
          warnings.push("l'ancienne vidéo importée n'a pas pu être retirée");
        }
      }
      setDone(
        isPublish
          ? {
              title: 'Produit publié',
              message: warnings.length
                ? `Le produit est visible dans la boutique, mais ${warnings.join(' ; ')}.`
                : 'Le produit est maintenant visible dans votre boutique KOUMI.',
            }
          : {
              title: 'Produit mis à jour',
              message: warnings.length
                ? `Les informations sont enregistrées, mais ${warnings.join(' ; ')}.`
                : 'Les informations ont été enregistrées.',
            }
      );
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Erreur réseau.');
    } finally {
      setSaving(false);
    }
  }

  function handleSubmit(values) {
    const normalizedCost = String(values.costPrice || '0').trim();
    const initialCost = String(Math.round(Number(product?.cost_price ?? 0)));
    if (normalizedCost !== initialCost) {
      setCostPrompt({ values, normalizedCost, initialCost });
      return;
    }
    saveProduct(values, normalizedCost);
  }

  const title = isPublish ? 'Publier dans la boutique' : 'Modifier le produit';

  if (loading) {
    return (
      <>
        <PageHeader title={title} backTo={backTo} />
        <Spinner />
      </>
    );
  }
  if (!product) {
    return (
      <>
        <PageHeader title={title} backTo={backTo} />
        <CenterMessage message={error || 'Produit introuvable.'} />
      </>
    );
  }

  return (
    <div className="max-w-3xl mx-auto">
      <PageHeader title={title} subtitle={product.name} backTo={backTo} />
      {isPublish && !shopHasLocation(shop) ? (
        <LocationRequiredCard what="ce produit" />
      ) : (
        <ProductForm
          mode="edit"
          productId={productId}
          initial={product}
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
          existingVideo={product.video}
          onVideoSelected={handleVideoSelected}
          onRemoveExistingVideo={handleRemoveExistingVideo}
          mainImageUrl={product.image_url || ''}
          onCancel={() => navigate(backTo)}
          submitLabel={isPublish ? 'Publier le produit' : 'Enregistrer les modifications'}
          requireMainImage={isPublish}
          onToast={(message, type) => showToast({ message, type })}
        />
      )}

      <AppModal visible={Boolean(costPrompt)} onClose={() => setCostPrompt(null)} title="Nouveau coût détecté">
        <p className="text-sm text-muted">
          Voulez-vous mettre à jour le coût d'achat à {formatGnf(Number(costPrompt?.normalizedCost || 0))} ?
        </p>
        <div className="flex gap-2 mt-5">
          <AppButton label="Non" variant="ghost" className="flex-1" onPress={() => saveProduct(costPrompt.values, costPrompt.initialCost)} />
          <AppButton label="Oui" className="flex-1" onPress={() => saveProduct(costPrompt.values, costPrompt.normalizedCost)} />
        </div>
      </AppModal>

      <AppModal visible={Boolean(done)} onClose={() => navigate(`/boutique/produits/${productId}`)} title={done?.title}>
        <p className="text-sm text-muted">{done?.message}</p>
        <div className="flex gap-2 mt-5">
          {isPublish ? (
            <AppButton label="Retour" variant="ghost" className="flex-1" onPress={() => navigate('/boutique/ajouter')} />
          ) : null}
          <AppButton
            label={isPublish ? 'Voir le produit' : 'OK'}
            className="flex-1"
            onPress={() => navigate(`/boutique/produits/${productId}`, { replace: true })}
          />
        </div>
      </AppModal>
      <AppToast {...toast} />
    </div>
  );
}

export function ProductEditPage() {
  const { productId } = useParams();
  const [params] = useSearchParams();
  const isPublish = params.get('intent') === 'publish';
  return <BoutiqueLayout>{(shop) => <EditProduct shop={shop} productId={productId} isPublish={isPublish} />}</BoutiqueLayout>;
}
