/**
 * Entreprise active du vendeur — portage de koumi-pay/src/contexts/ShopContext.js.
 * La sélection est gardée dans localStorage (AsyncStorage côté mobile).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from './AuthContext';
import { listShops } from '../api/partnerDomain';
import { ApiError, extractPagedResults } from '../api/client';

const ACTIVE_SHOP_KEY = 'koumi:activeShopId';
const ShopContext = createContext(null);

function readStored() {
  try {
    return window.localStorage.getItem(ACTIVE_SHOP_KEY);
  } catch {
    return null;
  }
}

function writeStored(id) {
  try {
    if (id) window.localStorage.setItem(ACTIVE_SHOP_KEY, id);
    else window.localStorage.removeItem(ACTIVE_SHOP_KEY);
  } catch {
    // stockage indisponible (navigation privée) : la sélection vaut pour la session
  }
}

export function ShopProvider({ children }) {
  const { user } = useAuth();
  const [shops, setShops] = useState([]);
  const [shopsLoading, setShopsLoading] = useState(false);
  const [shopsLoaded, setShopsLoaded] = useState(false);
  const [shopsError, setShopsError] = useState(null);
  const [activeShopId, setActiveShopIdState] = useState(null);

  const reloadShops = useCallback(async () => {
    if (!user) {
      setShops([]);
      setShopsLoaded(false);
      return;
    }
    setShopsLoading(true);
    setShopsError(null);
    try {
      const { results } = extractPagedResults(await listShops({ page_size: 100 }));
      setShops(results);
    } catch (e) {
      setShops([]);
      setShopsError(e instanceof ApiError ? e.message : 'Boutiques indisponibles.');
    } finally {
      setShopsLoading(false);
      setShopsLoaded(true);
    }
  }, [user]);

  useEffect(() => {
    reloadShops();
  }, [reloadShops]);

  useEffect(() => {
    if (!shops.length) {
      setActiveShopIdState(null);
      return;
    }
    const stored = readStored();
    setActiveShopIdState(stored && shops.some((s) => s.id === stored) ? stored : shops[0].id);
  }, [shops]);

  const setActiveShopId = useCallback((id) => {
    setActiveShopIdState(id);
    writeStored(id);
  }, []);

  const activeShop = useMemo(() => shops.find((s) => s.id === activeShopId) || null, [shops, activeShopId]);

  const value = useMemo(
    () => ({ shops, shopsLoading, shopsLoaded, shopsError, reloadShops, activeShopId, activeShop, setActiveShopId }),
    [shops, shopsLoading, shopsLoaded, shopsError, reloadShops, activeShopId, activeShop, setActiveShopId]
  );

  return <ShopContext.Provider value={value}>{children}</ShopContext.Provider>;
}

export function useShop() {
  const ctx = useContext(ShopContext);
  if (!ctx) throw new Error('useShop doit être utilisé sous <ShopProvider>.');
  return ctx;
}
