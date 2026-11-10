/**
 * Module Stock (portage de KOUMI PAI mobile) — un seul point d'entrée
 * `/stock/*` avec ses sous-routes.
 *
 * Pourquoi un seul cadre : `PinProtectedScreen` reverrouille le module au
 * démontage. Si chaque écran du stock était une route séparée, passer de la
 * liste à une fiche démonterait le cadre et redemanderait le PIN à chaque
 * clic. Ici le cadre (AppShell + PIN) reste monté tant qu'on navigue dans
 * le stock, comme `ProtectedStockScreen` sur le mobile ; il se reverrouille
 * dès qu'on quitte le module. Le toast et le compteur d'inventaire rapide
 * vivent aussi à ce niveau pour survivre aux changements d'écran.
 */
import { useCallback, useMemo, useState } from 'react';
import { Navigate, Route, Routes, useParams } from 'react-router-dom';
import { ModulePage } from '../../components/layout/ModulePage';
import { AppToast, useToast } from '../../components/ui';
import { StockContext } from './stockUtils';
import { StockPage } from './StockPage';
import { StockProductCreatePage } from './StockProductCreatePage';
import { StockProductDetailPage } from './StockProductDetailPage';
import { StockProductEditPage } from './StockProductEditPage';
import { StockHistoryPage } from './StockHistoryPage';
import { InventoryAdjustPage } from './InventoryAdjustPage';
import { InventoryScanPage } from './InventoryScanPage';
import { StockImportPage } from './StockImportPage';
import {
  ProductCategoriesPage,
  ProductCategoryCreatePage,
  ProductCategoryDetailPage,
  ProductCategoryEditPage,
} from './CategoryPages';

const INVENTORY_KEY = 'koumi:stock:inventoryScan';

function readInventory() {
  try {
    const raw = window.sessionStorage.getItem(INVENTORY_KEY);
    return raw ? JSON.parse(raw) : { count: 0, last: null };
  } catch {
    return { count: 0, last: null };
  }
}

/** `key` = identifiant : changer de produit remonte l'écran (état propre). */
function WithProduct({ render }) {
  const { productId } = useParams();
  return <div key={productId}>{render(productId)}</div>;
}

function WithCategory({ render }) {
  const { categoryId } = useParams();
  return <div key={categoryId}>{render(categoryId)}</div>;
}

function StockRoutes({ shop }) {
  return (
    <Routes>
      <Route index element={<StockPage shop={shop} />} />
      <Route path="nouveau" element={<StockProductCreatePage shop={shop} />} />
      <Route path="inventaire" element={<InventoryScanPage shop={shop} />} />
      <Route path="import" element={<StockImportPage shop={shop} />} />
      <Route path="produits/:productId" element={<WithProduct render={(id) => <StockProductDetailPage productId={id} />} />} />
      <Route
        path="produits/:productId/modifier"
        element={<WithProduct render={(id) => <StockProductEditPage productId={id} />} />}
      />
      <Route
        path="produits/:productId/historique"
        element={<WithProduct render={(id) => <StockHistoryPage productId={id} />} />}
      />
      <Route
        path="produits/:productId/ajuster"
        element={<WithProduct render={(id) => <InventoryAdjustPage productId={id} />} />}
      />
      <Route path="categories" element={<ProductCategoriesPage shop={shop} />} />
      <Route path="categories/nouvelle" element={<ProductCategoryCreatePage shop={shop} />} />
      <Route
        path="categories/:categoryId"
        element={<WithCategory render={(id) => <ProductCategoryDetailPage categoryId={id} />} />}
      />
      <Route
        path="categories/:categoryId/modifier"
        element={<WithCategory render={(id) => <ProductCategoryEditPage categoryId={id} />} />}
      />
      <Route path="*" element={<Navigate to="/stock" replace />} />
    </Routes>
  );
}

export function StockModule() {
  const { toast, showToast } = useToast();
  const [inventory, setInventoryState] = useState(readInventory);

  const setInventory = useCallback((updater) => {
    setInventoryState((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      try {
        window.sessionStorage.setItem(INVENTORY_KEY, JSON.stringify(next));
      } catch {
        // compteur non mémorisé, sans conséquence
      }
      return next;
    });
  }, []);

  const ctx = useMemo(() => ({ showToast, inventory, setInventory }), [showToast, inventory, setInventory]);

  return (
    <StockContext.Provider value={ctx}>
      <ModulePage pinModuleKey="stock" title="Gestion du stock" wide>
        {(shop) => <StockRoutes key={shop.id} shop={shop} />}
      </ModulePage>
      <AppToast {...toast} />
    </StockContext.Provider>
  );
}
