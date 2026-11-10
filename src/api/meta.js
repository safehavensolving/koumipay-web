import { apiRequest, apiRequestWithAuth } from './client';

/** @returns {Promise<{ data: { choices: { value: string, label: string }[] } }>} */
export function getPartnerActivitySectors() {
  return apiRequest('/meta/partner-activity-sectors/', { method: 'GET' });
}

/**
 * Référentiel des 20 catégories boutique KOUMI. Authentifié, le serveur
 * retire les catégories réservées à d'autres entreprises (Master 5 §1.9).
 */
export function getBoutiqueCategories() {
  return apiRequestWithAuth('/meta/boutique-categories/', { method: 'GET' });
}

/** Configuration publique : barème de livraison, taux des frais KOUMI… */
export function getAppConfig() {
  return apiRequest('/meta/app-config/', { method: 'GET' });
}
