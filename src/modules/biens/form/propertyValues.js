/**
 * Valeurs, validation et charge utile du formulaire de publication d'un bien —
 * copie de koumi-pay/src/components/realEstate/PropertyForm.js (parties non visuelles).
 * Aucun schéma recopié : tout vient du catalogue `GET /real-estate/types/`.
 */
import { videoLinkProvider } from '../../../utils/productMedia';

export const VIDEO_MODES = { UPLOAD: 'upload', LINK: 'link' };

/** Types publiables depuis l'onglet Biens (hotel_room relève du secteur Hôtel). */
export const SELLER_PROPERTY_TYPES = ['house_rent', 'house_sale', 'land_sale', 'vehicle_rent', 'residence'];
/** Onglet Hôtel : chambre d'hôtel ou résidence. */
export const HOTEL_PROPERTY_TYPES = ['hotel_room', 'residence'];
/** Libellés des puces dans le module Hôtel (« on doit juste voir Résidence et Hôtel »). */
export const HOTEL_TYPE_LABELS = { hotel_room: 'Hôtel', residence: 'Résidence' };

export const IDENTITY_KEYS = ['housing_type', 'accommodation_type', 'vehicle_type', 'brand', 'model', 'year'];
export const PRICE_KEYS = ['negotiable', 'driver_price'];
export const LEGACY_KEYS = [
  'bedrooms',
  'living_rooms',
  'bathrooms',
  'parking',
  'garage',
  'wifi',
  'air_conditioning',
  'television',
  'transmission',
  'area_unit',
];
export const STAY_TYPES = ['residence', 'hotel_room'];
/** Master 4 §1.3 / §1.5 : superficie et « meublé » masqués pour la location de maison. */
export const HIDDEN_KEYS_BY_TYPE = { house_rent: ['area', 'area_unit', 'furnished'] };

export const PROPERTY_VIDEO_MAX_DURATION_SECONDS = 90;
export const PROPERTY_VIDEO_MAX_SIZE_BYTES = 80 * 1024 * 1024;
export const PROPERTY_VIDEO_EXTENSIONS = ['mp4', 'mov', 'm4v'];
export const DEFAULT_MAX_PHOTOS = 12;

export function emptyPropertyValues(propertyType = '') {
  return {
    propertyType,
    title: '',
    description: '',
    price: '',
    priceUnit: '',
    characteristics: {},
    amenities: [],
    documents: [],
    city: '',
    commune: '',
    district: '',
    address: '',
    latitude: '',
    longitude: '',
    availability: 'available',
    images: [],
    videoMode: VIDEO_MODES.UPLOAD,
    video: null,
    videoUrl: '',
  };
}

function amountToInput(value) {
  const n = Math.round(Number(value) || 0);
  return n > 0 ? String(n) : '';
}

export function propertyValuesFromApi(item) {
  const base = emptyPropertyValues(item?.property_type || '');
  if (!item) return base;
  const characteristics = {};
  Object.entries(item.characteristics || {}).forEach(([key, value]) => {
    if (typeof value === 'boolean' || (value && typeof value === 'object')) characteristics[key] = value;
    else if (value != null) characteristics[key] = String(value);
  });
  return {
    ...base,
    title: item.title || '',
    description: item.description || '',
    price: amountToInput(item.price),
    priceUnit: item.price_unit || '',
    characteristics,
    amenities: Array.isArray(item.amenities) ? item.amenities : [],
    documents: Array.isArray(item.documents) ? item.documents : [],
    city: item.city || '',
    commune: item.commune || '',
    district: item.district || '',
    address: item.address || '',
    latitude: item.latitude == null ? '' : String(item.latitude),
    longitude: item.longitude == null ? '' : String(item.longitude),
    availability: item.availability || 'available',
    videoMode: item.video_url ? VIDEO_MODES.LINK : VIDEO_MODES.UPLOAD,
    videoUrl: item.video_url || '',
  };
}

export function isEmptyValue(spec, value) {
  if (spec.type === 'rooms') return !value || !Object.keys(value).length;
  if (spec.type === 'bool') return typeof value !== 'boolean';
  return value == null || String(value).trim() === '';
}

/** Règles du brief. Retourne `{ champ: message }` — vide si tout est bon. */
export function validatePropertyValues(values, typeInfo, { mode = 'create' } = {}) {
  const errors = {};
  if (!typeInfo) {
    errors.type = 'Choisissez un type de bien.';
    return errors;
  }
  if (!values.title.trim()) errors.title = 'Le nom du bien est obligatoire.';
  const price = Number(String(values.price).replace(',', '.'));
  if (!String(values.price).trim()) errors.price = 'Le prix est obligatoire.';
  else if (Number.isNaN(price) || price <= 0) errors.price = 'Le prix doit être supérieur à 0.';

  const units = (typeInfo.price_units || []).map((u) => u.value);
  if (units.length > 1 && !units.includes(values.priceUnit)) errors.priceUnit = "Choisissez l'unité du prix.";

  const characteristicErrors = {};
  (typeInfo.characteristics || []).forEach((spec) => {
    const value = values.characteristics[spec.key];
    if (spec.required && isEmptyValue(spec, value)) {
      characteristicErrors[spec.key] = `${spec.label} : obligatoire.`;
    } else if (spec.type === 'time' && !isEmptyValue(spec, value)) {
      if (!/^\s*([01]?\d|2[0-3])\s*[:hH]\s*([0-5]\d)?\s*$/.test(String(value))) {
        characteristicErrors[spec.key] = `${spec.label} : heure attendue (ex. 14:00).`;
      }
    }
  });
  if (Object.keys(characteristicErrors).length) errors.characteristics = characteristicErrors;

  if (typeInfo.value !== 'hotel_room') {
    const lat = Number(values.latitude);
    const lng = Number(values.longitude);
    if (!String(values.latitude).trim() || !String(values.longitude).trim()) {
      errors.location = 'La localisation GPS est obligatoire.';
    } else if (Number.isNaN(lat) || Number.isNaN(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      errors.location = 'Coordonnées GPS invalides.';
    }
    if (!String(values.city || '').trim()) errors.city = 'Sélectionnez une ville.';
  }

  if (mode === 'create' && !values.images.length) errors.images = 'Ajoutez au moins une photo du bien.';

  if (values.videoMode === VIDEO_MODES.LINK && values.videoUrl.trim() && videoLinkProvider(values.videoUrl) !== 'youtube') {
    errors.videoUrl = 'Seuls les liens YouTube sont acceptés pour la vidéo de présentation.';
  }
  return errors;
}

/** Charge utile JSON commune création / édition. */
export function buildPropertyPayload(values, typeInfo, { mode = 'create', shopId } = {}) {
  const characteristics = {};
  (typeInfo?.characteristics || []).forEach((spec) => {
    const value = values.characteristics[spec.key];
    if (spec.type === 'rooms') {
      const rooms = {};
      Object.entries(value || {}).forEach(([room, count]) => {
        if (Number(count) > 0) rooms[room] = Number(count);
      });
      if (Object.keys(rooms).length) characteristics[spec.key] = rooms;
      return;
    }
    if (spec.type === 'bool') {
      if (typeof value === 'boolean') characteristics[spec.key] = value;
      return;
    }
    if (value != null && String(value).trim() !== '') {
      characteristics[spec.key] = spec.type === 'decimal' ? String(value).replace(',', '.').trim() : String(value).trim();
    }
  });
  if (characteristics.area && !characteristics.area_unit) characteristics.area_unit = 'm2';

  const payload = {
    title: values.title.trim(),
    description: values.description.trim(),
    price: String(values.price).replace(',', '.').trim(),
    price_unit: values.priceUnit || typeInfo?.price_units?.[0]?.value || 'fixed',
    characteristics,
    amenities: values.amenities,
    documents: values.documents,
    video_url: values.videoMode === VIDEO_MODES.LINK ? values.videoUrl.trim() : '',
  };
  if (typeInfo?.value !== 'hotel_room') {
    payload.city = values.city.trim();
    payload.commune = values.commune.trim();
    payload.district = values.district.trim();
    payload.address = values.address.trim();
    payload.latitude = String(values.latitude).trim() || null;
    payload.longitude = String(values.longitude).trim() || null;
  }
  if (mode === 'create') {
    payload.shop_id = shopId;
    payload.property_type = values.propertyType;
  }
  return payload;
}

/**
 * Lit la durée d'une vidéo de présentation et en tire une miniature — mêmes
 * bornes que le mobile (MP4/MOV/M4V, 90 s, 80 Mo) ; le serveur revalide.
 */
export function inspectPropertyVideo(file, maxDurationSeconds = PROPERTY_VIDEO_MAX_DURATION_SECONDS) {
  return new Promise((resolve, reject) => {
    const ext = String(file.name || '').split('.').pop().toLowerCase();
    if (!PROPERTY_VIDEO_EXTENSIONS.includes(ext)) {
      reject(new Error('Format refusé : MP4 ou MOV uniquement.'));
      return;
    }
    if (file.size > PROPERTY_VIDEO_MAX_SIZE_BYTES) {
      reject(new Error('Vidéo trop lourde : 80 Mo maximum.'));
      return;
    }
    const previewUrl = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    video.src = previewUrl;
    let duration = 0;
    const done = (thumbnail) => resolve({ file, durationSeconds: duration, thumbnail, previewUrl });
    video.onerror = () => {
      URL.revokeObjectURL(previewUrl);
      reject(new Error('Impossible de lire cette vidéo dans le navigateur. Essayez un MP4.'));
    };
    video.onloadedmetadata = () => {
      duration = Number(video.duration) || 0;
      if (duration > maxDurationSeconds + 0.5) {
        URL.revokeObjectURL(previewUrl);
        reject(new Error(`Vidéo trop longue : ${maxDurationSeconds} secondes maximum.`));
        return;
      }
      video.currentTime = Math.min(1, duration / 2);
    };
    video.onseeked = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = video.videoWidth || 640;
        canvas.height = video.videoHeight || 360;
        canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((blob) => done(blob), 'image/jpeg', 0.8);
      } catch {
        done(null);
      }
    };
  });
}
