/** Villes du catalogue et position du navigateur. */
import { useEffect, useState } from 'react';
import { getCities } from './api';

export function useCities() {
  const [cities, setCities] = useState([]);
  useEffect(() => {
    let alive = true;
    getCities()
      .then((json) => {
        if (!alive) return;
        setCities((json?.data || []).map((entry) => entry.value).filter(Boolean));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return cities;
}

/** Position du navigateur → `{ latitude, longitude }` (6 décimales). */
export function getBrowserPosition() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Localisation indisponible dans ce navigateur.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ latitude: pos.coords.latitude.toFixed(6), longitude: pos.coords.longitude.toFixed(6) }),
      (err) =>
        reject(new Error(err?.code === 1 ? 'Localisation refusée : saisissez les coordonnées ou placez le repère sur la carte.' : 'Position introuvable pour le moment.')),
      { enableHighAccuracy: true, timeout: 15000 }
    );
  });
}
