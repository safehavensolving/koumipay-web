/**
 * Valeurs, validation et charge utile du formulaire produit — copie fidèle
 * de koumi-pay/src/components/boutique/ProductForm.js (mêmes règles, même
 * format API). Toute évolution se fait des deux côtés.
 */
import { isValidVideoUrl, toDecimalString } from '../../../utils/productMedia';

export const VIDEO_MODES = { UPLOAD: 'upload', LINK: 'link' };

export const VARIANT_TYPES = [
  { id: 'taille', label: 'Taille', placeholder: 'Ex : XS, S, M, L, XL' },
  { id: 'couleur', label: 'Couleur', placeholder: 'Ex : Rouge, Bleu, Noir' },
  { id: 'pointure', label: 'Pointure', placeholder: 'Ex : 38, 40, 42' },
  { id: 'poids', label: 'Poids', placeholder: 'Ex : 1 kg, 5 kg, 25 kg' },
  { id: 'volume', label: 'Volume', placeholder: 'Ex : 50 cl, 1 L, 5 L' },
  { id: 'autre', label: 'Autre…', placeholder: 'Ex : Pack de 6' },
];

let keyCounter = 0;

export function emptyVariantOption(defaultPrice = '') {
  keyCounter += 1;
  return { key: `new-${Date.now()}-${keyCounter}`, id: null, label: '', stock: '', price: defaultPrice ? String(defaultPrice) : '' };
}

function variantOptionFromApi(raw) {
  keyCounter += 1;
  return {
    key: raw.id || `api-${keyCounter}`,
    id: raw.id || null,
    label: raw.label || '',
    stock: String(Math.round(Number(raw.stock) || 0)),
    price: String(Math.round(Number(raw.price) || 0) || ''),
  };
}

function amountToInput(value) {
  const n = Math.round(Number(value) || 0);
  return n > 0 ? String(n) : '';
}

export function emptyProductValues() {
  return {
    images: [], // création : [{ file, url }] — la première est la principale
    mainImage: null, // édition : { file, url } qui remplace la photo principale
    clearMainImage: false,
    name: '',
    description: '',
    price: '',
    promoPrice: '',
    isStockable: true,
    initialStock: '',
    costPrice: '0',
    lowStockThreshold: '2',
    barcode: '',
    internalCategoryId: null,
    boutiqueCategory: '',
    boutiqueSubcategory: '',
    videoMode: VIDEO_MODES.UPLOAD,
    video: null, // création : { file, durationSeconds, thumbnail, previewUrl }
    videoUrl: '',
    variantsEnabled: false,
    variantType: '',
    variantTypeLabel: '',
    variantOptions: [],
    deliveryVehicle: 'moto',
    // Décochée par défaut depuis le 22 oct. 2026 : le prix affiché est celui du vendeur.
    koumiFeePaidByCustomer: false,
  };
}

export function productValuesFromApi(product) {
  const base = emptyProductValues();
  if (!product) return base;
  const options = Array.isArray(product.variant_options) ? product.variant_options : [];
  return {
    ...base,
    name: product.name || '',
    description: product.description || '',
    price: amountToInput(product.price),
    promoPrice: amountToInput(product.promotional_price),
    isStockable: Boolean(product.is_stockable),
    initialStock: String(Math.round(Number(product.current_stock) || 0)),
    costPrice: String(Math.round(Number(product.cost_price) || 0)),
    lowStockThreshold: String(Math.round(Number(product.low_stock_threshold) || 0)),
    barcode: product.barcode || '',
    internalCategoryId: product.category_id || null,
    boutiqueCategory: product.boutique_category || '',
    boutiqueSubcategory: product.boutique_subcategory || '',
    videoMode: product.video_url ? VIDEO_MODES.LINK : VIDEO_MODES.UPLOAD,
    videoUrl: product.video_url || '',
    variantsEnabled: options.length > 0,
    variantType: product.variant_type || '',
    variantTypeLabel: product.variant_type_label || '',
    variantOptions: options.map(variantOptionFromApi),
    deliveryVehicle: product.delivery_vehicle || 'moto',
    koumiFeePaidByCustomer: (product.koumi_fee_paid_by || 'seller') !== 'seller',
  };
}

/** `{ champ: message }`, vide si tout est bon. */
export function validateProductValues(values, { mode = 'create', requireMainImage = false, hasMainImage = false } = {}) {
  const errors = {};
  if (!values.name.trim()) errors.name = 'Le nom du produit est obligatoire.';

  const price = Number(values.price);
  if (!values.price.trim()) errors.price = 'Le prix est obligatoire.';
  else if (Number.isNaN(price) || price < 0) errors.price = 'Le prix doit être ≥ 0.';

  if (values.promoPrice.trim()) {
    const promo = Number(values.promoPrice);
    if (Number.isNaN(promo) || promo < 0) errors.promoPrice = 'Le prix promo doit être ≥ 0.';
    else if (price > 0 && promo >= price) errors.promoPrice = 'Le prix promo doit être inférieur au prix de vente.';
  }
  if (Number(values.costPrice || 0) < 0) errors.costPrice = "Le prix d'achat doit être ≥ 0.";
  if (values.isStockable && !values.variantsEnabled && Number(values.initialStock || 0) < 0) {
    errors.initialStock = 'Le stock doit être ≥ 0.';
  }

  if (!values.boutiqueCategory) errors.category = 'Choisissez la catégorie du produit.';
  else if (!values.boutiqueSubcategory) errors.category = 'La sous-catégorie est obligatoire.';

  if (mode === 'create' && !values.images.length) errors.images = 'Ajoutez au moins une photo du produit (8 maximum).';
  if (mode === 'edit' && requireMainImage && !values.mainImage && (values.clearMainImage || !hasMainImage)) {
    errors.images = 'Ajoutez une photo principale avant de publier.';
  }

  if (values.videoMode === VIDEO_MODES.LINK && values.videoUrl.trim() && !isValidVideoUrl(values.videoUrl)) {
    errors.videoUrl = 'Seuls les liens YouTube et TikTok sont acceptés.';
  }

  if (values.variantsEnabled) {
    const rows = {};
    if (!values.variantType) errors.variants = 'Choisissez le type de variante.';
    else if (values.variantType === 'autre' && !values.variantTypeLabel.trim()) {
      errors.variants = 'Précisez le nom de la variante « Autre ».';
    } else if (!values.variantOptions.length) {
      errors.variants = 'Ajoutez au moins une option ou désactivez les variantes.';
    }
    const seen = new Set();
    values.variantOptions.forEach((row) => {
      const label = row.label.trim();
      const rowPrice = Number(row.price);
      if (!label) rows[row.key] = 'Nom obligatoire.';
      else if (seen.has(label.toLowerCase())) rows[row.key] = 'Option déjà utilisée.';
      else if (!row.price || Number.isNaN(rowPrice) || rowPrice <= 0) rows[row.key] = 'Prix supérieur à 0 obligatoire.';
      else if (values.isStockable && row.stock !== '' && Number(row.stock) < 0) rows[row.key] = 'Stock invalide.';
      seen.add(label.toLowerCase());
    });
    if (Object.keys(rows).length) errors.variantRows = rows;
  }
  return errors;
}

export function buildProductPayload(values, { mode = 'create' } = {}) {
  const payload = {
    name: values.name.trim(),
    description: values.description.trim(),
    price: toDecimalString(values.price),
    promotional_price: values.promoPrice.trim() ? toDecimalString(values.promoPrice) : null,
    cost_price: toDecimalString(values.costPrice || '0'),
    is_stockable: values.isStockable,
    low_stock_threshold: values.isStockable ? toDecimalString(values.lowStockThreshold || '0') : '0',
    barcode: values.barcode.trim(),
    boutique_category: values.boutiqueCategory,
    boutique_subcategory: values.boutiqueSubcategory,
    video_url: values.videoMode === VIDEO_MODES.LINK ? values.videoUrl.trim() : '',
    delivery_vehicle: values.deliveryVehicle,
    // Master 5 §2 : livraison et frais de service toujours à la charge du client.
    delivery_paid_by: 'customer',
    processing_fee_paid_by: 'customer',
    koumi_fee_paid_by: values.koumiFeePaidByCustomer ? 'customer' : 'seller',
    variant_type: values.variantsEnabled ? values.variantType : '',
    variant_type_label: values.variantsEnabled && values.variantType === 'autre' ? values.variantTypeLabel.trim() : '',
    variant_options: values.variantsEnabled
      ? values.variantOptions.map((row) => ({
          label: row.label.trim(),
          stock: values.isStockable ? String(Math.max(0, Number(row.stock) || 0)) : '0',
          price: toDecimalString(row.price),
        }))
      : [],
  };
  if (mode === 'create') {
    if (values.internalCategoryId) payload.category_id = values.internalCategoryId;
    payload.product_type = 'physical';
    payload.initial_stock = values.isStockable ? toDecimalString(values.initialStock || '0') : '0';
  } else {
    payload.category_id = values.internalCategoryId || null;
  }
  return payload;
}
