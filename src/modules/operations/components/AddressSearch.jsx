/**
 * Recherche d'adresse en Guinée — version web de DeliveryAddressSearch
 * (mobile) : même proxy serveur (`/places/autocomplete/`, `/places/geocode/`),
 * mêmes filtres (résultat en Guinée uniquement). Les suggestions locales et le
 * décodage des codes Plus du mobile ne sont pas repris : le serveur couvre
 * déjà Google, Nominatim et Photon.
 */
import { useEffect, useRef, useState } from 'react';
import { placesAutocomplete, placesGeocode } from '../api';
import { isWithinGuinea } from '../geo';

function newSessionToken() {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

function normalizeSuggestion(suggestion) {
  const prediction = suggestion?.placePrediction;
  if (!prediction || suggestion?._countryCode !== 'gn') return null;
  const latitude = Number(prediction._lat);
  const longitude = Number(prediction._lng);
  const hasCoordinates = isWithinGuinea(latitude, longitude);
  if ((suggestion._nominatim || suggestion._photon || suggestion._local) && !hasCoordinates) return null;
  if (!hasCoordinates && suggestion?._guineaRestricted !== true) return null;
  const name = prediction.structuredFormat?.mainText?.text || prediction.text?.text || '';
  return {
    place_id: prediction.placeId || '',
    name,
    address: prediction._address || prediction.text?.text || name,
    latitude: hasCoordinates ? latitude : null,
    longitude: hasCoordinates ? longitude : null,
  };
}

export function AddressSearch({ label, value, onChangeText, onSelectPlace, placeholder, bias, accent = 'emerald', actions }) {
  const [results, setResults] = useState([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState('');
  const sessionRef = useRef(newSessionToken());
  const requestRef = useRef(0);
  const typedRef = useRef(false);

  useEffect(() => {
    const q = String(value || '').trim();
    if (!typedRef.current || q.length < 3) {
      setResults([]);
      setOpen(false);
      return undefined;
    }
    const requestId = ++requestRef.current;
    const timer = setTimeout(async () => {
      setLoading(true);
      setSearchError('');
      try {
        const json = await placesAutocomplete({
          q,
          country: 'gn',
          session_token: sessionRef.current,
          lat: Number.isFinite(bias?.lat) ? bias.lat : undefined,
          lng: Number.isFinite(bias?.lng) ? bias.lng : undefined,
        });
        if (requestId !== requestRef.current) return;
        const seen = new Set();
        const rows = (Array.isArray(json?.data) ? json.data : [])
          .map(normalizeSuggestion)
          .filter(Boolean)
          .filter((r) => {
            const key = r.place_id || r.address;
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
          })
          .slice(0, 6);
        setResults(rows);
        setOpen(true);
        if (!rows.length) setSearchError('Aucun résultat pour cette recherche.');
      } catch {
        if (requestId !== requestRef.current) return;
        setResults([]);
        setOpen(true);
        setSearchError('Recherche indisponible. Vérifiez votre connexion.');
      } finally {
        if (requestId === requestRef.current) setLoading(false);
      }
    }, 450);
    return () => clearTimeout(timer);
  }, [value, bias?.lat, bias?.lng]);

  async function choose(item) {
    typedRef.current = false;
    setOpen(false);
    setResults([]);
    let { latitude: lat, longitude: lng, address } = item;
    if ((lat == null || lng == null) && item.place_id) {
      try {
        const json = await placesGeocode(item.place_id, sessionRef.current);
        const place = json?.data;
        const pLat = Number(place?.lat);
        const pLng = Number(place?.lng);
        if (isWithinGuinea(pLat, pLng) && place?.country_code === 'gn') {
          lat = pLat;
          lng = pLng;
          address = place.address || address;
        }
      } catch {
        // pas de coordonnées : l'adresse reste, le point se place sur la carte
      }
    }
    sessionRef.current = newSessionToken();
    onSelectPlace?.({ address, lat, lng });
  }

  return (
    <div className="relative">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
        <label className="text-sm font-medium text-navy">{label}</label>
        {actions}
      </div>
      <div
        className={`flex items-center gap-2 rounded-xl border bg-white px-3.5 py-3 ${
          accent === 'danger' ? 'border-l-4 border-l-danger' : 'border-l-4 border-l-emerald'
        } border-border focus-within:border-emerald`}
      >
        <span className="text-muted">📍</span>
        <input
          value={value}
          onChange={(e) => {
            typedRef.current = true;
            onChangeText(e.target.value);
          }}
          onFocus={() => results.length && setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          placeholder={placeholder}
          className="flex-1 min-w-0 outline-none bg-transparent text-navy placeholder:text-muted text-[15px]"
        />
        {loading ? <span className="size-4 rounded-full border-2 border-emerald border-t-transparent animate-spin" /> : null}
      </div>
      {open && (results.length || searchError) ? (
        <div className="absolute z-20 left-0 right-0 mt-1 rounded-xl border border-border bg-white shadow-lg overflow-hidden">
          {results.map((item) => (
            <button
              key={item.place_id || item.address}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(item)}
              className="block w-full text-left px-3.5 py-2.5 hover:bg-light-gray cursor-pointer border-b border-border last:border-b-0"
            >
              <p className="text-sm font-medium text-navy truncate">{item.name}</p>
              <p className="text-xs text-muted truncate">{item.address}</p>
            </button>
          ))}
          {!results.length && searchError ? <p className="px-3.5 py-2.5 text-xs text-muted">{searchError}</p> : null}
        </div>
      ) : null}
    </div>
  );
}
