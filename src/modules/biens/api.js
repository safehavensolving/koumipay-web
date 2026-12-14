/**
 * API Biens & Hôtel — copie de koumi-pay/src/api/realEstate.js (mêmes chemins,
 * mêmes paramètres) + occupations des chambres (koumi-pay/src/api/partnerDomain.js).
 * Toutes les règles métier (caractéristiques, nuits, montants, chevauchements)
 * vivent côté serveur : ce module ne fait que transporter.
 */
import { apiRequestWithAuth } from '../../api/client';

const BASE = '/real-estate';

function withQuery(path, params) {
  const q = new URLSearchParams();
  Object.entries(params || {}).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') q.append(k, String(v));
  });
  const s = q.toString();
  return s ? `${path}?${s}` : path;
}

// ── Profil agence / hôtel ───────────────────────────────────────────────────

/** 404 (`profile_missing`) tant qu'aucun profil n'existe → onboarding. */
export function getRealEstateProfile() {
  return apiRequestWithAuth(`${BASE}/profile/`);
}

/** Crée ou met à jour le profil (idempotent côté serveur). */
export function saveRealEstateProfile(payload) {
  return apiRequestWithAuth(`${BASE}/profile/`, { method: 'POST', body: payload });
}

export function getRealEstateDashboard() {
  return apiRequestWithAuth(`${BASE}/dashboard/`);
}

// ── Catalogue ───────────────────────────────────────────────────────────────

export function getPropertyTypes() {
  return apiRequestWithAuth(`${BASE}/types/`);
}

export function getCities() {
  return apiRequestWithAuth(`${BASE}/public/cities/`);
}

// ── Biens ───────────────────────────────────────────────────────────────────

export function getProperties(params = {}) {
  return apiRequestWithAuth(
    withQuery(`${BASE}/properties/`, {
      property_type: params.propertyType,
      module: params.module,
      availability: params.availability,
      moderation_status: params.moderationStatus,
      city: params.city,
      search: params.search,
      ordering: params.ordering,
      page: params.page,
      page_size: params.pageSize,
    })
  );
}

export function getProperty(id) {
  return apiRequestWithAuth(`${BASE}/properties/${id}/`);
}

export function createProperty(payload) {
  return apiRequestWithAuth(`${BASE}/properties/`, { method: 'POST', body: payload });
}

export function updateProperty(id, payload) {
  return apiRequestWithAuth(`${BASE}/properties/${id}/`, { method: 'PATCH', body: payload });
}

export function setPropertyAvailability(id, availability) {
  return apiRequestWithAuth(`${BASE}/properties/${id}/availability/`, {
    method: 'POST',
    body: { availability },
  });
}

export function blockPropertyPeriod(id, { startDate, endDate, reason }) {
  return apiRequestWithAuth(`${BASE}/properties/${id}/block-period/`, {
    method: 'POST',
    body: { start_date: startDate, end_date: endDate, reason: reason || '' },
  });
}

export function getPropertyBlockedPeriods(id) {
  return apiRequestWithAuth(`${BASE}/properties/${id}/blocked-periods/`);
}

export function unblockPropertyPeriod(id, periodId) {
  return apiRequestWithAuth(
    `${BASE}/properties/${id}/blocked-periods/?period_id=${encodeURIComponent(periodId)}`,
    { method: 'DELETE' }
  );
}

// ── Galerie et vidéo ────────────────────────────────────────────────────────

export function getPropertyPhotos(id) {
  return apiRequestWithAuth(`${BASE}/properties/${id}/photos/`);
}

/** @param {File[]} files */
export function uploadPropertyPhotos(id, files) {
  const form = new FormData();
  (files || []).forEach((file) => form.append('images', file));
  return apiRequestWithAuth(`${BASE}/properties/${id}/photos/`, { method: 'POST', body: form });
}

export function deletePropertyPhoto(id, photoId) {
  return apiRequestWithAuth(`${BASE}/properties/${id}/photos/?photo_id=${encodeURIComponent(photoId)}`, {
    method: 'DELETE',
  });
}

export function setPropertyPrimaryPhoto(id, photoId) {
  return apiRequestWithAuth(`${BASE}/properties/${id}/photos/primary/`, {
    method: 'POST',
    body: { photo_id: photoId },
  });
}

export function uploadPropertyVideo(id, file, durationSeconds, thumbnail) {
  const form = new FormData();
  form.append('video', file);
  form.append('duration_seconds', String(Math.round(durationSeconds)));
  if (thumbnail) form.append('thumbnail', thumbnail, 'thumbnail.jpg');
  return apiRequestWithAuth(`${BASE}/properties/${id}/video/`, { method: 'POST', body: form });
}

export function deletePropertyVideo(id) {
  return apiRequestWithAuth(`${BASE}/properties/${id}/video/`, { method: 'DELETE' });
}

// ── Demandes ────────────────────────────────────────────────────────────────

export function getPropertyRequests(params = {}) {
  return apiRequestWithAuth(
    withQuery(`${BASE}/requests/`, {
      status: params.status,
      request_type: params.requestType,
      property_id: params.propertyId,
      page: params.page,
      page_size: params.pageSize,
    })
  );
}

export function getPropertyRequest(id) {
  return apiRequestWithAuth(`${BASE}/requests/${id}/`);
}

export function updateRequestStatus(id, status, internalNote) {
  return apiRequestWithAuth(`${BASE}/requests/${id}/status/`, {
    method: 'POST',
    body: { status, ...(internalNote !== undefined ? { internal_note: internalNote } : {}) },
  });
}

// ── Arrivée d'un client (réservation hôtel avec acompte, 23 nov. 2026) ──────
//
// Copie de koumi-pay/src/api/realEstate.js. L'hôtelier **lit avant de
// valider** : le scan rend la réservation et le montant à créditer sans rien
// écrire ; la confirmation déplace l'argent (commission prélevée, wallet
// crédité) et ne se reprend pas. Le jeton est redemandé à la confirmation :
// l'identifiant de la réservation, qui circule partout, ne doit pas suffire.

/** Lit un code d'arrivée. N'écrit rien, ne crédite rien. */
export function scanBookingArrivalCode(token, balancePaidMethod = 'cash') {
  return apiRequestWithAuth(`${BASE}/bookings/scan/`, {
    method: 'POST',
    body: { token, balance_paid_method: balancePaidMethod },
  });
}

/** Confirme l'arrivée. `balancePaidMethod` : cash | koumipay | no_show. */
export function confirmBookingArrival(token, balancePaidMethod, note = '') {
  return apiRequestWithAuth(`${BASE}/bookings/confirm-arrival/`, {
    method: 'POST',
    body: { token, balance_paid_method: balancePaidMethod, note },
  });
}

// ── Occupations des chambres (caisse / facturation, Master 1 §4.1) ──────────

/** `{ today, summary, occupations[] }` */
export function listShopOccupations(params) {
  return apiRequestWithAuth(withQuery('/products/occupations/', params));
}

/** Libération anticipée / annulation d'un séjour (idempotent). */
export function releaseOccupation(occupationId) {
  return apiRequestWithAuth(`/products/occupations/${occupationId}/release/`, { method: 'POST' });
}
