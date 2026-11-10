/**
 * Valeurs, validation et corps d'appels du formulaire de plat — mêmes règles
 * que koumi-pay/src/components/restaurant/DishForm.js et DishCreateScreen /
 * DishDetailScreen.
 */
import { isValidVideoUrl, toDecimalString } from '../../../utils/productMedia';

export const DESCRIPTION_MAX_LENGTH = 300;
export const MAX_DISH_PHOTOS = 8;
export const VIDEO_MODES = { UPLOAD: 'upload', LINK: 'link' };

let keyCounter = 0;

export function emptyVariant() {
  keyCounter += 1;
  return { key: `new-${Date.now()}-${keyCounter}`, id: null, name: '', price: '', image: null, imageUrl: '', removeImage: false };
}

export function variantFromApi(raw) {
  keyCounter += 1;
  return {
    key: raw.id || `api-${keyCounter}`,
    id: raw.id || null,
    name: raw.name || '',
    price: String(Math.round(Number(raw.price) || 0) || ''),
    image: null,
    imageUrl: raw.image_url || '',
    removeImage: false,
  };
}

function amountToInput(value) {
  const n = Math.round(Number(value) || 0);
  return n > 0 ? String(n) : '';
}

/** `images` : [{ file, url }] (création) ; `mainImage` : { file, url } (édition). */
export function emptyDishValues() {
  return {
    images: [],
    mainImage: null,
    category: null,
    name: '',
    description: '',
    price: '',
    originalPrice: '',
    cuisineTypeId: null,
    prepTime: '',
    variantsEnabled: false,
    variants: [],
    supplementIds: [],
    accompanimentIds: [],
    accompanimentSelection: 'single',
    accompanimentRequired: false,
    sponsored: false,
    videoMode: VIDEO_MODES.UPLOAD,
    video: null,
    videoUrl: '',
    available: true,
  };
}

export function dishValuesFromApi(dish) {
  const base = emptyDishValues();
  if (!dish) return base;
  const variants = Array.isArray(dish.variants) ? dish.variants : [];
  return {
    ...base,
    category: dish.category_id
      ? { kind: 'custom', id: dish.category_id }
      : dish.dish_type_id
        ? { kind: 'default', id: dish.dish_type_id }
        : null,
    name: dish.name || '',
    description: dish.description || '',
    price: amountToInput(dish.price),
    originalPrice: amountToInput(dish.original_price),
    cuisineTypeId: dish.cuisine_type_id || null,
    prepTime: dish.prep_time_minutes ? String(dish.prep_time_minutes) : '',
    variantsEnabled: variants.length > 0,
    variants: variants.map(variantFromApi),
    supplementIds: (dish.supplements || []).map((s) => s.id),
    accompanimentIds: (dish.accompaniments || []).map((a) => a.id),
    accompanimentSelection: dish.accompaniment_selection || 'single',
    accompanimentRequired: Boolean(dish.accompaniment_required),
    sponsored: Boolean(dish.is_sponsored),
    videoMode: dish.video_url ? VIDEO_MODES.LINK : VIDEO_MODES.UPLOAD,
    videoUrl: dish.video_url || '',
    available: dish.status ? dish.status === 'available' : true,
  };
}

/** Règles du brief. Retourne `{ champ: message }` — vide si tout est bon. */
export function validateDishValues(values, { mode = 'create' } = {}) {
  const errors = {};
  if (mode === 'create' && !values.images.length) errors.images = 'Ajoutez au moins une photo du plat.';
  if (!values.category) errors.category = 'Choisissez une catégorie.';
  if (!values.name.trim()) errors.name = 'Le nom du plat est obligatoire.';
  const description = values.description.trim();
  if (!description) errors.description = 'La description est obligatoire.';
  else if (description.length > DESCRIPTION_MAX_LENGTH) errors.description = `${DESCRIPTION_MAX_LENGTH} caractères maximum.`;
  const price = Number(values.price);
  if (!values.price || Number.isNaN(price) || price <= 0) errors.price = 'Le prix de base doit être supérieur à 0.';
  if (values.originalPrice) {
    const original = Number(values.originalPrice);
    if (Number.isNaN(original) || original <= 0) errors.originalPrice = 'Le prix barré doit être supérieur à 0.';
    else if (price > 0 && original <= price) {
      errors.originalPrice = 'Le prix barré (ancien prix) doit être supérieur au prix de base.';
    }
  }
  const prep = parseInt(values.prepTime, 10);
  if (!values.prepTime || Number.isNaN(prep) || prep <= 0) errors.prepTime = 'Indiquez le temps de préparation en minutes.';
  if (values.variantsEnabled) {
    const rows = {};
    const seen = new Set();
    if (!values.variants.length) errors.variants = 'Ajoutez au moins une variante ou désactivez les variantes.';
    values.variants.forEach((variant) => {
      const name = variant.name.trim();
      const variantPrice = Number(variant.price);
      if (!name) rows[variant.key] = 'Nom obligatoire.';
      else if (seen.has(name.toLowerCase())) rows[variant.key] = 'Nom déjà utilisé.';
      else if (!variant.price || Number.isNaN(variantPrice) || variantPrice <= 0) {
        rows[variant.key] = 'Prix supérieur à 0 obligatoire.';
      }
      seen.add(name.toLowerCase());
    });
    if (Object.keys(rows).length) errors.variantRows = rows;
  }
  if (values.videoMode === VIDEO_MODES.LINK && values.videoUrl.trim() && !isValidVideoUrl(values.videoUrl)) {
    errors.videoUrl = 'Seuls les liens YouTube et TikTok sont acceptés.';
  }
  return errors;
}

/** Corps de l'appel « composition » (variantes + options) — création et édition. */
export function buildCompositionPayload(values) {
  return {
    variants: values.variantsEnabled
      ? values.variants.map((v) => ({ name: v.name.trim(), price: toDecimalString(v.price) }))
      : [],
    supplement_ids: values.supplementIds,
    accompaniment_ids: values.accompanimentIds,
    accompaniment_required: values.accompanimentRequired,
    accompaniment_selection: values.accompanimentSelection,
  };
}

/** `POST /restaurant/menu/items/` — champs + 1re photo (multipart). */
export function buildCreatePayload(values, shopId) {
  const payload = {
    shopId,
    name: values.name.trim(),
    price: toDecimalString(values.price),
    description: values.description.trim(),
    prep_time_minutes: parseInt(values.prepTime, 10),
    status: values.available ? 'available' : 'unavailable',
    accompaniment_selection: values.accompanimentSelection,
    accompaniment_required: values.accompanimentRequired,
    is_sponsored: values.sponsored,
  };
  if (values.originalPrice) payload.original_price = toDecimalString(values.originalPrice);
  if (values.category?.kind === 'custom') payload.category_id = values.category.id;
  if (values.category?.kind === 'default') payload.dish_type_id = values.category.id;
  if (values.cuisineTypeId) payload.cuisine_type_id = values.cuisineTypeId;
  if (values.videoMode === VIDEO_MODES.LINK && values.videoUrl.trim()) payload.video_url = values.videoUrl.trim();
  if (values.images[0]?.file) payload.image = values.images[0].file;
  return payload;
}

/** `PATCH /restaurant/menu/items/<id>/` en JSON (les `null` y sont transmis). */
export function buildUpdatePayload(values, initialValues) {
  const payload = {
    name: values.name.trim(),
    price: toDecimalString(values.price),
    original_price: values.originalPrice ? toDecimalString(values.originalPrice) : null,
    description: values.description.trim(),
    prep_time_minutes: parseInt(values.prepTime, 10),
    status: values.available ? 'available' : 'unavailable',
    accompaniment_selection: values.accompanimentSelection,
    accompaniment_required: values.accompanimentRequired,
    is_sponsored: values.sponsored,
    cuisine_type_id: values.cuisineTypeId || null,
    // Le lien remplace la vidéo importée, et inversement.
    video_url: values.videoMode === VIDEO_MODES.LINK ? values.videoUrl.trim() : '',
  };
  const categoryChanged =
    values.category?.kind !== initialValues.category?.kind || values.category?.id !== initialValues.category?.id;
  if (categoryChanged) {
    payload.category_id = values.category?.kind === 'custom' ? values.category.id : null;
    payload.dish_type_id = values.category?.kind === 'default' ? values.category.id : null;
  }
  return payload;
}
