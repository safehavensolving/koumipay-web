/**
 * Formulaire unique produit — même ordre et mêmes règles que
 * koumi-pay/src/components/boutique/ProductForm.js :
 *   1. Infos principales · Gestion interne (facultatif) · 2. Catégorie KOUMI
 *   3. Photos · 4. Vidéo · 5. Variantes · 6. Livraison · 7. Frais KOUMI
 * Barre d'action fixe en bas avec le prix affiché sur KOUMI.
 * Le composant valide puis rend ses valeurs au parent (`onSubmit`).
 */
import { useCallback, useMemo, useState } from 'react';
import { formatGnf } from '../../../utils/money';
import { deliveryVehiclesWithTariffs, useOrderFees } from '../../../hooks/useOrderFees';
import { AmountInput, Field, FormSection, INPUT, InfoBox, Toggle } from './FormParts';
import { CategoryPicker } from './CategoryPicker';
import { EditPhotos, NewPhotosPicker, VideoSection } from './MediaSections';
import { DeliverySection, KoumiFeeSection, VariantsEditor, useKoumiPricing } from './OptionSections';
import { VIDEO_MODES, emptyProductValues, productValuesFromApi, validateProductValues } from './productValues';

const ERROR_SECTION = [
  ['name', 'sec-infos'],
  ['price', 'sec-infos'],
  ['promoPrice', 'sec-infos'],
  ['initialStock', 'sec-infos'],
  ['costPrice', 'sec-internal'],
  ['category', 'sec-category'],
  ['images', 'sec-photos'],
  ['videoUrl', 'sec-video'],
  ['variants', 'sec-variants'],
  ['variantRows', 'sec-variants'],
];

export function ProductForm({
  mode = 'create',
  productId = null,
  initial = null,
  internalCategories = [],
  onSubmit,
  submitting = false,
  globalError = '',
  videoUploading = false,
  existingVideo = null,
  onVideoSelected,
  onRemoveExistingVideo,
  mainImageUrl = '',
  onCancel,
  submitLabel = '',
  requireMainImage = false,
  onToast,
  onCreateInternalCategory = null,
}) {
  const isEdit = mode === 'edit';
  const [values, setValues] = useState(() => (isEdit ? productValuesFromApi(initial) : emptyProductValues()));
  const [errors, setErrors] = useState({});
  const [open, setOpen] = useState({ internal: false, video: true, variants: true, delivery: true, fees: true });

  const set = useCallback((key, value) => {
    setValues((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => (prev[key] ? { ...prev, [key]: undefined } : prev));
  }, []);
  const toggle = (key) => setOpen((prev) => ({ ...prev, [key]: !prev[key] }));

  const optionsStock = useMemo(() => values.variantOptions.reduce((s, r) => s + (Number(r.stock) || 0), 0), [values.variantOptions]);
  const margin = (Number(values.price) || 0) - (Number(values.costPrice) || 0);
  const pricing = useKoumiPricing(values.price, values.promoPrice, values.koumiFeePaidByCustomer);
  const { deliveryTariffs } = useOrderFees();
  const vehicleTariff = (deliveryVehiclesWithTariffs(deliveryTariffs).find((v) => v.id === values.deliveryVehicle) || {}).tariff;

  const hasVideo = Boolean(values.videoMode === VIDEO_MODES.LINK ? values.videoUrl.trim() : values.video || existingVideo);
  const mainPreview = values.mainImage?.url || (values.clearMainImage ? '' : mainImageUrl);
  const photosCount = isEdit ? (mainPreview ? 1 : 0) : values.images.length;

  function handleSubmit(e) {
    e?.preventDefault();
    const next = validateProductValues(values, { mode, requireMainImage, hasMainImage: Boolean(mainImageUrl) });
    setErrors(next);
    const keys = Object.keys(next).filter((k) => next[k]);
    if (keys.length) {
      setOpen((prev) => ({
        ...prev,
        internal: prev.internal || Boolean(next.costPrice),
        video: prev.video || Boolean(next.videoUrl),
        variants: prev.variants || Boolean(next.variants || next.variantRows),
      }));
      const first = ERROR_SECTION.find(([k]) => next[k]);
      if (first) window.setTimeout(() => document.getElementById(first[1])?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
      return;
    }
    onSubmit?.(values);
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4 pb-28" noValidate>
      <FormSection
        id="sec-infos"
        title="1. Informations principales"
        subtitle="Nom, prix et stock"
        required
        complete={Boolean(values.name.trim() && Number(values.price) > 0)}
        hasError={Boolean(errors.name || errors.price || errors.promoPrice || errors.initialStock)}
      >
        <Field label="Nom du produit" required error={errors.name} htmlFor="pf-name">
          <input
            id="pf-name"
            value={values.name}
            onChange={(e) => set('name', e.target.value)}
            placeholder="Ex : Chaussure Nike Air Max"
            className={INPUT}
          />
        </Field>
        <Field label="Description" htmlFor="pf-desc">
          <textarea
            id="pf-desc"
            rows={4}
            value={values.description}
            onChange={(e) => set('description', e.target.value)}
            placeholder="Caractéristiques, matière, usage…"
            className={`${INPUT} resize-y`}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Prix de vente (GNF)" required error={errors.price} htmlFor="pf-price">
            <AmountInput id="pf-price" value={values.price} onChange={(raw) => set('price', raw)} />
          </Field>
          <Field
            label="Prix promo (GNF)"
            error={errors.promoPrice}
            helper="Optionnel — doit être inférieur au prix de vente."
            htmlFor="pf-promo"
          >
            <AmountInput id="pf-promo" value={values.promoPrice} onChange={(raw) => set('promoPrice', raw)} placeholder="Aucune promo" />
          </Field>
        </div>
        <Toggle
          checked={values.isStockable}
          onChange={(next) => set('isStockable', next)}
          label="Produit stockable"
          sub="Le stock pilote automatiquement la disponibilité."
        />
        {values.isStockable ? (
          values.variantsEnabled ? (
            <InfoBox tone="neutral">Stock total : {optionsStock} — somme des stocks saisis par option de variante.</InfoBox>
          ) : isEdit ? (
            // Master 2 §2.6 : après publication, le stock ne se modifie que depuis le module Stock.
            <InfoBox tone="neutral">Stock actuel : {values.initialStock}. Les ajustements se font depuis le module Stock.</InfoBox>
          ) : (
            <Field
              label="Stock initial"
              required
              error={errors.initialStock}
              helper="À 0, le produit n'apparaît pas dans KOUMI."
              htmlFor="pf-stock"
            >
              <input
                id="pf-stock"
                inputMode="numeric"
                value={values.initialStock}
                onChange={(e) => set('initialStock', e.target.value.replace(/[^0-9]/g, ''))}
                placeholder="Ex. 25"
                className={`${INPUT} sm:max-w-48`}
              />
            </Field>
          )
        ) : null}
      </FormSection>

      <FormSection
        id="sec-internal"
        title="Gestion interne"
        subtitle="Facultatif — prix d'achat, seuil, code-barres, rayon"
        collapsible
        open={open.internal}
        onToggle={() => toggle('internal')}
        summary="Facultatif — prix d'achat, seuil, code-barres, rayon"
        hasError={Boolean(errors.costPrice)}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Prix d'achat (GNF)" error={errors.costPrice} helper={`Marge estimée : ${formatGnf(margin)}`} htmlFor="pf-cost">
            <AmountInput id="pf-cost" value={values.costPrice} onChange={(raw) => set('costPrice', raw)} />
          </Field>
          {values.isStockable ? (
            <Field label="Seuil stock bas" htmlFor="pf-low">
              <input
                id="pf-low"
                inputMode="numeric"
                value={values.lowStockThreshold}
                onChange={(e) => set('lowStockThreshold', e.target.value.replace(/[^0-9]/g, ''))}
                className={INPUT}
              />
            </Field>
          ) : null}
          <Field label="Code-barres" htmlFor="pf-barcode">
            <input id="pf-barcode" value={values.barcode} onChange={(e) => set('barcode', e.target.value)} className={INPUT} />
          </Field>
        </div>
        <Field label="Rayon interne (stock)" helper="Vos propres catégories de stock, distinctes des catégories par défaut.">
          {internalCategories.length ? (
            <div className="flex flex-wrap gap-2">
              {internalCategories.map((c) => {
                const active = values.internalCategoryId === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => set('internalCategoryId', active ? null : c.id)}
                    className={`px-3.5 py-2 rounded-full text-[13px] font-medium border cursor-pointer ${
                      active ? 'bg-success-bg border-emerald text-emerald' : 'bg-white border-border text-navy hover:bg-light-gray'
                    }`}
                  >
                    {c.name}
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="text-sm text-muted">Aucun rayon interne pour le moment.</p>
          )}
          {onCreateInternalCategory ? (
            <InternalCategoryCreator
              onCreate={async (name) => {
                const created = await onCreateInternalCategory(name);
                if (created?.id) set('internalCategoryId', created.id);
              }}
            />
          ) : null}
        </Field>
      </FormSection>

      <FormSection
        id="sec-category"
        title="2. Catégorie"
        subtitle="Catégorie et sous-catégorie KOUMI"
        required
        complete={Boolean(values.boutiqueCategory && values.boutiqueSubcategory)}
        hasError={Boolean(errors.category)}
      >
        <CategoryPicker
          categoryId={values.boutiqueCategory}
          subcategoryId={values.boutiqueSubcategory}
          error={errors.category}
          onChange={({ categoryId, subcategoryId }) => {
            setValues((prev) => ({ ...prev, boutiqueCategory: categoryId, boutiqueSubcategory: subcategoryId }));
            setErrors((prev) => ({ ...prev, category: undefined }));
          }}
        />
      </FormSection>

      <FormSection
        id="sec-photos"
        title="3. Photos"
        subtitle="1 minimum, 8 maximum — la première est la principale"
        required
        complete={photosCount > 0}
        hasError={Boolean(errors.images)}
      >
        {isEdit ? (
          <EditPhotos
            productId={productId}
            mainImage={values.mainImage}
            mainImageUrl={mainImageUrl}
            clearMainImage={values.clearMainImage}
            onMainChange={(img) => {
              setValues((prev) => ({ ...prev, mainImage: img, clearMainImage: false }));
              setErrors((prev) => ({ ...prev, images: undefined }));
            }}
            onMainRemove={() => setValues((prev) => ({ ...prev, mainImage: null, clearMainImage: true }))}
            onToast={onToast}
          />
        ) : (
          <NewPhotosPicker images={values.images} onChange={(imgs) => set('images', imgs)} />
        )}
        {errors.images ? <p className="text-xs text-danger">{errors.images}</p> : null}
      </FormSection>

      <FormSection
        id="sec-video"
        title="4. Vidéo"
        subtitle="Optionnelle — MP4/MOV/AVI (60 s) ou lien YouTube / TikTok"
        collapsible
        open={open.video}
        onToggle={() => toggle('video')}
        summary={hasVideo ? (values.videoMode === VIDEO_MODES.LINK ? 'Lien vidéo ajouté' : 'Vidéo importée') : 'Aucune vidéo'}
        complete={hasVideo}
        hasError={Boolean(errors.videoUrl)}
      >
        <VideoSection
          mode={values.videoMode}
          onModeChange={(next) => set('videoMode', next)}
          selected={isEdit ? null : values.video}
          onSelect={(video) => (isEdit ? video && onVideoSelected?.(video) : set('video', video))}
          existing={isEdit ? existingVideo : null}
          onRemoveExisting={onRemoveExistingVideo}
          link={values.videoUrl}
          onLinkChange={(text) => set('videoUrl', text)}
          linkError={errors.videoUrl}
          uploading={videoUploading}
        />
      </FormSection>

      <FormSection
        id="sec-variants"
        title="5. Variantes"
        subtitle="Optionnel — un seul type : taille OU couleur OU pointure…"
        collapsible
        open={open.variants}
        onToggle={() => toggle('variants')}
        summary={
          values.variantsEnabled
            ? `${values.variantOptions.length} option${values.variantOptions.length > 1 ? 's' : ''}`
            : 'Sans variante'
        }
        complete={values.variantsEnabled && values.variantOptions.length > 0}
        hasError={Boolean(errors.variants || errors.variantRows)}
      >
        <VariantsEditor
          enabled={values.variantsEnabled}
          onToggle={(next) => set('variantsEnabled', next)}
          variantType={values.variantType}
          onTypeChange={(next) => set('variantType', next)}
          typeLabel={values.variantTypeLabel}
          onTypeLabelChange={(text) => set('variantTypeLabel', text)}
          options={values.variantOptions}
          onOptionsChange={(next) => set('variantOptions', next)}
          defaultPrice={values.price}
          stockable={values.isStockable}
          rowErrors={errors.variantRows || {}}
          error={errors.variants}
        />
      </FormSection>

      <FormSection
        id="sec-delivery"
        title="6. Livraison"
        subtitle="Véhicule KOUMI — payée par le client"
        collapsible
        open={open.delivery}
        onToggle={() => toggle('delivery')}
        summary={`${values.deliveryVehicle === 'tricycle' ? 'Tricycle' : 'Moto'} · ${formatGnf(vehicleTariff)}`}
        complete
      >
        <DeliverySection vehicle={values.deliveryVehicle} onVehicleChange={(next) => set('deliveryVehicle', next)} />
      </FormSection>

      <FormSection
        id="sec-fees"
        title="7. Frais KOUMI"
        subtitle="Calculé automatiquement"
        collapsible
        open={open.fees}
        onToggle={() => toggle('fees')}
        summary={`Prix affiché ${formatGnf(pricing.displayed)}`}
        complete
      >
        <KoumiFeeSection
          price={values.price}
          promoPrice={values.promoPrice}
          paidByCustomer={values.koumiFeePaidByCustomer}
          onPaidByCustomerChange={(next) => set('koumiFeePaidByCustomer', next)}
        />
      </FormSection>

      {globalError ? (
        <p className="text-sm text-danger bg-danger-bg-soft border border-danger-border rounded-xl p-3">{globalError}</p>
      ) : null}

      {/* Barre d'action fixe : rappelle le prix que verra le client. */}
      <div className="fixed bottom-0 right-0 left-0 md:left-64 z-30 bg-white/95 backdrop-blur border-t border-border px-4 py-3">
        <div className="max-w-3xl mx-auto flex items-center gap-3">
          <div className="flex-1 min-w-0">
            <p className="text-xs text-muted">Prix affiché sur KOUMI</p>
            <p className="text-lg font-bold text-navy truncate">{formatGnf(pricing.displayed)}</p>
          </div>
          {onCancel ? (
            <button
              type="button"
              onClick={onCancel}
              disabled={submitting}
              className="px-4 py-3 rounded-xl border border-border text-sm font-medium text-muted hover:bg-light-gray cursor-pointer disabled:opacity-50"
            >
              Annuler
            </button>
          ) : null}
          <button
            type="submit"
            disabled={submitting}
            className="px-5 py-3 rounded-xl bg-emerald text-white text-sm font-semibold hover:bg-emerald/90 cursor-pointer disabled:opacity-60 inline-flex items-center gap-2"
          >
            {submitting ? <span className="size-4 rounded-full border-2 border-white border-t-transparent animate-spin" /> : null}
            {submitting
              ? videoUploading
                ? 'Envoi de la vidéo…'
                : 'Enregistrement…'
              : submitLabel || (isEdit ? 'Enregistrer' : 'Publier le produit')}
          </button>
        </div>
      </div>
    </form>
  );
}

// Création d'un rayon interne sans quitter le formulaire (mobile :
// bouton « Créer un rayon interne » sous la liste des rayons).
function InternalCategoryCreator({ onCreate }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Indiquez le nom du rayon.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onCreate(trimmed);
      setName('');
      setOpen(false);
    } catch (e) {
      setError(e?.message || 'Création du rayon impossible.');
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-3 text-sm font-semibold text-emerald hover:underline cursor-pointer"
      >
        + Créer un rayon interne
      </button>
    );
  }

  return (
    <div className="mt-3 flex flex-col gap-2">
      <div className="flex flex-col sm:flex-row gap-2">
        <input
          autoFocus
          value={name}
          maxLength={120}
          placeholder="Nom du rayon (ex. Boissons)"
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              submit();
            }
          }}
          className={INPUT}
        />
        <div className="flex gap-2 shrink-0">
          <button
            type="button"
            onClick={submit}
            disabled={busy}
            className="px-4 py-2 rounded-lg bg-emerald text-white text-sm font-semibold disabled:opacity-60 cursor-pointer"
          >
            {busy ? 'Création…' : 'Créer'}
          </button>
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              setName('');
              setError('');
            }}
            className="px-4 py-2 rounded-lg border border-border text-navy text-sm font-medium cursor-pointer"
          >
            Annuler
          </button>
        </div>
      </div>
      {error ? <p className="text-sm text-danger">{error}</p> : null}
    </div>
  );
}
