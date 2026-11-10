/**
 * Module Opérations — Wallet, Livraisons, Notifications, Planning.
 * Branché par le coordinateur dans App.jsx.
 */
import { Navigate } from 'react-router-dom';
import { WalletPage } from './pages/WalletPage';
import { WalletTransactionsPage } from './pages/WalletTransactionsPage';
import { WithdrawalRequestPage } from './pages/WithdrawalRequestPage';
import { DeliveryRequestListPage } from './pages/DeliveryRequestListPage';
import { DeliveryRequestPage } from './pages/DeliveryRequestPage';
import { DeliveryRequestDetailPage } from './pages/DeliveryRequestDetailPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { PlanningPage } from './pages/PlanningPage';

export const routes = [
  { path: '/wallet', element: <WalletPage /> },
  { path: '/wallet/transactions', element: <WalletTransactionsPage /> },
  { path: '/wallet/retrait', element: <WithdrawalRequestPage /> },
  { path: '/livraisons', element: <DeliveryRequestListPage /> },
  // Avant `:requestId` : « nouvelle » n'est pas un identifiant (react-router
  // classe déjà les segments statiques en premier, l'ordre n'est qu'une aide).
  { path: '/livraisons/nouvelle', element: <DeliveryRequestPage /> },
  { path: '/livraisons/:requestId', element: <DeliveryRequestDetailPage /> },
  // OrdersScreen (mobile) liste `GET /orders/`, exactement ce que montre déjà
  // /boutique/commandes, en moins complet : renvoi plutôt qu'un doublon.
  { path: '/commandes', element: <Navigate to="/boutique/commandes" replace /> },
  { path: '/notifications', element: <NotificationsPage /> },
  { path: '/planning', element: <PlanningPage /> },
];

// Entrées de menu proposées (le coordinateur décide) :
export const menu = [
  { label: 'Wallet', icon: '👛', to: '/wallet' },
  { label: 'Livraison', icon: '🛵', to: '/livraisons' },
  { label: 'Notifications', icon: '🔔', to: '/notifications' },
  { label: 'Planning', icon: '📅', to: '/planning' },
];
