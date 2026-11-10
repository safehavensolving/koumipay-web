/**
 * Cache local du catalogue de la caisse (utils/catalogCache.js mobile, en
 * localStorage) : le sélecteur s'ouvre aussitôt avec la dernière liste
 * connue, puis le serveur — seule référence — la remplace.
 */
const KEY_PREFIX = 'koumi:catalog:v1:';
const MAX_ITEMS = 2000;

function keyFor(shopId) {
  return `${KEY_PREFIX}${shopId || 'all'}`;
}

function slim(product) {
  return {
    id: product.id,
    shop_id: product.shop_id,
    name: product.name,
    price: product.price,
    promotional_price: product.promotional_price,
    cost_price: product.cost_price,
    is_stockable: product.is_stockable,
    is_active: product.is_active,
    is_available: product.is_available,
    current_stock: product.current_stock,
    low_stock_threshold: product.low_stock_threshold,
    barcode: product.barcode,
    category_id: product.category_id,
    category_name: product.category_name,
    category: product.category,
    image_url: product.image_url,
    occupancy: product.occupancy,
    variant_options: product.variant_options,
  };
}

export function loadCatalogCache(shopId) {
  try {
    const raw = localStorage.getItem(keyFor(shopId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed?.items) ? parsed.items : null;
  } catch {
    return null;
  }
}

export function saveCatalogCache(shopId, products) {
  if (!Array.isArray(products) || products.length > MAX_ITEMS) return;
  try {
    localStorage.setItem(keyFor(shopId), JSON.stringify({ savedAt: Date.now(), items: products.map(slim) }));
  } catch {
    // Cache facultatif : l'écran fonctionne sans.
  }
}
