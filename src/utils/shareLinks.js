/**
 * Liens publics KOUMI (site acheteur koumibuyer-web) — jumeau de
 * koumi-pay/src/constants/share.js : mêmes routes, mêmes liens.
 */
const FALLBACK_WEB_BASE_URL = 'https://koumiapp.com';

export const WEB_BASE_URL = String(import.meta.env?.VITE_BUYER_WEB_BASE_URL || FALLBACK_WEB_BASE_URL).replace(
  /\/+$/,
  ''
);

export const shareLinks = {
  shop: (shopId) => `${WEB_BASE_URL}/boutique/${shopId}`,
  product: (productId) => `${WEB_BASE_URL}/produit/${productId}`,
};

/** Copie dans le presse-papiers ; `false` si le navigateur refuse. */
export async function copyToClipboard(text) {
  if (!text) return false;
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
