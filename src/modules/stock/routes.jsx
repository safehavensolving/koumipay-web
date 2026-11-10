/**
 * Routes du module Stock. Une seule entrée `/stock/*` : les sous-routes sont
 * déclarées dans `StockModule` (le cadre PIN reste monté pendant la
 * navigation interne — voir l'en-tête de StockModule.jsx).
 *
 * Chemins servis :
 *   /stock                                  → StockScreen
 *   /stock/nouveau[?code=…]                 → StockProductCreateScreen
 *   /stock/produits/:productId              → StockProductDetailScreen
 *   /stock/produits/:productId/modifier     → StockProductEditScreen
 *   /stock/produits/:productId/historique   → StockHistoryScreen
 *   /stock/produits/:productId/ajuster[?retour=inventaire] → PartnerInventoryAdjustScreen
 *   /stock/inventaire                       → InventoryScanScreen (douchette)
 *   /stock/categories                       → ProductCategoriesScreen
 *   /stock/categories/nouvelle[?type=service] → ProductCategoryCreateScreen
 *   /stock/categories/:categoryId           → ProductCategoryDetailScreen
 *   /stock/categories/:categoryId/modifier  → ProductCategoryEditScreen
 *   /stock/import                           → StockImportSheet
 */
import { StockModule } from './StockModule';

export const routes = [{ path: '/stock/*', element: <StockModule /> }];

// Entrées de menu proposées (le coordinateur décide) :
export const menu = [
  { label: 'Stock', icon: '📦', to: '/stock' },
  { label: 'Inventaire rapide', icon: '🔫', to: '/stock/inventaire' },
  { label: 'Catégories', icon: '🏷️', to: '/stock/categories' },
];
