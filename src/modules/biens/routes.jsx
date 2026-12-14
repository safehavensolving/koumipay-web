import { RealEstateDashboardPage } from './pages/RealEstateDashboardPage';
import { HotelDashboardPage } from './pages/HotelDashboardPage';
import { RealEstateProfilePage } from './pages/RealEstateProfilePage';
import { PropertyListPage } from './pages/PropertyListPage';
import { PropertyCreatePage } from './pages/PropertyCreatePage';
import { PropertyEditPage } from './pages/PropertyEditPage';
import { PropertyDetailPage } from './pages/PropertyDetailPage';
import { PropertyCalendarPage } from './pages/PropertyCalendarPage';
import { PropertyRequestsPage } from './pages/PropertyRequestsPage';
import { PropertyRequestDetailPage } from './pages/PropertyRequestDetailPage';
import { BookingArrivalScanPage } from './pages/BookingArrivalScanPage';

export const routes = [
  // Onglet Biens (secteur immobilier)
  { path: '/biens', element: <RealEstateDashboardPage /> },
  { path: '/biens/profil', element: <RealEstateProfilePage variant="biens" /> },
  { path: '/biens/annonces', element: <PropertyListPage variant="biens" /> },
  { path: '/biens/annonces/nouvelle', element: <PropertyCreatePage variant="biens" /> },
  { path: '/biens/annonces/:propertyId', element: <PropertyDetailPage variant="biens" /> },
  { path: '/biens/annonces/:propertyId/modifier', element: <PropertyEditPage variant="biens" /> },
  { path: '/biens/annonces/:propertyId/calendrier', element: <PropertyCalendarPage variant="biens" /> },
  { path: '/biens/demandes', element: <PropertyRequestsPage variant="biens" /> },
  { path: '/biens/demandes/:requestId', element: <PropertyRequestDetailPage variant="biens" /> },

  // Onglet Hôtel (secteur hotel) — mêmes écrans en variante hôtel
  { path: '/hotel', element: <HotelDashboardPage /> },
  { path: '/hotel/profil', element: <RealEstateProfilePage variant="hotel" /> },
  { path: '/hotel/chambres', element: <PropertyListPage variant="hotel" /> },
  { path: '/hotel/chambres/nouvelle', element: <PropertyCreatePage variant="hotel" /> },
  { path: '/hotel/chambres/:propertyId', element: <PropertyDetailPage variant="hotel" /> },
  { path: '/hotel/chambres/:propertyId/modifier', element: <PropertyEditPage variant="hotel" /> },
  { path: '/hotel/chambres/:propertyId/calendrier', element: <PropertyCalendarPage variant="hotel" /> },
  { path: '/hotel/reservations', element: <PropertyRequestsPage variant="hotel" /> },
  { path: '/hotel/reservations/:requestId', element: <PropertyRequestDetailPage variant="hotel" /> },
  // Confirmer l'arrivée d'un client par son code (koumi-pay BookingArrivalScanScreen).
  { path: '/hotel/arrivee', element: <BookingArrivalScanPage /> },
];

// Entrées de menu proposées (le coordinateur décide selon le secteur) :
export const menu = [
  { label: 'Biens', icon: '🏘️', to: '/biens', sector: 'immobilier' },
  { label: 'Hôtel', icon: '🛏️', to: '/hotel', sector: 'hotel' },
];
