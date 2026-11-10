/**
 * Cartes Leaflet des livraisons (fond OpenStreetMap, comme la page publique
 * de suivi `/d/<token>/` — une clé Google Maps JavaScript n'existe pas pour
 * le web, voir koumi-pay/CLAUDE.md « Page publique de suivi »).
 *
 * - `DeliveryRoutePickerMap` : équivalent de DeliveryRoutePicker (mobile) —
 *   un clic place le point actif (Départ / Arrivée), les marqueurs se
 *   déplacent au glisser, un trait pointillé relie les deux points.
 * - `DeliveryTrackingMap` : départ, arrivée, livreur et itinéraire routier
 *   décodé depuis `…/route/`.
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

function delivererIcon(online) {
  return L.divIcon({
    className: '',
    html: `<div style="width:34px;height:34px;border-radius:50%;background:${online ? '#16A34A' : '#64748B'};border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;font-size:17px">🛵</div>`,
    iconSize: [34, 34],
    iconAnchor: [17, 17],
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

/**
 * @param {{ pickup: [lat,lng]|null, dropoff: [lat,lng]|null, deliverer: [lat,lng]|null,
 *   delivererOnline: boolean, route: Array<[lat,lng]>|null, routeColor?: string, className?: string }} props
 */
export function DeliveryTrackingMap({ pickup, dropoff, deliverer, delivererOnline, route, routeColor = '#16A34A', className = '' }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const layersRef = useRef({ pickup: null, dropoff: null, deliverer: null, route: null });
  const fittedRef = useRef(false);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return undefined;
    mapRef.current = createMap(containerRef.current, { interactive: false });
    return () => {
      mapRef.current?.remove();
      mapRef.current = null;
      layersRef.current = { pickup: null, dropoff: null, deliverer: null, route: null };
      fittedRef.current = false;
    };
  }, []);

  const pKey = pickup ? pickup.join(',') : '';
  const dKey = dropoff ? dropoff.join(',') : '';
  const lKey = deliverer ? deliverer.join(',') : '';
  const routeKey = route?.length ? `${route.length}:${route[0].join(',')}:${route[route.length - 1].join(',')}` : '';

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const layers = layersRef.current;
    const syncMarker = (key, pt, icon) => {
      if (!pt) {
        layers[key]?.remove();
        layers[key] = null;
        return;
      }
      if (!layers[key]) layers[key] = L.marker(pt, { icon }).addTo(map);
      else {
        layers[key].setLatLng(pt);
        layers[key].setIcon(icon);
      }
    };
    syncMarker('pickup', pickup, pinIcon(PICKUP_COLOR, 'D'));
    syncMarker('dropoff', dropoff, pinIcon(DROPOFF_COLOR, 'A'));
    syncMarker('deliverer', deliverer, delivererIcon(delivererOnline));

    layers.route?.remove();
    layers.route = route?.length > 1 ? L.polyline(route, { color: routeColor, weight: 5, opacity: 0.85 }).addTo(map) : null;

    if (!fittedRef.current) {
      const pts = [pickup, dropoff, deliverer].filter(Boolean);
      if (pts.length > 1) {
        map.fitBounds(pts, { padding: [40, 40], maxZoom: 16 });
        fittedRef.current = true;
      } else if (pts.length === 1) {
        map.setView(pts[0], 15);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pKey, dKey, lKey, routeKey, delivererOnline, routeColor]);

  return <div ref={containerRef} className={`rounded-2xl overflow-hidden h-80 sm:h-[420px] z-0 ${className}`} />;
}
