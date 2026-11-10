/**
 * Formulaire unique de publication d'un plat — même ordre que
 * koumi-pay/src/components/restaurant/DishForm.js (brief « Publication d'un plat ») :
 *   1. Images · 2. Catégorie · 3. Nom · 4. Description (≤ 300) · 5. Prix de base
 *   6. Prix barré · 7. Spécialité · 8. Temps de préparation · 9. Variantes
 *   10. Suppléments · 11. Accompagnements · 12. Mise en avant · 13. Vidéo (en bas)
 * puis « Disponible à la commande ». Le composant valide et rend ses valeurs
 * au parent (`onSubmit`) qui enchaîne les appels. En édition, galerie et
 * vidéo importée partent immédiatement (handlers du parent).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppButton, AppModal } from '../../../components/ui';
import { AmountInput, INPUT, Toggle } from '../../../components/boutique/productForm/FormParts';
import { getRestaurantTaxonomies } from '../api';
import { MenuCategoryForm } from '../MenuCategoryForm';
import { EditDishPhotos, NewDishPhotos, DishVideoSection } from './DishMedia';
import {
  AccompanimentsPicker,
  DishCategoryPicker,
  DishCuisinePicker,
  DishSponsorshipSection,
  DishVariantsEditor,
  SupplementsPicker,
} from './DishOptions';
import { DESCRIPTION_MAX_LENGTH, dishValuesFromApi, emptyDishValues, validateDishValues } from './dishValues';

const ERROR_ORDER = [
  ['images', 'dish-images'],
  ['category', 'dish-category'],
  ['name', 'dish-name'],
  ['description', 'dish-description'],
  ['price', 'dish-price'],
  ['originalPrice', 'dish-original-price'],
  ['prepTime', 'dish-prep'],
  ['variants', 'dish-variants'],
  ['variantRows', 'dish-variants'],
  ['videoUrl', 'dish-video'],
];

function Section({ id, title, required = false, hint, error, children }) {
  return (
    <section id={id} className={`bg-white rounded-2xl border p-4 sm:p-5 scroll-mt-4 ${error ? 'border-danger' : 'border-border'}`}>
      <h2 className="text-[15px] font-semibold text-navy">
        {title}
        {required ? <span className="text-danger"> *</span> : <span className="text-xs font-normal text-muted"> (optionnel)</span>}
      </h2>
      {hint ? <p className="text-xs text-muted mt-0.5">{hint}</p> : null}
      <div className="mt-3">{children}</div>
      {error ? <p className="text-xs text-danger mt-2">{error}</p> : null}
    </section>
  );
}

/**
 * @param {object} props
 * @param {'create'|'edit'} props.mode
 * @param {string} props.shopId
 * @param {string|null} [props.dishId]
 * @param {object|null} [props.initial]           plat (réponse composition) en édition
 * @param {Array} props.categories                catégories personnalisées du restaurant
 * @param {(category:object) => void} props.onCategoryCreated
 * @param {(values:object) => void} props.onSubmit
 */
export function DishForm({
  mode = 'create',
  shopId,
  dishId = null,
  initial = null,
  categories = [],
  onCategoryCreated,
  onSubmit,
  submitting = false,
  submitLabel = '',
  globalError = '',
  videoUploading = false,
  existingVideo = null,
  onVideoSelected,
  onRemoveExistingVideo,
  onPhotosChange,
  mainImageUrl = '',
  sponsorshipStats = null,
  onCancel,
  onToast,
}) {
  const isEdit = mode === 'edit';
  const [values, setValues] = useState(() => (isEdit ? dishValuesFromApi(initial) : emptyDishValues()));
  const [errors, setErrors] = useState({});
  const [taxonomies, setTaxonomies] = useState({ dish_types: [], cuisine_types: [] });
  const [loadingTaxonomies, setLoadingTaxonomies] = useState(true);
  const [creatingCategory, setCreatingCategory] = useState(false);

  const set = useCallback((key, value) => {
    setValues((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => (prev[key] ? { ...prev, [key]: undefined } : prev));
  }, []);

  useEffect(() => {
    let cancelled = false;
    getRestaurantTaxonomies()
      .then((data) => {
        if (cancelled || !data) return;
        setTaxonomies({
          dish_types: Array.isArray(data.dish_types) ? data.dish_types : [],
          cuisine_types: Array.isArray(data.cuisine_types) ? data.cuisine_types : [],
        });
      })
      // Sans listes globales, le vendeur garde ses catégories personnalisées.
      .catch(() => {})
      .finally(() => !cancelled && setLoadingTaxonomies(false));
    return () => {
      cancelled = true;
    };
  }, []);

  const sortedDefaults = useMemo(
    () => [...taxonomies.dish_types].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    [taxonomies.dish_types]
  );

  function handleSubmit(e) {
    e?.preventDefault();
    const next = validateDishValues(values, { mode });
    setErrors(next);
    const first = ERROR_ORDER.find(([key]) => next[key]);
    if (first) {
      document.getElementById(first[1])?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    onSubmit(values);
  }

  const descriptionLength = values.description.length;

  return (
    <>
    <form onSubmit={handleSubmit} className="flex flex-col gap-4 pb-4">
      {/* 1. Images */}
      <Section
        id="dish-images"
        title="Images du plat"
        required={!isEdit}
        hint="Plusieurs photos possibles. La première est l'image principale affichée au client."
        error={errors.images}
      >
        {isEdit ? (
          <EditDishPhotos
            dishId={dishId}
            mainImage={values.mainImage}
            mainImageUrl={mainImageUrl}
            onMainChange={(img) => set('mainImage', img)}
            onPhotosChange={onPhotosChange}
            onToast={onToast}
          />
        ) : (
          <NewDishPhotos images={values.images} onChange={(imgs) => set('images', imgs)} />
        )}
      </Section>

      {/* 2. Catégorie */}
      <Section
        id="dish-category"
        title="Catégorie"
        required
        hint="Catégories par défaut, présentes pour tous les restaurants, ou vos propres catégories."
        error={errors.category}
      >
        {loadingTaxonomies ? (
          <p className="text-sm text-muted">Chargement…</p>
        ) : (
          <DishCategoryPicker
            defaults={sortedDefaults}
            customs={categories}
            selected={values.category}
            onSelect={(next) => set('category', next)}
            onCreateNew={() => setCreatingCategory(true)}
          />
        )}
      </Section>

      {/* 3. Nom */}
      <Section id="dish-name" title="Nom du plat" required error={errors.name}>
        <input
          value={values.name}
          onChange={(e) => set('name', e.target.value)}
          placeholder="Ex : Riz sauce feuille, Pizza Margherita…"
          className={INPUT}
        />
      </Section>

      {/* 4. Description */}
      <Section
        id="dish-description"
        title="Description"
        required
        hint="Ingrédients principaux, présentation, épices : aidez le client à choisir."
        error={errors.description}
      >
        <textarea
          value={values.description}
          onChange={(e) => set('description', e.target.value.slice(0, DESCRIPTION_MAX_LENGTH))}
          maxLength={DESCRIPTION_MAX_LENGTH}
          rows={3}
          placeholder="Ex : Poulet mariné aux épices, servi avec sa sauce maison…"
          className={`${INPUT} resize-y`}
        />
        <p className={`text-xs text-right mt-1 ${descriptionLength >= DESCRIPTION_MAX_LENGTH ? 'text-danger' : 'text-muted'}`}>
          {descriptionLength}/{DESCRIPTION_MAX_LENGTH}
        </p>
      </Section>

      <div className="grid gap-4 md:grid-cols-2">
        {/* 5. Prix de base */}
        <Section
          id="dish-price"
          title="Prix de base"
          required
          hint={values.variantsEnabled ? 'Remplacé par le prix de la variante choisie par le client.' : 'Prix en GNF facturé au client.'}
          error={errors.price}
        >
          <AmountInput value={values.price} onChange={(raw) => set('price', raw)} />
        </Section>

        {/* 6. Prix barré */}
        <Section
          id="dish-original-price"
          title="Prix barré / Promotion"
          hint="Ancien prix affiché biffé à côté du nouveau. Ex : 50 000 GNF barré → 35 000 GNF."
          error={errors.originalPrice}
        >
          <AmountInput value={values.originalPrice} onChange={(raw) => set('originalPrice', raw)} placeholder="Ancien prix" />
        </Section>
      </div>

      {/* 7. Spécialité culinaire */}
      <Section title="Spécialité culinaire" hint="Permet au client de filtrer par cuisine du monde. Un seul choix possible.">
        <DishCuisinePicker
          cuisines={taxonomies.cuisine_types}
          selectedId={values.cuisineTypeId}
          onSelect={(id) => set('cuisineTypeId', id)}
        />
      </Section>

      {/* 8. Temps de préparation */}
      <Section
        id="dish-prep"
        title="Temps de préparation estimé"
        required
        hint="En minutes. Affiché au client et utilisé pour la logistique de livraison."
        error={errors.prepTime}
      >
        <div className="relative max-w-xs">
          <input
            inputMode="numeric"
            value={values.prepTime}
            onChange={(e) => set('prepTime', e.target.value.replace(/[^0-9]/g, ''))}
            placeholder="Ex : 15, 30, 45"
            className={`${INPUT} pr-12`}
          />
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted">min</span>
        </div>
      </Section>

      {/* 9. Variantes */}
      <Section id="dish-variants" title="Variantes avec prix" error={errors.variants}>
        <DishVariantsEditor
          enabled={values.variantsEnabled}
          onToggle={(next) => set('variantsEnabled', next)}
          variants={values.variants}
          onChange={(next) => {
            set('variants', next);
            setErrors((prev) => (prev.variantRows ? { ...prev, variantRows: undefined } : prev));
          }}
          errors={errors.variantRows || {}}
        />
      </Section>

      {/* 10. Suppléments payants */}
      <Section title="Suppléments payants">
        <SupplementsPicker shopId={shopId} selectedIds={values.supplementIds} onChange={(ids) => set('supplementIds', ids)} />
      </Section>

      {/* 11. Accompagnements gratuits */}
      <Section title="Accompagnements gratuits">
        <AccompanimentsPicker
          shopId={shopId}
          selectedIds={values.accompanimentIds}
          onChange={(ids) => set('accompanimentIds', ids)}
          selectionMode={values.accompanimentSelection}
          onSelectionModeChange={(m) => set('accompanimentSelection', m)}
          required={values.accompanimentRequired}
          onRequiredChange={(next) => set('accompanimentRequired', next)}
        />
      </Section>

      {/* 12. Mise en avant */}
      <Section title="Mise en avant">
        <DishSponsorshipSection enabled={values.sponsored} onToggle={(next) => set('sponsored', next)} stats={sponsorshipStats} />
      </Section>

      {/* 13. Vidéo — en bas du formulaire */}
      <Section id="dish-video" title="Vidéo du plat" error={errors.videoUrl}>
        <DishVideoSection
          mode={values.videoMode}
          onModeChange={(next) => set('videoMode', next)}
          selected={isEdit ? null : values.video}
          onSelect={(video) => (isEdit ? video && onVideoSelected?.(video) : set('video', video))}
          existing={isEdit ? existingVideo : null}
          onRemoveExisting={isEdit ? onRemoveExistingVideo : undefined}
          link={values.videoUrl}
          onLinkChange={(text) => set('videoUrl', text)}
          linkError={errors.videoUrl}
          uploading={videoUploading}
        />
      </Section>

      {/* Disponibilité */}
      <section className="bg-white rounded-2xl border border-border p-4 sm:p-5">
        <Toggle
          checked={values.available}
          onChange={(next) => set('available', next)}
          label="Disponible à la commande"
          sub={values.available ? 'Le plat apparaîtra dans le menu.' : 'Le plat sera masqué du menu.'}
        />
      </section>

      {globalError ? (
        <p className="text-sm text-danger bg-danger-bg-soft border border-danger-border rounded-xl px-3 py-2.5">{globalError}</p>
      ) : null}

      <div className="sticky bottom-0 -mx-1 px-1 py-3 bg-light-gray/95 backdrop-blur flex gap-2 justify-end border-t border-border">
        {onCancel ? <AppButton label="Annuler" variant="ghost" onPress={onCancel} disabled={submitting} /> : null}
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald text-white text-sm font-semibold px-6 py-3 cursor-pointer hover:bg-emerald/90 disabled:opacity-60"
        >
          {submitting ? <span className="size-4 rounded-full border-2 border-white border-t-transparent animate-spin" /> : null}
          {submitting && videoUploading
            ? 'Envoi de la vidéo…'
            : submitLabel || (isEdit ? 'Enregistrer les modifications' : 'Publier le plat')}
        </button>
      </div>
    </form>

      <AppModal visible={creatingCategory} onClose={() => setCreatingCategory(false)} title="Nouvelle catégorie de menu" scrollable>
        {creatingCategory ? (
          <MenuCategoryForm
            shopId={shopId}
            onCancel={() => setCreatingCategory(false)}
            onSaved={(created) => {
              setCreatingCategory(false);
              if (created?.id) {
                onCategoryCreated?.(created);
                set('category', { kind: 'custom', id: created.id });
              }
            }}
          />
        ) : null}
      </AppModal>
    </>
  );
}
