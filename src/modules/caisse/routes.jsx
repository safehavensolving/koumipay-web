import { SaleDetailPage } from './pages/SaleDetailPage';
import { VenteRapidePage } from './pages/VenteRapidePage';

export const routes = [
  { path: '/venterapide', element: <VenteRapidePage /> },
  { path: '/ventes/:saleId', element: <SaleDetailPage /> },
];

// Entrées de menu proposées (le coordinateur décide) :
export const menu = [{ label: 'Nouvelle vente', icon: '🛒', to: '/venterapide' }];
