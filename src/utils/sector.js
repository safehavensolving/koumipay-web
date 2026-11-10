/** Secteur d'une entreprise — même normalisation que koumi-pay/src/features/domains/domainConfig.js. */
const SECTOR_ALIASES = {
  immobilier: 'immobilier',
  real_estate: 'immobilier',
  'real-estate': 'immobilier',
  realestate: 'immobilier',
  bien_et_immobilier: 'immobilier',
  'bien-et-immobilier': 'immobilier',
  bien: 'immobilier',
  biens: 'immobilier',
  restaurant: 'restaurant',
  nourriture: 'restaurant',
  food: 'restaurant',
  boutique: 'boutique',
  shop: 'boutique',
  hotel: 'hotel',
  services: 'services',
  service: 'services',
  transport: 'transport',
};

export function normalizeSector(raw) {
  const key = String(raw || '').trim().toLowerCase().replace(/\s+/g, '_');
  return key ? SECTOR_ALIASES[key] || key : null;
}

/** Libellé de l'onglet opérationnel, comme l'onglet du mobile. */
export function shopTabLabel(raw) {
  switch (normalizeSector(raw)) {
    case 'restaurant':
      return 'Restaurant';
    case 'immobilier':
      return 'Biens';
    case 'hotel':
      return 'Hôtel';
    default:
      return 'Boutique';
  }
}

/** Restaurant, Biens et Hôtel ont leur propre module : jamais de repli sur Boutique. */
export function hasDedicatedModule(raw) {
  return ['restaurant', 'immobilier', 'hotel'].includes(normalizeSector(raw));
}

/** Adresse de l'onglet opérationnel de l'entreprise (Boutique, Restaurant, Biens, Hôtel). */
export function shopTabPath(raw) {
  switch (normalizeSector(raw)) {
    case 'restaurant':
      return '/restaurant';
    case 'immobilier':
      return '/biens';
    case 'hotel':
      return '/hotel';
    default:
      return '/boutique';
  }
}
