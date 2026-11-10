/**
 * Outils géographiques des livraisons : distance à vol d'oiseau (l'estimation
 * du formulaire, comme sur le mobile), décodage de polyline Google (même
 * algorithme que la page publique `/d/<token>/`) et géocodage inverse.
 *
 * Géocodage inverse : Nominatim, comme le mobile quand il n'a pas de clé
 * Google — Google ne connaît aucun quartier à Conakry.
 */
const EARTH_RADIUS_KM = 6371;

export const CONAKRY = { lat: 9.537, lng: -13.6773 };

const GUINEA_BOUNDS = { minLat: 7.2, maxLat: 12.7, minLng: -15.1, maxLng: -7.6 };

export function isWithinGuinea(lat, lng) {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= GUINEA_BOUNDS.minLat &&
    lat <= GUINEA_BOUNDS.maxLat &&
    lng >= GUINEA_BOUNDS.minLng &&
    lng <= GUINEA_BOUNDS.maxLng
  );
}

function toRad(deg) {
  return (deg * Math.PI) / 180;
}

export function roundCoord(value) {
  return Math.round(value * 1e6) / 1e6;
}

export function haversineKm(lat1, lng1, lat2, lng2) {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return EARTH_RADIUS_KM * 2 * Math.asin(Math.sqrt(a));
}

/** Polyline encodée Google → [[lat, lng], …] (format Leaflet). */
export function decodePolyline(encoded) {
  const points = [];
  let index = 0;
  let lat = 0;
  let lng = 0;
  while (index < encoded.length) {
    let result = 0;
    let shift = 0;
    let byte;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lat += result & 1 ? ~(result >> 1) : result >> 1;
    result = 0;
    shift = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lng += result & 1 ? ~(result >> 1) : result >> 1;
    points.push([lat / 1e5, lng / 1e5]);
  }
  return points;
}

/** Adresse lisible d'un point en Guinée, ou '' (jamais d'exception). */
export async function reverseGeocode(lat, lng) {
  if (!isWithinGuinea(Number(lat), Number(lng))) return '';
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=0&accept-language=fr`
    );
    const json = await res.json();
    return json?.display_name || '';
  } catch {
    return '';
  }
}

/** Mise en forme de la distance / durée servies par `…/route/` (copie du mobile). */
export function formatRouteStats(distanceM, durationS) {
  const distanceKm = distanceM != null ? (distanceM / 1000).toFixed(1) : null;
  const durationMin = durationS != null ? Math.ceil(durationS / 60) : null;
  return {
    distanceText: distanceKm ? `${distanceKm} km` : null,
    durationText: durationMin
      ? durationMin >= 60
        ? `${Math.floor(durationMin / 60)}h ${durationMin % 60}min`
        : `${durationMin} min`
      : null,
  };
}
