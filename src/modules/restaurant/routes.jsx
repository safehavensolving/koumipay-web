import { RestaurantDashboardPage } from './RestaurantDashboardPage';
import { DishCreatePage } from './DishCreatePage';
import { DishDetailPage } from './DishDetailPage';
import { MenuCategoriesPage } from './MenuCategoriesPage';
import { MenuCategoryCreatePage } from './MenuCategoryCreatePage';
import { MenuCategoryDetailPage } from './MenuCategoryDetailPage';
import { RestaurantOrdersPage } from './RestaurantOrdersPage';
import { RestaurantOrderDetailPage } from './RestaurantOrderDetailPage';
import { RestaurantSalesPage } from './RestaurantSalesPage';
import { RestaurantSettingsPage } from './RestaurantSettingsPage';
import { RestaurantStatsPage } from './RestaurantStatsPage';

export { isRestaurantSector } from './utils';

export const routes = [
  { path: '/restaurant', element: <RestaurantDashboardPage /> },
  { path: '/restaurant/plats/nouveau', element: <DishCreatePage /> },
  { path: '/restaurant/plats/:dishId', element: <DishDetailPage /> },
  { path: '/restaurant/menus', element: <MenuCategoriesPage /> },
  { path: '/restaurant/menus/nouveau', element: <MenuCategoryCreatePage /> },
  // `?kind=default` pour une catégorie par défaut KOUMI (id = type de plat).
  { path: '/restaurant/menus/:categoryId', element: <MenuCategoryDetailPage /> },
  { path: '/restaurant/commandes', element: <RestaurantOrdersPage /> },
  { path: '/restaurant/commandes/:orderId', element: <RestaurantOrderDetailPage /> },
  { path: '/restaurant/ventes', element: <RestaurantSalesPage /> },
  { path: '/restaurant/parametres', element: <RestaurantSettingsPage /> },
  { path: '/restaurant/statistiques', element: <RestaurantStatsPage /> },
];

// Entrée de menu proposée — à n'afficher que pour une entreprise restaurant (`isRestaurantSector(shop)`).
export const menu = [{ label: 'Restaurant', icon: '🍽️', to: '/restaurant' }];
