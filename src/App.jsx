import { useEffect } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import { ShopProvider } from './contexts/ShopContext';
import { PrinterProvider } from './modules/printer/PrinterContext';
import { PrinterSettingsPage } from './modules/printer/PrinterSettingsPage';
import { useAuth } from './contexts/AuthContext';
import { usePushNotifications } from './utils/pushNotifications';
import { startPlanningReminders } from './modules/operations/planningReminders';
import { RequireAuth, RequireToken, RedirectIfAuthed } from './routes/RequireAuth';
import { ScrollToTop } from './routes/ScrollToTop';
import { LoginPage } from './pages/auth/LoginPage';
import { RegisterPage } from './pages/auth/RegisterPage';
import { OtpVerifyPage } from './pages/auth/OtpVerifyPage';
import { SetPasswordPage } from './pages/auth/SetPasswordPage';
import { ForgotPasswordPage } from './pages/auth/ForgotPasswordPage';
import { SellerSetupPage } from './pages/auth/SellerSetupPage';
import { PartnerOnboardingPage } from './pages/auth/PartnerOnboardingPage';
import { HomePage } from './pages/HomePage';
import { AccountPage } from './pages/AccountPage';
import { DeleteAccountPage } from './pages/DeleteAccountPage';
import { GeolocationPage } from './pages/GeolocationPage';
import { SecurityPage } from './pages/SecurityPage';
import { SupportPage } from './pages/SupportPage';
import { PrivacyPage } from './pages/PrivacyPage';
import { BoutiquePage } from './pages/boutique/BoutiquePage';
import { BoutiqueOrdersPage } from './pages/boutique/BoutiqueOrdersPage';
import { BoutiqueOrderDetailPage } from './pages/boutique/BoutiqueOrderDetailPage';
import { BoutiqueSalesPage } from './pages/boutique/BoutiqueSalesPage';
import { BoutiqueSettingsPage } from './pages/boutique/BoutiqueSettingsPage';
import { BoutiqueStatsPage } from './pages/boutique/BoutiqueStatsPage';
import { BoutiquePixelPage } from './pages/boutique/BoutiquePixelPage';
import { BoutiqueProductPage } from './pages/boutique/BoutiqueProductPage';
import { ProductCreatePage } from './pages/boutique/ProductCreatePage';
import { ProductEditPage } from './pages/boutique/ProductEditPage';
import { AddProductToShopPage } from './pages/boutique/AddProductToShopPage';
// Modules portés depuis KOUMI PAI mobile : chacun déclare ses routes.
import { routes as caisseRoutes } from './modules/caisse/routes';
import { routes as stockRoutes } from './modules/stock/routes';
import { routes as facturationRoutes } from './modules/facturation/routes';
import { routes as financeRoutes } from './modules/finance/routes';
import { routes as clientsRoutes } from './modules/clients/routes';
import { routes as restaurantRoutes } from './modules/restaurant/routes';
import { routes as biensRoutes } from './modules/biens/routes';
import { routes as operationsRoutes } from './modules/operations/routes';

const MODULE_ROUTES = [
  ...caisseRoutes,
  ...stockRoutes,
  ...facturationRoutes,
  ...financeRoutes,
  ...clientsRoutes,
  ...restaurantRoutes,
  ...biensRoutes,
  ...operationsRoutes,
];


/**
 * Notifications de l'appareil, comme koumi-pay : abonnement push dès qu'un
 * vendeur est connecté, et rappels du planning tant qu'un onglet est ouvert.
 */
function PushNotificationsBridge() {
  const { user } = useAuth();
  usePushNotifications(user);
  const userId = user?.id || null;
  useEffect(() => (userId ? startPlanningReminders() : undefined), [userId]);
  return null;
}

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ShopProvider>
        <PrinterProvider>
        <PushNotificationsBridge />
        <ScrollToTop />
        <Routes>
          <Route
            path="/login"
            element={
              <RedirectIfAuthed>
                <LoginPage />
              </RedirectIfAuthed>
            }
          />
          <Route
            path="/register"
            element={
              <RedirectIfAuthed>
                <RegisterPage />
              </RedirectIfAuthed>
            }
          />
          <Route
            path="/forgot-password"
            element={
              <RedirectIfAuthed>
                <ForgotPasswordPage />
              </RedirectIfAuthed>
            }
          />
          <Route path="/otp" element={<OtpVerifyPage />} />
          <Route path="/set-password" element={<SetPasswordPage />} />
          {/* Pages publiques (URL d'assistance et de confidentialité de l'App Store) — accessibles sans connexion. */}
          <Route path="/assistance" element={<SupportPage />} />
          <Route path="/confidentialite" element={<PrivacyPage />} />

          <Route element={<RequireToken />}>
            <Route path="/seller-setup" element={<SellerSetupPage />} />
            <Route path="/onboarding/partner" element={<PartnerOnboardingPage />} />
          </Route>

          <Route element={<RequireAuth />}>
            <Route path="/" element={<HomePage />} />
            <Route path="/account" element={<AccountPage />} />
            <Route path="/account/delete" element={<DeleteAccountPage />} />
            <Route path="/account/geolocation" element={<GeolocationPage />} />
            <Route path="/account/security" element={<SecurityPage />} />
            <Route path="/account/imprimantes" element={<PrinterSettingsPage />} />
            <Route path="/boutique" element={<BoutiquePage />} />
            <Route path="/boutique/commandes" element={<BoutiqueOrdersPage />} />
            <Route path="/boutique/commandes/:orderId" element={<BoutiqueOrderDetailPage />} />
            <Route path="/boutique/ventes" element={<BoutiqueSalesPage />} />
            <Route path="/boutique/parametres" element={<BoutiqueSettingsPage />} />
            <Route path="/boutique/statistiques" element={<BoutiqueStatsPage />} />
            <Route path="/boutique/pixel" element={<BoutiquePixelPage />} />
            <Route path="/boutique/ajouter" element={<AddProductToShopPage />} />
            <Route path="/boutique/produits/nouveau" element={<ProductCreatePage />} />
            <Route path="/boutique/produits/:productId" element={<BoutiqueProductPage />} />
            <Route path="/boutique/produits/:productId/modifier" element={<ProductEditPage />} />
            {MODULE_ROUTES.map((route) => (
              <Route key={route.path} path={route.path} element={route.element} />
            ))}
          </Route>
        </Routes>
        </PrinterProvider>
        </ShopProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
