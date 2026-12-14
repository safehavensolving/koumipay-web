/**
 * Constantes partagées avec le serveur (miroir de koumi-pay/src/api/realEstate.js)
 * et petits utilitaires du module Biens / Hôtel.
 */
import { ApiError, extractPagedResults } from '../../api/client';
import { WEB_BASE_URL } from '../../utils/shareLinks';

export const REQUEST_BUCKETS = [
  { key: '', label: 'Toutes' },
  { key: 'visit', label: 'Visites' },
  { key: 'booking', label: 'Réservations' },
  { key: 'rental', label: 'Locations' },
];

export const AVAILABILITY_OPTIONS = [
  { value: 'available', label: 'Disponible' },
  { value: 'unavailable', label: 'Indisponible' },
  { value: 'reserved', label: 'Réservé' },
  { value: 'rented', label: 'Loué' },
  { value: 'sold', label: 'Vendu' },
  { value: 'maintenance', label: 'En maintenance' },
  { value: 'archived', label: 'Archivé' },
];

/** Types dont la disponibilité se gère aussi par calendrier (dates). */
export const DATE_BASED_PROPERTY_TYPES = ['residence', 'hotel_room', 'vehicle_rent'];

export const HOTEL_PROPERTY_FILTERS = [
  { key: '', label: 'Toutes', params: {} },
  { key: 'active', label: 'Disponibles', params: { availability: 'available' } },
  { key: 'inactive', label: 'Indisponibles', params: { availability: 'unavailable' } },
  { key: 'pending', label: 'En attente', params: { moderationStatus: 'pending' } },
  { key: 'rejected', label: 'Refusées', params: { moderationStatus: 'rejected' } },
];

export const PROPERTY_FILTERS = [
  { key: '', label: 'Tous', params: {} },
  { key: 'active', label: 'Actifs', params: { availability: 'available' } },
  { key: 'inactive', label: 'Inactifs', params: { availability: 'unavailable' } },
  { key: 'pending', label: 'En attente', params: { moderationStatus: 'pending' } },
  { key: 'rejected', label: 'Refusés', params: { moderationStatus: 'rejected' } },
  { key: 'rented', label: 'Loués', params: { availability: 'rented' } },
  { key: 'sold', label: 'Vendus', params: { availability: 'sold' } },
];

/** Tons des pastilles (classes Tailwind du thème). */
export const AVAILABILITY_TONES = {
  available: 'bg-success-bg text-success-text',
  unavailable: 'bg-neutral-bg text-muted',
  reserved: 'bg-warning-bg text-warning-text',
  rented: 'bg-info-bg text-info-text',
  sold: 'bg-purple-bg text-purple-text',
  archived: 'bg-neutral-bg text-muted',
  maintenance: 'bg-warning-bg-soft text-warning-text-soft',
};

export const MODERATION_TONES = {
  approved: 'bg-success-bg text-success-text',
  pending: 'bg-warning-bg text-warning-text',
  rejected: 'bg-danger-bg text-danger-text',
  blocked: 'bg-danger-bg text-danger-text',
  draft: 'bg-neutral-bg text-muted',
  archived: 'bg-neutral-bg text-muted',
};

export const REQUEST_STATUS_TONES = {
  pending: 'bg-warning-bg text-warning-text',
  confirmed: 'bg-success-bg text-success-text',
  in_progress: 'bg-info-bg text-info-text',
  completed: 'bg-purple-bg text-purple-text',
  refused: 'bg-danger-bg text-danger-text',
  cancelled: 'bg-neutral-bg text-muted',
};

// ── Variante Biens / Hôtel ──────────────────────────────────────────────────

/** Chemins du module selon la variante (`biens` ou `hotel`). */
export function modulePaths(variant) {
  if (variant === 'hotel') {
    return {
      home: '/hotel',
      profile: '/hotel/profil',
      list: '/hotel/chambres',
      create: '/hotel/chambres/nouvelle',
      detail: (id) => `/hotel/chambres/${id}`,
      edit: (id) => `/hotel/chambres/${id}/modifier`,
      calendar: (id) => `/hotel/chambres/${id}/calendrier`,
      requests: '/hotel/reservations',
      request: (id) => `/hotel/reservations/${id}`,
      arrival: '/hotel/arrivee',
    };
  }
  return {
    home: '/biens',
    profile: '/biens/profil',
    list: '/biens/annonces',
    create: '/biens/annonces/nouvelle',
    detail: (id) => `/biens/annonces/${id}`,
    edit: (id) => `/biens/annonces/${id}/modifier`,
    calendar: (id) => `/biens/annonces/${id}/calendrier`,
    requests: '/biens/demandes',
    request: (id) => `/biens/demandes/${id}`,
  };
}

/** Lien public d'un bien — `/bien/<id>` au singulier (koumi-pay/src/constants/share.js). */
export function propertyShareLink(id) {
  return id ? `${WEB_BASE_URL}/bien/${id}` : '';
}

// ── Erreurs ─────────────────────────────────────────────────────────────────

export function errorMessage(e, fallback) {
  return e instanceof ApiError ? e.message : e?.message || fallback;
}

export function isProfileMissing(e) {
  return e instanceof ApiError && (e.status === 404 || e.firstCode === 'profile_missing');
}

/** Erreurs de validation du serveur indexées par champ (`errors[].field`). */
export function serverFieldErrors(e) {
  const next = {};
  if (!(e instanceof ApiError)) return next;
  e.errors.forEach((item) => {
    if (item?.field && !next[item.field]) next[item.field] = item.message || item.detail || '';
  });
  return next;
}

// ── Dates et montants ───────────────────────────────────────────────────────

/** AAAA-MM-JJ (ou ISO) → JJ/MM/AAAA. */
export function formatDay(value) {
  if (!value) return '';
  const raw = String(value);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export function formatAmount(value, currency) {
  const amount = Math.round(Number(value ?? 0));
  const text = amount.toLocaleString('fr-FR').replace(/[  ]/g, ' ');
  return `${text} ${currency || 'GNF'}`;
}

/** Page d'une liste paginée → `{ results, next }` (enveloppe Koumi). */
export function pageOf(json) {
  const { results, next, count } = extractPagedResults(json);
  return { results, next, count };
}

// ── Icônes du catalogue (noms MaterialCommunityIcons → emoji) ───────────────

const ICON_EMOJIS = [
  ['wifi', '📶'],
  ['snowflake', '❄️'],
  ['fan', '🌀'],
  ['television', '📺'],
  ['pool', '🏊'],
  ['piscine', '🏊'],
  ['parking', '🅿️'],
  ['garage', '🚗'],
  ['car', '🚗'],
  ['steering', '🚗'],
  ['road', '🛣️'],
  ['bed', '🛏️'],
  ['sofa', '🛋️'],
  ['counter', '🍳'],
  ['stove', '🍳'],
  ['silverware', '🍽️'],
  ['microwave', '🍳'],
  ['fridge', '🧊'],
  ['kettle', '☕'],
  ['coffee', '☕'],
  ['glass', '🍸'],
  ['shower', '🚿'],
  ['toilet', '🚽'],
  ['water-boiler', '♨️'],
  ['water', '💧'],
  ['washing', '🧺'],
  ['iron', '👕'],
  ['hanger', '👕'],
  ['wardrobe', '🚪'],
  ['balcony', '🌅'],
  ['beach', '🏖️'],
  ['weather', '☀️'],
  ['solar', '☀️'],
  ['flash', '⚡'],
  ['flower', '🌷'],
  ['tree', '🌳'],
  ['image-filter', '⛰️'],
  ['gate', '🚧'],
  ['cctv', '📹'],
  ['shield', '🛡️'],
  ['elevator', '🛗'],
  ['dumbbell', '🏋️'],
  ['desk', '💼'],
  ['broom', '🧹'],
  ['paw', '🐾'],
  ['baby', '👶'],
  ['smoking', '🚭'],
  ['wheelchair', '♿'],
  ['fire', '🔥'],
  ['bluetooth', '🔊'],
  ['gps', '📍'],
  ['crosshairs', '📍'],
  ['map', '🗺️'],
  ['floor-plan', '📐'],
  ['certificate', '📜'],
  ['file-sign', '✍️'],
  ['card-account', '🪪'],
  ['file', '📄'],
  ['room-service', '🛎️'],
  ['gift', '🎁'],
  ['account-group', '👥'],
  ['hammer', '🛠️'],
  ['home', '🏠'],
  ['door', '🚪'],
];

export function iconEmoji(name, fallback = '✔️') {
  const key = String(name || '').toLowerCase();
  if (!key) return fallback;
  const hit = ICON_EMOJIS.find(([needle]) => key.includes(needle));
  return hit ? hit[1] : fallback;
}
