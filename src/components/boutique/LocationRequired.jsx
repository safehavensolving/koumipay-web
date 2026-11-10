/**
 * Pas de publication sans position (15 oct. 2026) — miroir de
 * koumi-pay/src/components/seller/LocationRequiredCard.js. Le serveur refuse
 * (400 `shop_location_required`) ; on le dit avant de faire remplir le formulaire.
 */
import { Link } from 'react-router-dom';

export function shopHasLocation(shop) {
  const prefs = shop?.receipt_preferences;
  if (!prefs || typeof prefs !== 'object') return false;
  const lat = Number(prefs.latitude);
  const lng = Number(prefs.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  // (0, 0) = GPS qui n'a pas accroché.
  return !(lat === 0 && lng === 0);
}

export function LocationRequiredCard({ what = 'ce produit' }) {
  return (
    <div className="bg-white border border-warning-border rounded-2xl p-6 text-center max-w-xl mx-auto">
      <p className="text-3xl">📍</p>
      <p className="text-base font-semibold text-navy mt-2">Renseignez d’abord la position de votre boutique</p>
      <p className="text-sm text-muted mt-2">
        Sans elle, KOUMI ne peut ni vous placer sur la carte, ni calculer la livraison : personne ne pourrait commander{' '}
        {what}.
      </p>
      <Link
        to="/account/geolocation"
        className="inline-block mt-4 px-5 py-3 rounded-xl bg-emerald text-white text-sm font-semibold hover:bg-emerald/90"
      >
        Renseigner ma position
      </Link>
    </div>
  );
}
