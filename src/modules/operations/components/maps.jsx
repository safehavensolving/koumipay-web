/**
 * Cartes Leaflet des livraisons (fond OpenStreetMap, comme la page publique
 * de suivi `/d/<token>/` — une clé Google Maps JavaScript n'existe pas pour
 * le web, voir koumi-pay/CLAUDE.md « Page publique de suivi »).
 *
 * - `DeliveryRoutePickerMap` : équivalent de DeliveryRoutePicker (mobile) —
 *   un clic place le point actif (Départ / Arrivée), les marqueurs se
 *   déplacent au glisser, un trait pointillé relie les deux points.
 * - `DeliveryTrackingMap` : départ, arrivée, itinéraire routier décodé depuis
 *   `…/route/` et moto du livreur accrochée au tracé, orientée dans le sens
 *   de la marche (même logique que le mobile).
 *
 * Marqueurs en `divIcon` (pastilles CSS) : pas d'images à empaqueter.
 */
import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { CONAKRY } from '../geo';

const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const TILE_ATTRIBUTION = '&copy; OpenStreetMap';

function pinIcon(color, label) {
  return L.divIcon({
    className: '',
    html: `<div style="width:30px;height:30px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:${color};border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center"><span style="transform:rotate(45deg);color:#fff;font:700 12px sans-serif">${label}</span></div>`,
    iconSize: [30, 30],
    iconAnchor: [15, 30],
  });
}

const PICKUP_COLOR = '#16A34A';
const DROPOFF_COLOR = '#DC2626';

function num(value) {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function point(lat, lng) {
  const a = num(lat);
  const b = num(lng);
  return a != null && b != null ? [a, b] : null;
}

function createMap(container, { interactive = true } = {}) {
  const map = L.map(container, {
    zoomControl: true,
    scrollWheelZoom: false,
    // Sur téléphone, la carte ne vole pas le défilement de la page (même
    // piège que la page publique de suivi).
    dragging: interactive ? true : !L.Browser.mobile,
  }).setView([CONAKRY.lat, CONAKRY.lng], 13);
  L.tileLayer(TILE_URL, { maxZoom: 19, attribution: TILE_ATTRIBUTION }).addTo(map);
  return map;
}

/**
 * @param {{ pickup: {lat,lng}, dropoff: {lat,lng}, activeRole: 'pickup'|'dropoff',
 *   onChange: (role, lat, lng) => void, focusKey?: string, className?: string }} props
 * `focusKey` change quand un point est posé de l'extérieur (recherche,
 * position détectée, position partagée) : la carte se recentre alors.
 */
export function DeliveryRoutePickerMap({ pickup, dropoff, activeRole, onChange, focusKey, className = '' }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const markersRef = useRef({ pickup: null, dropoff: null });
  const lineRef = useRef(null);
  const roleRef = useRef(activeRole);
  const onChangeRef = useRef(onChange);
  roleRef.current = activeRole;
  onChangeRef.current = onChange;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return undefined;
    const map = createMap(containerRef.current);
    map.on('click', (e) => onChangeRef.current?.(roleRef.current, e.latlng.lat, e.latlng.lng));
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
      markersRef.current = { pickup: null, dropoff: null };
      lineRef.current = null;
    };
  }, []);

  const pickupPoint = point(pickup?.lat, pickup?.lng);
  const dropoffPoint = point(dropoff?.lat, dropoff?.lng);
  const pKey = pickupPoint ? pickupPoint.join(',') : '';
  const dKey = dropoffPoint ? dropoffPoint.join(',') : '';

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const sync = (role, pt, color, label) => {
      let marker = markersRef.current[role];
      if (!pt) {
        if (marker) {
          marker.remove();
          markersRef.current[role] = null;
        }
        return;
      }
      if (!marker) {
        marker = L.marker(pt, { draggable: true, icon: pinIcon(color, label) }).addTo(map);
        marker.on('dragend', (e) => {
          const ll = e.target.getLatLng();
          onChangeRef.current?.(role, ll.lat, ll.lng);
        });
        markersRef.current[role] = marker;
      } else {
        marker.setLatLng(pt);
      }
    };
    sync('pickup', pickupPoint, PICKUP_COLOR, 'D');
    sync('dropoff', dropoffPoint, DROPOFF_COLOR, 'A');

    if (lineRef.current) {
      lineRef.current.remove();
      lineRef.current = null;
    }
    if (pickupPoint && dropoffPoint) {
      lineRef.current = L.polyline([pickupPoint, dropoffPoint], {
        color: '#0F172A',
        weight: 3,
        dashArray: '6 8',
        opacity: 0.7,
      }).addTo(map);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pKey, dKey]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusKey) return;
    const pts = [pickupPoint, dropoffPoint].filter(Boolean);
    if (pts.length === 2) map.fitBounds(pts, { padding: [40, 40], maxZoom: 16 });
    else if (pts.length === 1) map.setView(pts[0], 16);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusKey]);

  return <div ref={containerRef} className={`rounded-2xl overflow-hidden h-80 sm:h-96 z-0 ${className}`} />;
}

// ── Suivi du livreur (portage de koumi-pay DeliveryTrackingMap) ─────────────

const ROUTE_COLOR = '#16A34A';
// Distance max (m) entre la position GPS et le tracé pour « accrocher » la moto
// à la ligne ; au-delà, le livreur a quitté l'itinéraire.
const ROUTE_SNAP_TOLERANCE_METERS = 100;
// Petit recul toléré (bruit GPS) sans faire reculer la moto sur la ligne.
const ROUTE_SNAP_BACKWARD_SLACK_METERS = 20;
const OFF_ROUTE_REROUTE_MIN_TICKS = 2;
const OFF_ROUTE_REROUTE_COOLDOWN_MS = 90_000;

const toRad = (d) => (d * Math.PI) / 180;

function haversineMeters(a, b) {
  const R = 6_371_000;
  const dLat = toRad(b[0] - a[0]);
  const dLng = toRad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.asin(Math.sqrt(h));
}

/** Cap géographique (0° = nord, sens horaire) de a vers b. */
function bearingDegrees(a, b) {
  const dLng = toRad(b[1] - a[1]);
  const lat1 = toRad(a[0]);
  const lat2 = toRad(b[0]);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

function closestPointOnSegment(p, a, b) {
  const cosLat = Math.cos(toRad((a[0] + b[0]) / 2)) || 1e-9;
  const px = p[1] * cosLat, py = p[0];
  const ax = a[1] * cosLat, ay = a[0];
  const bx = b[1] * cosLat, by = b[0];
  const abx = bx - ax, aby = by - ay;
  const lengthSq = abx * abx + aby * aby;
  const t = lengthSq > 0 ? Math.min(1, Math.max(0, ((px - ax) * abx + (py - ay) * aby) / lengthSq)) : 0;
  return { t, point: [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])] };
}

function buildRouteMeta(coords) {
  const cumulative = [0];
  for (let i = 1; i < coords.length; i++) cumulative.push(cumulative[i - 1] + haversineMeters(coords[i - 1], coords[i]));
  return { cumulative, totalLength: cumulative[cumulative.length - 1] || 0 };
}

function projectPointOnRoute(p, coords, cumulative) {
  let best = null;
  for (let i = 0; i < coords.length - 1; i++) {
    const { t, point: candidate } = closestPointOnSegment(p, coords[i], coords[i + 1]);
    const distanceFromRoute = haversineMeters(p, candidate);
    if (!best || distanceFromRoute < best.distanceFromRoute) {
      best = { point: candidate, distanceFromRoute, segmentIndex: i, traveledLength: cumulative[i] + t * (cumulative[i + 1] - cumulative[i]) };
    }
  }
  return best;
}

function pointAtTraveledLength(coords, cumulative, target) {
  const last = coords.length - 1;
  if (target <= 0) return { point: coords[0], segmentIndex: 0 };
  if (target >= cumulative[last]) return { point: coords[last], segmentIndex: last - 1 };
  for (let i = 0; i < last; i++) {
    if (target <= cumulative[i + 1]) {
      const len = cumulative[i + 1] - cumulative[i];
      const t = len > 0 ? (target - cumulative[i]) / len : 0;
      return { point: [coords[i][0] + t * (coords[i + 1][0] - coords[i][0]), coords[i][1] + t * (coords[i + 1][1] - coords[i][1])], segmentIndex: i };
    }
  }
  return { point: coords[last], segmentIndex: last - 1 };
}

/**
 * Orientation de la moto (même règle que le mobile) : le dessin regarde vers
 * l'EST ; au-delà de ±90° elle roulerait sur le toit, donc pour un cap vers
 * l'ouest on prend son miroir.
 */
function motoOrientation(heading) {
  if (heading == null) return { mirrored: false, rotation: 0 };
  const h = ((heading % 360) + 360) % 360;
  if (h <= 180) return { mirrored: false, rotation: h - 90 };
  return { mirrored: true, rotation: h - 270 };
}

// Moto vectorielle tournée vers l'est (roues, cadre, guidon, pilote).
const MOTO_SVG =
  '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
  '<circle cx="5" cy="17" r="3"/><circle cx="19" cy="17" r="3"/>' +
  '<path d="M5 17h4l3-5h4l3 5"/><path d="M15 12l-1-4h3"/><path d="M9 12h3"/><circle cx="12" cy="6" r="1.6" fill="#fff"/></svg>';

function motoIcon(heading) {
  const { mirrored, rotation } = motoOrientation(heading);
  return L.divIcon({
    className: '',
    html:
      `<div style="width:34px;height:34px;border-radius:50%;background:${ROUTE_COLOR};border:2px solid #fff;display:flex;align-items:center;justify-content:center;transform:rotate(${rotation}deg)">` +
      `<div style="display:flex;transform:scaleX(${mirrored ? -1 : 1})">${MOTO_SVG}</div></div>`,
    iconSize: [34, 34],
    iconAnchor: [17, 17],
  });
}

function arrowIcon(bearing) {
  return L.divIcon({
    className: '',
    html: `<div style="width:18px;height:18px;display:flex;align-items:center;justify-content:center;transform:rotate(${bearing}deg)"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 15l6-6 6 6"/></svg></div>`,
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  });
}

/** Chevrons de direction le long du tracé (style Google Maps). */
function directionArrows(coords, meta) {
  if (coords.length < 2 || !(meta.totalLength > 0)) return [];
  const arrows = [];
  const count = Math.min(8, Math.max(2, Math.floor(meta.totalLength / 600)));
  for (let i = 1; i <= count; i++) {
    const { point, segmentIndex } = pointAtTraveledLength(coords, meta.cumulative, (meta.totalLength * i) / (count + 1));
    const a = coords[segmentIndex];
    const b = coords[Math.min(segmentIndex + 1, coords.length - 1)];
    if (!a || !b || haversineMeters(a, b) < 1) continue;
    arrows.push({ point, bearing: bearingDegrees(a, b) });
  }
  return arrows;
}

/**
 * Suivi d'une course : départ, arrivée, itinéraire routier, moto du livreur.
 * Comme le mobile : la moto est accrochée au tracé et orientée dans le sens de
 * la marche, la carte la suit tant que l'utilisateur ne la déplace pas
 * (bouton de recentrage), chevrons de direction, bandeaux d'état et légende.
 *
 * @param {{ pickup: [lat,lng]|null, dropoff: [lat,lng]|null, deliverer: [lat,lng]|null,
 *   delivererOnline: boolean, route: Array<[lat,lng]>|null, routeFailed?: boolean,
 *   onOffRoute?: () => void, onRouteProgress?: (remainingFraction: number) => void,
 *   className?: string }} props
 *   - `onOffRoute` : le livreur a quitté l'itinéraire (2 positions de suite, 90 s mini entre deux appels) → recalcul ;
 *   - `onRouteProgress` : part du trajet restant (0–1), pour la durée / distance restantes.
 */
export function DeliveryTrackingMap({
  pickup, dropoff, deliverer, delivererOnline, route, routeFailed = false, onOffRoute, onRouteProgress, className = '',
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const layersRef = useRef({ pickup: null, dropoff: null, deliverer: null, route: null, arrows: [] });
  const fittedKeyRef = useRef('');
  const followRef = useRef(true);
  const routeRef = useRef({ coords: [], meta: { cumulative: [0], totalLength: 0 } });
  const trackRef = useRef({ lastTarget: null, lastTraveled: null, offTicks: 0, lastOffRouteAt: 0, heading: null });
  const callbacksRef = useRef({ onOffRoute, onRouteProgress });
  callbacksRef.current = { onOffRoute, onRouteProgress };

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return undefined;
    const map = createMap(containerRef.current, { interactive: false });
    // Le haut de la carte porte le bandeau d'état et le bouton de recentrage.
    map.zoomControl?.setPosition('bottomright');
    // Les tuiles suivent la taille réelle du cadre (mise en page, rotation).
    const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => map.invalidateSize()) : null;
    resizeObserver?.observe(containerRef.current);
    // L'utilisateur reprend la main : la carte arrête de suivre la moto.
    map.on('dragstart', () => {
      followRef.current = false;
    });
    map.on('zoomstart', (e) => {
      if (e?.originalEvent) followRef.current = false;
    });
    mapRef.current = map;
    return () => {
      resizeObserver?.disconnect();
      map.remove();
      mapRef.current = null;
      layersRef.current = { pickup: null, dropoff: null, deliverer: null, route: null, arrows: [] };
      fittedKeyRef.current = '';
    };
  }, []);

  const pKey = pickup ? pickup.join(',') : '';
  const dKey = dropoff ? dropoff.join(',') : '';
  const lKey = deliverer ? deliverer.join(',') : '';
  const routeKey = route?.length ? `${route.length}:${route[0].join(',')}:${route[route.length - 1].join(',')}` : '';

  // Repères fixes + tracé + chevrons (seulement quand ils changent).
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const layers = layersRef.current;
    const syncPin = (key, pt, icon) => {
      if (!pt) {
        layers[key]?.remove();
        layers[key] = null;
      } else if (!layers[key]) layers[key] = L.marker(pt, { icon, keyboard: false }).addTo(map);
      else layers[key].setLatLng(pt);
    };
    syncPin('pickup', pickup, pinIcon(PICKUP_COLOR, 'D'));
    syncPin('dropoff', dropoff, pinIcon(DROPOFF_COLOR, 'A'));

    layers.route?.remove();
    layers.arrows.forEach((m) => m.remove());
    layers.arrows = [];
    const coords = route?.length > 1 ? route : [];
    routeRef.current = { coords, meta: buildRouteMeta(coords) };
    trackRef.current.lastTraveled = null;
    if (coords.length > 1) {
      layers.route = L.polyline(coords, { color: ROUTE_COLOR, weight: 6, opacity: 0.9 }).addTo(map);
      layers.arrows = directionArrows(coords, routeRef.current.meta).map((a) =>
        L.marker(a.point, { icon: arrowIcon(a.bearing), interactive: false, keyboard: false }).addTo(map),
      );
    } else {
      // Pas d'itinéraire routier : trait pointillé entre les points connus.
      const line = [deliverer, pickup, dropoff].filter(Boolean);
      layers.route = line.length > 1 ? L.polyline(line, { color: ROUTE_COLOR, weight: 3, dashArray: '10 8' }).addTo(map) : null;
    }

    // Cadrage à chaque nouvelle destination (changement de phase).
    const fitKey = `${pKey}|${dKey}|${coords.length ? 'route' : 'none'}`;
    if (fittedKeyRef.current !== fitKey) {
      fittedKeyRef.current = fitKey;
      const pts = coords.length > 1 ? coords : [pickup, dropoff, deliverer].filter(Boolean);
      if (pts.length > 1) map.fitBounds(pts, { padding: [48, 36], maxZoom: 16 });
      else if (pts.length === 1) map.setView(pts[0], 15);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pKey, dKey, routeKey]);

  // Moto : accrochée au tracé, orientée, suivie par la caméra.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const layers = layersRef.current;
    const track = trackRef.current;
    if (!deliverer) {
      layers.deliverer?.remove();
      layers.deliverer = null;
      track.lastTarget = null;
      return;
    }
    const { coords, meta } = routeRef.current;
    let target = deliverer;
    let heading = null;
    if (coords.length >= 2 && meta.totalLength > 0) {
      const proj = projectPointOnRoute(deliverer, coords, meta.cumulative);
      if (proj && proj.distanceFromRoute <= ROUTE_SNAP_TOLERANCE_METERS) {
        track.offTicks = 0;
        let traveled = proj.traveledLength;
        if (track.lastTraveled != null && traveled < track.lastTraveled && track.lastTraveled - traveled <= ROUTE_SNAP_BACKWARD_SLACK_METERS) {
          traveled = track.lastTraveled;
        }
        track.lastTraveled = traveled;
        const snapped = pointAtTraveledLength(coords, meta.cumulative, traveled);
        target = snapped.point;
        const a = coords[snapped.segmentIndex];
        const b = coords[Math.min(snapped.segmentIndex + 1, coords.length - 1)];
        if (a && b && haversineMeters(a, b) > 1) heading = bearingDegrees(a, b);
        callbacksRef.current.onRouteProgress?.(Math.max(0, Math.min(1, 1 - traveled / meta.totalLength)));
      } else {
        // Le livreur a vraiment quitté l'itinéraire : position brute + recalcul.
        track.lastTraveled = null;
        track.offTicks += 1;
        const cooled = Date.now() - track.lastOffRouteAt >= OFF_ROUTE_REROUTE_COOLDOWN_MS;
        if (track.offTicks >= OFF_ROUTE_REROUTE_MIN_TICKS && cooled) {
          track.offTicks = 0;
          track.lastOffRouteAt = Date.now();
          callbacksRef.current.onOffRoute?.();
        }
      }
    }
    // Hors tracé : cap déduit du déplacement entre deux positions.
    if (heading == null && track.lastTarget && haversineMeters(track.lastTarget, target) > 3) {
      heading = bearingDegrees(track.lastTarget, target);
    }
    track.lastTarget = target;
    if (heading != null) track.heading = heading;

    const icon = motoIcon(track.heading);
    if (!layers.deliverer) layers.deliverer = L.marker(target, { icon, keyboard: false, zIndexOffset: 1000 }).addTo(map);
    else {
      layers.deliverer.setLatLng(target);
      layers.deliverer.setIcon(icon);
    }
    layers.deliverer.bindTooltip(delivererOnline ? 'Position GPS en direct' : 'Dernière position GPS connue');
    if (followRef.current) map.panTo(target, { animate: true, duration: 0.8 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lKey, routeKey, delivererOnline]);

  const recenter = () => {
    followRef.current = true;
    const map = mapRef.current;
    const target = trackRef.current.lastTarget;
    if (!map) return;
    if (target) map.setView(target, 16, { animate: true });
    else {
      const pts = [pickup, dropoff].filter(Boolean);
      if (pts.length > 1) map.fitBounds(pts, { padding: [48, 36], maxZoom: 16 });
    }
  };

  return (
    <div className={`relative rounded-2xl overflow-hidden h-80 sm:h-[420px] z-0 ${className}`}>
      <div ref={containerRef} className="absolute inset-0" />
      <button
        type="button"
        onClick={recenter}
        aria-label="Recentrer la carte sur le livreur et reprendre le suivi automatique"
        title="Recentrer sur le livreur"
        className="absolute top-3 right-3 z-[500] size-[42px] rounded-full bg-white/95 border border-border shadow flex items-center justify-center text-lg cursor-pointer hover:bg-white"
      >
        ⌖
      </button>
      {deliverer ? (
        <div className="absolute top-3 left-3 z-[500] flex items-center gap-2 rounded-full bg-white/95 px-3 py-1.5 shadow text-xs font-semibold text-navy">
          <span className="size-2 rounded-full" style={{ backgroundColor: delivererOnline ? ROUTE_COLOR : '#94A3B8' }} />
          {delivererOnline ? 'Position livreur en direct' : 'Dernière position connue'}
        </div>
      ) : delivererOnline ? (
        <div className="absolute top-3 left-3 z-[500] flex items-center gap-2 rounded-full bg-warning-bg px-3 py-1.5 shadow text-xs font-semibold text-warning-text">
          ⌖ Position GPS en cours de réception…
        </div>
      ) : null}
      {deliverer && routeFailed && !(route?.length > 1) ? (
        <div className="absolute top-14 left-3 z-[500] rounded-full bg-amber-50 px-3 py-1 text-[11px] font-medium text-amber-800 shadow">
          📍 Trajet approximatif — itinéraire routier non disponible
        </div>
      ) : null}
      <div className="absolute bottom-3 left-3 z-[500] flex items-center gap-3 rounded-full bg-white/95 px-3 py-1.5 shadow text-[11px] font-medium text-navy">
        <span className="flex items-center gap-1"><span className="size-2.5 rounded-full bg-[#16A34A]" />Départ</span>
        <span className="flex items-center gap-1"><span className="size-2.5 rounded-full bg-[#DC2626]" />Arrivée</span>
        <span className="flex items-center gap-1 text-[#16A34A]">🏍 <span className="text-navy">Livreur</span></span>
      </div>
    </div>
  );
}
