/** Utilitaires du module Restaurant (sans composant). */
import { normalizeSector } from '../../utils/sector';
import { WEB_BASE_URL, copyToClipboard } from '../../utils/shareLinks';

export function isRestaurantSector(shop) {
  return normalizeSector(shop?.sector) === 'restaurant';
}

export const DISH_STATUS_LABELS = {
  available: 'Disponible',
  unavailable: 'Indisponible',
  out_of_stock: 'Rupture',
};

export const DISH_STATUS_COLORS = {
  available: '#16a34a',
  unavailable: '#EF4444',
  out_of_stock: '#F59E0B',
};

/** Lien public du restaurant sur le site KOUMI (jamais `koumi-buyer://`, 8 nov. 2026). */
export function restaurantPublicLink(shop) {
  return shop?.id ? `${WEB_BASE_URL}/restaurant/${shop.id}` : '';
}

/** Lien public d'un plat sur le site KOUMI. */
export function dishPublicLink(dishId) {
  return dishId ? `${WEB_BASE_URL}/plat/${dishId}` : '';
}

/** Partage natif si disponible, sinon copie. Rend 'shared' | 'copied' | 'failed' | 'cancelled'. */
export async function shareOrCopy(url, title) {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ url, title });
      return 'shared';
    } catch (e) {
      if (e?.name === 'AbortError') return 'cancelled';
    }
  }
  return (await copyToClipboard(url)) ? 'copied' : 'failed';
}

export function errorMessage(e, fallback) {
  return e?.errors?.[0]?.message || e?.message || fallback;
}
