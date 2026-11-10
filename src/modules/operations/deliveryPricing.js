/**
 * Prix d'une demande de livraison, côté application (18 octobre 2026).
 *
 * L'estimation s'affiche **avant** l'envoi : elle doit donner exactement ce
 * que le serveur facturera. Depuis que chaque véhicule peut avoir sa propre
 * grille au kilomètre (`DeliveryRequestPricingTier`, réglée dans le
 * back-office), calculer « prix de base + km × tarif » du côté de
 * l'application annoncerait un montant que la commande démentirait.
 *
 * Même ordre de lecture que `apps/deliveries/services.py` :
 *   1. la tranche du véhicule qui contient la distance ;
 *   2. sinon la formule, et le multiplicateur tricycle avec elle.
 *
 * **Fichier identique dans `koumi-buyer` et `koumi-pay`** — règle « Demande
 * de livraison = copie de KOUMI PAI » : toute correction se fait des deux
 * côtés à la fois.
 */

/** Prix de la tranche qui couvre cette distance, ou `null`. */
export function tierPriceFor(tiers, distanceKm) {
  if (!Array.isArray(tiers) || !tiers.length || distanceKm == null) return null;
  const rows = tiers
    .map((t) => ({
      min: Number(t.min_distance_km),
      max: Number(t.max_distance_km),
      price: Number(t.price),
    }))
    .filter((t) => Number.isFinite(t.min) && Number.isFinite(t.max))
    .sort((a, b) => a.min - b.min);
  const hit = rows.find((t) => distanceKm >= t.min && distanceKm < t.max);
  if (hit) return hit.price;
  // Borne haute incluse sur la dernière tranche seulement : sinon une course
  // pile à 5,00 km tomberait entre « 0–5 » et « 5–10 ».
  const last = rows[rows.length - 1];
  return last && distanceKm === last.max ? last.price : null;
}

/**
 * Prix aller simple. `pricing` est la charge de `…/pricing/` ; sans elle, on
 * se rabat sur les valeurs de secours passées par l'écran.
 */
export function oneWayPriceFor({
  distanceKm,
  vehicleType,
  pricing,
  fallbackBaseFee,
  fallbackPerKmRate,
  fallbackTricycleMultiplier,
}) {
  if (distanceKm == null) return null;
  const tiers = pricing?.pricing_tiers?.[vehicleType];
  const fromGrid = tierPriceFor(tiers, distanceKm);
  if (fromGrid != null) return Math.round(fromGrid);

  const baseFee = pricing ? Number(pricing.base_fee) : fallbackBaseFee;
  const perKmRate = pricing ? Number(pricing.per_km_rate) : fallbackPerKmRate;
  const tricycleMultiplier = pricing
    ? Number(pricing.tricycle_multiplier)
    : fallbackTricycleMultiplier;
  const multiplier = vehicleType === 'tricycle' ? tricycleMultiplier : 1;
  return Math.round((baseFee + distanceKm * perKmRate) * multiplier);
}

/** Ce véhicule est-il facturé par une grille ? (pour le libellé affiché) */
export function hasGridFor(pricing, vehicleType) {
  return Boolean(pricing?.pricing_tiers?.[vehicleType]?.length);
}
