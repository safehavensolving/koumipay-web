/**
 * « Sélection des produits » — StockPickerModal de VenteRapideScreen (mobile).
 *
 * - Onglets Produits du stock / Hors stock, catégories, recherche, quantités.
 * - Liste **fenêtrée** (seules les lignes visibles sont montées, lignes
 *   mémoïsées, callbacks stables) : jamais 1 000 lignes rendues à chaque frappe.
 * - Douchette HID : le champ est focalisé à l'ouverture et le reste ; Entrée =
 *   +1 sur le produit dont le code-barres correspond **exactement** (écritures
 *   équivalentes EAN-13 / UPC-A, `barcode.js`), bandeau vert / rouge au-dessus
 *   de « Poursuivre ». Le filtrage ne suit pas chaque caractère : il part à
 *   Entrée, ou après une courte pause de frappe humaine (une douchette tape
 *   tout son code puis Entrée bien avant).
 * - Caméra (bouton ▥ à côté de la recherche, comme le mobile) : scanner
 *   « Scanner un produit » en série — chaque lecture passe par le même
 *   `resolveScannedCode` que la douchette (+1, bip, bandeau), le scanner
 *   reste ouvert ; le pied montre le retour du dernier scan, les articles
 *   choisis et « Voir la liste ». `autoOpenScanner` l'ouvre directement à
 *   l'ouverture du sélecteur (« Scanner produit » de l'accueil).
 */
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { formatGnf } from '../../../utils/money';
import { buildBarcodeIndex, findByScannedCode } from '../barcode';
import { findInventoryProductByBarcode } from '../api';
import { playScanError, playScanOk, primeScanSounds } from '../scanSound';
import { FullPanel, PanelHeader } from './fields';
import { CodeScannerModal } from '../../../components/scanner/CodeScannerModal';
import { SERVICE_COLOR } from '../helpers';

const ROW_H = 64;
const OVERSCAN = 8;
const TYPING_PAUSE_MS = 300;

const PickerRow = memo(function PickerRow({ item, qty, service, top, onToggle, onDec, onInc }) {
  const isSelected = qty > 0;
  const effectivePrice = parseFloat(item.price ?? 0);
  const stockNum = Number(item.current_stock ?? 0);
  const accent = service ? SERVICE_COLOR : '#16A34A';
  const selectedBg = service ? 'bg-[#F5F3FF] border-[#C4B5FD]' : 'bg-success-bg border-emerald';
  return (
    <div className="absolute left-0 right-0 px-3" style={{ top, height: ROW_H }}>
      <div
        role="button"
        tabIndex={-1}
        onClick={() => onToggle(item)}
        className={`h-[58px] flex items-center gap-2 rounded-xl border px-2.5 cursor-pointer select-none ${
          isSelected ? selectedBg : 'bg-white border-border hover:bg-light-gray'
        }`}
      >
        <span
          className="size-5 rounded-md border-2 flex items-center justify-center text-[11px] text-white flex-shrink-0"
          style={{ borderColor: isSelected ? accent : '#CBD5E1', backgroundColor: isSelected ? accent : 'transparent' }}
        >
          {isSelected ? '✓' : ''}
        </span>
        <div className="flex-1 min-w-0">
          <p
            className={`text-[13px] font-semibold truncate ${isSelected ? '' : 'text-navy'}`}
            style={isSelected ? { color: accent } : undefined}
          >
            {item.name}
          </p>
          {service ? (
            <p className="text-[11px] font-medium truncate" style={{ color: SERVICE_COLOR }}>
              💼 Service / Hors stock
            </p>
          ) : (
            <p className={`text-[11px] truncate ${stockNum <= 0 ? 'text-danger' : 'text-muted'}`}>{stockNum} en stock</p>
          )}
        </div>
        <div className="flex items-center gap-1 flex-shrink-0" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            tabIndex={-1}
            onClick={() => onDec(item.id)}
            className="size-6 rounded-md text-xs font-bold flex items-center justify-center cursor-pointer"
            style={{ backgroundColor: isSelected ? accent : '#E2E8F0', color: isSelected ? '#fff' : '#64748B' }}
            aria-label="Moins"
          >
            −
          </button>
          <span className="w-6 text-center text-[13px] font-semibold" style={{ color: isSelected ? accent : '#0F172A' }}>
            {qty}
          </span>
          <button
            type="button"
            tabIndex={-1}
            onClick={() => onInc(item.id)}
            className="size-6 rounded-md text-xs font-bold text-white flex items-center justify-center cursor-pointer"
            style={{ backgroundColor: service ? SERVICE_COLOR : '#0F172A' }}
            aria-label="Plus"
          >
            +
          </button>
        </div>
        <div className="w-[76px] sm:w-[110px] text-right flex-shrink-0">
          <p className="text-[12px] text-navy truncate">{effectivePrice > 0 ? formatGnf(effectivePrice) : '—'}</p>
          {qty > 0 ? (
            <p className="text-[12px] font-bold truncate" style={{ color: accent }}>
              {formatGnf(qty * effectivePrice)}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
});

function CategoryChips({ categories, value, onChange, service }) {
  if (!categories.length) return null;
  const on = service ? 'text-white border-transparent' : 'bg-navy text-white border-navy';
  return (
    <div className="flex gap-2 overflow-x-auto pb-1 px-3 -mx-0">
      {['all', ...categories].map((cat) => {
        const active = value === cat;
        return (
          <button
            key={cat}
            type="button"
            tabIndex={-1}
            onClick={() => onChange(cat)}
            className={`whitespace-nowrap flex-shrink-0 px-3 py-1.5 rounded-full text-[12px] font-medium border cursor-pointer ${
              active ? on : 'bg-white border-border text-navy hover:bg-light-gray'
            }`}
            style={active && service ? { backgroundColor: SERVICE_COLOR } : undefined}
          >
            {cat === 'all' ? 'Tous' : cat}
          </button>
        );
      })}
    </div>
  );
}

/** Liste fenêtrée à hauteur de ligne fixe. */
function WindowedList({ items, renderRow, resetKey, empty, footer }) {
  const ref = useRef(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [height, setHeight] = useState(600);

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    setHeight(el.clientHeight || 600);
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => setHeight(el.clientHeight || 600));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (ref.current) ref.current.scrollTop = 0;
    setScrollTop(0);
  }, [resetKey]);

  const start = Math.max(0, Math.floor(scrollTop / ROW_H) - OVERSCAN);
  const end = Math.min(items.length, Math.ceil((scrollTop + height) / ROW_H) + OVERSCAN);
  const rows = [];
  for (let i = start; i < end; i += 1) rows.push(renderRow(items[i], i * ROW_H));

  return (
    <div ref={ref} className="flex-1 overflow-y-auto" onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}>
      {items.length === 0 ? (
        empty
      ) : (
        <div className="relative" style={{ height: items.length * ROW_H }}>
          {rows}
        </div>
      )}
      {footer}
    </div>
  );
}

export function StockPickerModal({
  visible,
  initialTab = 'stock',
  autoOpenScanner = false,
  products,
  loadingProducts,
  catalogProgress = null,
  initialSelections,
  shopId,
  onProductDiscovered,
  onClose,
  onConfirm,
  onAddManualService,
}) {
  const searchRef = useRef(null);
  const [selections, setSelections] = useState({});
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [stockCatFilter, setStockCatFilter] = useState('all');
  const [svcCatFilter, setSvcCatFilter] = useState('all');
  const [activeTab, setActiveTab] = useState('stock');
  const [scanFeedback, setScanFeedback] = useState(null); // { tone: 'ok'|'warn'|'info', text }
  const [fieldFocused, setFieldFocused] = useState(false);
  const [scannerVisible, setScannerVisible] = useState(false);
  const [scannedCount, setScannedCount] = useState(0);
  const [resolving, setResolving] = useState(false);
  const scannerVisibleRef = useRef(false);
  scannerVisibleRef.current = scannerVisible;
  const scanFeedbackTimer = useRef(null);
  const typingTimer = useRef(null);

  useEffect(() => {
    if (!visible) return undefined;
    setSelections(initialSelections || {});
    setSearch('');
    setAppliedSearch('');
    setStockCatFilter('all');
    setSvcCatFilter('all');
    setActiveTab(initialTab === 'service' ? 'service' : 'stock');
    setScanFeedback(null);
    setScannerVisible(autoOpenScanner);
    setScannedCount(0);
    setResolving(false);
    primeScanSounds();
    const id = setTimeout(() => searchRef.current?.focus(), 50);
    return () => clearTimeout(id);
  }, [visible, initialTab]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(
    () => () => {
      clearTimeout(scanFeedbackTimer.current);
      clearTimeout(typingTimer.current);
    },
    []
  );

  // Douchette : si le focus a quitté le champ (clic sur un « + »), la frappe
  // suivante y revient d'elle-même — aucun clic nécessaire entre deux articles.
  useEffect(() => {
    if (!visible) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        // Caméra ouverte : Échap ne ferme que le scanner (il l'écoute lui-même).
        if (scannerVisibleRef.current) return;
        onClose?.();
        return;
      }
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key.length === 1) searchRef.current?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [visible, onClose]);

  const stockProducts = useMemo(() => products.filter((p) => p.is_stockable), [products]);
  const serviceProducts = useMemo(() => products.filter((p) => !p.is_stockable), [products]);
  const productById = useMemo(() => {
    const map = new Map();
    products.forEach((p) => map.set(String(p.id), p));
    return map;
  }, [products]);
  const barcodeIndex = useMemo(() => buildBarcodeIndex(products), [products]);

  const stockCategories = useMemo(() => {
    const cats = new Set();
    stockProducts.forEach((p) => {
      if (p.category_name) cats.add(p.category_name);
    });
    return Array.from(cats).sort();
  }, [stockProducts]);

  const svcCategories = useMemo(() => {
    const cats = new Set();
    serviceProducts.forEach((p) => {
      if (p.category_name) cats.add(p.category_name);
    });
    return Array.from(cats).sort();
  }, [serviceProducts]);

  const filteredStockProducts = useMemo(() => {
    let list = stockProducts;
    if (stockCatFilter !== 'all') list = list.filter((p) => p.category_name === stockCatFilter);
    const q = appliedSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (p) => String(p.name || '').toLowerCase().includes(q) || String(p.barcode || '').toLowerCase().includes(q)
    );
  }, [stockProducts, stockCatFilter, appliedSearch]);

  const filteredServiceProducts = useMemo(() => {
    let list = serviceProducts;
    if (svcCatFilter !== 'all') list = list.filter((p) => p.category_name === svcCatFilter);
    const q = appliedSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (p) => String(p.name || '').toLowerCase().includes(q) || String(p.barcode || '').toLowerCase().includes(q)
    );
  }, [serviceProducts, svcCatFilter, appliedSearch]);

  const selectedCount = useMemo(() => Object.values(selections).filter((q) => q > 0).length, [selections]);
  const { stockSelectedCount, serviceSelectedCount } = useMemo(() => {
    let stock = 0;
    let service = 0;
    Object.entries(selections).forEach(([id, qty]) => {
      if (!(qty > 0)) return;
      const p = productById.get(String(id));
      if (!p) return;
      if (p.is_stockable) stock += 1;
      else service += 1;
    });
    return { stockSelectedCount: stock, serviceSelectedCount: service };
  }, [selections, productById]);

  const toggleProduct = useCallback((product) => {
    setSelections((prev) => {
      const current = prev[product.id] || 0;
      if (current > 0) {
        const next = { ...prev };
        delete next[product.id];
        return next;
      }
      return { ...prev, [product.id]: 1 };
    });
  }, []);

  const setQty = useCallback((productId, delta) => {
    setSelections((prev) => {
      const clamped = Math.max(0, (prev[productId] || 0) + delta);
      if (clamped === 0) {
        const copy = { ...prev };
        delete copy[productId];
        return copy;
      }
      return { ...prev, [productId]: clamped };
    });
  }, []);
  const decQty = useCallback((productId) => setQty(productId, -1), [setQty]);
  const incQty = useCallback((productId) => setQty(productId, 1), [setQty]);

  const renderRow = useCallback(
    (item, top) => (
      <PickerRow
        key={item.id}
        item={item}
        top={top}
        qty={selections[item.id] || 0}
        service={!item.is_stockable}
        onToggle={toggleProduct}
        onDec={decQty}
        onInc={incQty}
      />
    ),
    [selections, toggleProduct, decQty, incQty]
  );

  function showScanFeedback(tone, text, { holdMs = 1600 } = {}) {
    clearTimeout(scanFeedbackTimer.current);
    setScanFeedback({ tone, text });
    scanFeedbackTimer.current = setTimeout(() => setScanFeedback(null), holdMs);
  }

  function addScannedProduct(product) {
    const nextQty = (selections[product.id] || 0) + 1;
    setSelections((prev) => ({ ...prev, [product.id]: (prev[product.id] || 0) + 1 }));
    setScannedCount((c) => c + 1);
    showScanFeedback('ok', `${product.name} ajouté — quantité ${nextQty}`);
    playScanOk();
  }

  function rejectScan(text) {
    showScanFeedback('warn', text);
    playScanError();
  }

  async function resolveScannedCode(code) {
    const local = findByScannedCode(code, barcodeIndex);
    if (local) {
      if (!local.is_stockable) {
        rejectScan(`« ${local.name} » est un service : ajoutez-le depuis l'onglet Hors stock`);
        return true;
      }
      addScannedProduct(local);
      return true;
    }
    showScanFeedback('info', 'Recherche du produit…', { holdMs: 5000 });
    try {
      const product = await findInventoryProductByBarcode(code, shopId);
      if (!product) {
        rejectScan(`Produit introuvable (${code})`);
        return false;
      }
      if (!product.is_stockable) {
        rejectScan(`« ${product.name} » est un service : ajoutez-le depuis l'onglet Hors stock`);
        return true;
      }
      onProductDiscovered?.(product);
      addScannedProduct(product);
      return true;
    } catch {
      rejectScan('Produit introuvable (vérifiez la connexion)');
      return false;
    }
  }

  async function handleScanSubmit() {
    clearTimeout(typingTimer.current);
    const code = search.trim();
    if (!code) return;
    const known = findByScannedCode(code, barcodeIndex);
    const looksLikeBarcode = /^[0-9]{6,}$/.test(code);
    if (!known && !looksLikeBarcode) {
      setAppliedSearch(code);
      return;
    }
    setSearch('');
    setAppliedSearch('');
    searchRef.current?.focus();
    await resolveScannedCode(code);
  }

  /** Caméra : lecture en série, même chemin que la douchette. */
  async function handleCameraScanned(raw) {
    const code = String(raw || '').trim();
    if (!code || resolving) return;
    setResolving(true);
    try {
      await resolveScannedCode(code);
    } finally {
      setResolving(false);
    }
  }

  function openScanner() {
    primeScanSounds();
    setScannerVisible(true);
  }

  /** Retour à la liste : la douchette doit retrouver le champ sans clic. */
  function closeScanner() {
    setScannerVisible(false);
    setTimeout(() => searchRef.current?.focus(), 50);
  }

  function onSearchChange(text) {
    setSearch(text);
    clearTimeout(typingTimer.current);
    if (!text.trim()) {
      setAppliedSearch('');
      return;
    }
    typingTimer.current = setTimeout(() => setAppliedSearch(text), TYPING_PAUSE_MS);
  }

  function handleConfirm() {
    const result = {};
    Object.entries(selections).forEach(([id, qty]) => {
      if (qty > 0) {
        const product = productById.get(String(id));
        if (product) result[id] = { qty, product };
      }
    });
    onConfirm(result);
  }

  if (!visible) return null;

  const listItems = loadingProducts ? [] : activeTab === 'stock' ? filteredStockProducts : filteredServiceProducts;
  const resetKey = `${activeTab}|${stockCatFilter}|${svcCatFilter}|${appliedSearch}`;
  const feedbackClass =
    scanFeedback?.tone === 'ok'
      ? 'bg-success-text text-white'
      : scanFeedback?.tone === 'warn'
        ? 'bg-danger text-white'
        : 'bg-white border border-border text-muted';

  return (
    <FullPanel visible={visible} onClose={onClose}>
      <PanelHeader
        title="Sélection des produits"
        subtitle="Choisissez les articles à vendre"
        onBack={onClose}
        right={
          selectedCount > 0 ? (
            <span className="min-w-7 h-7 px-2 rounded-full bg-emerald text-white text-sm font-bold flex items-center justify-center">
              {selectedCount}
            </span>
          ) : null
        }
      />

      <div className="flex-shrink-0 pt-3 space-y-2.5 bg-light-gray">
        <div className="flex gap-2 px-3">
          <button
            type="button"
            tabIndex={-1}
            onClick={() => setActiveTab('stock')}
            className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl text-[13px] font-semibold border cursor-pointer ${
              activeTab === 'stock' ? 'bg-navy text-white border-navy' : 'bg-white text-muted border-border'
            }`}
          >
            📦 Produits du stock
            {stockSelectedCount > 0 ? (
              <span className="min-w-5 h-5 px-1 rounded-full bg-emerald text-white text-[11px] flex items-center justify-center">
                {stockSelectedCount}
              </span>
            ) : null}
          </button>
          {serviceProducts.length > 0 ? (
            <button
              type="button"
              tabIndex={-1}
              onClick={() => setActiveTab('service')}
              className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl text-[13px] font-semibold border cursor-pointer"
              style={
                activeTab === 'service'
                  ? { backgroundColor: SERVICE_COLOR, borderColor: SERVICE_COLOR, color: '#fff' }
                  : { backgroundColor: '#fff', borderColor: '#DDD6FE', color: SERVICE_COLOR }
              }
            >
              💼 Hors stock
              {serviceSelectedCount > 0 ? (
                <span
                  className="min-w-5 h-5 px-1 rounded-full text-white text-[11px] flex items-center justify-center"
                  style={{ backgroundColor: activeTab === 'service' ? 'rgba(255,255,255,.25)' : SERVICE_COLOR }}
                >
                  {serviceSelectedCount}
                </span>
              ) : null}
            </button>
          ) : null}
        </div>

        <div className="px-3">
          <div className="flex items-stretch gap-2">
            <div
              className={`flex-1 min-w-0 flex items-center gap-2 rounded-xl border-2 bg-white px-3 py-2 ${
                fieldFocused ? 'border-emerald' : 'border-border'
              }`}
            >
              <span className="text-muted">🔍</span>
              <input
                ref={searchRef}
                type="text"
                value={search}
                onChange={(e) => onSearchChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleScanSubmit();
                  }
                }}
                onFocus={() => setFieldFocused(true)}
                onBlur={() => setFieldFocused(false)}
                placeholder="Recherche par nom ou code-barres…"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                className="flex-1 min-w-0 outline-none bg-transparent text-navy placeholder:text-muted text-[15px]"
              />
              {search.length > 0 ? (
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() => {
                    setSearch('');
                    setAppliedSearch('');
                    searchRef.current?.focus();
                  }}
                  className="text-muted hover:text-navy cursor-pointer"
                  aria-label="Effacer"
                >
                  ✕
                </button>
              ) : null}
            </div>
            <button
              type="button"
              tabIndex={-1}
              onClick={openScanner}
              className="w-12 flex-shrink-0 rounded-xl bg-emerald text-white text-lg flex items-center justify-center cursor-pointer hover:opacity-90"
              aria-label="Scanner avec la caméra"
              title="Scanner avec la caméra"
            >
              ▥
            </button>
          </div>
          <div className="flex items-center gap-2 mt-1.5 text-[12px] text-success-text">
            <span className="size-2 rounded-full bg-success-bright" />
            Scanner prêt — scannez un produit
          </div>
          {catalogProgress ? (
            <p className="text-[12px] text-muted mt-1">
              Catalogue : {catalogProgress.loaded} / {catalogProgress.total} produits chargés…
            </p>
          ) : null}
        </div>

        {!loadingProducts && activeTab === 'stock' ? (
          <CategoryChips categories={stockCategories} value={stockCatFilter} onChange={setStockCatFilter} />
        ) : null}
        {!loadingProducts && activeTab === 'service' ? (
          <CategoryChips categories={svcCategories} value={svcCatFilter} onChange={setSvcCatFilter} service />
        ) : null}

        <div className="flex px-6 pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted">
          <span className="flex-1">Désignation</span>
          <span className="w-[84px] text-center">Quantité</span>
          <span className="w-[76px] sm:w-[110px] text-right">Prix.U / Montant</span>
        </div>
      </div>

      <WindowedList
        items={listItems}
        renderRow={renderRow}
        resetKey={resetKey}
        empty={
          loadingProducts ? (
            <div className="py-12 text-center text-muted text-sm">⏳ Chargement du catalogue…</div>
          ) : (
            <div className="py-12 text-center text-muted text-sm">
              {activeTab === 'stock'
                ? appliedSearch.trim()
                  ? 'Aucun produit ne correspond'
                  : 'Aucun produit en stock'
                : appliedSearch.trim()
                  ? 'Aucun service ne correspond'
                  : 'Aucun produit hors stock'}
            </div>
          )
        }
        footer={
          !loadingProducts && activeTab === 'service' && onAddManualService ? (
            <button
              type="button"
              onClick={onAddManualService}
              className="w-full py-4 text-[13px] font-semibold cursor-pointer hover:underline"
              style={{ color: SERVICE_COLOR }}
            >
              ✏️ Service non listé — saisie libre
            </button>
          ) : null
        }
      />

      <div className="flex-shrink-0 border-t border-border bg-white p-3 space-y-2">
        {scanFeedback ? (
          <div className={`rounded-xl px-3 py-2 text-[13px] font-semibold truncate ${feedbackClass}`}>
            {scanFeedback.tone === 'ok' ? '✓ ' : scanFeedback.tone === 'warn' ? '✕ ' : '🔍 '}
            {scanFeedback.text}
          </div>
        ) : null}
        <button
          type="button"
          onClick={handleConfirm}
          disabled={selectedCount === 0}
          className="w-full py-3 rounded-xl bg-emerald text-white font-semibold disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
        >
          ✓ {selectedCount > 0 ? `Poursuivre (${selectedCount} article${selectedCount > 1 ? 's' : ''})` : 'Poursuivre'}
        </button>
      </div>

      <CodeScannerModal
        visible={scannerVisible}
        title={scannedCount > 0 ? `Scanner un produit · ${scannedCount} scann${scannedCount > 1 ? 'és' : 'é'}` : 'Scanner un produit'}
        subtitle="Code-barres du produit stockable"
        hint="Placez le code-barres dans le cadre"
        paused={resolving}
        onScanned={handleCameraScanned}
        onClose={closeScanner}
        footer={
          <div className="space-y-2">
            {scanFeedback ? (
              <div className={`rounded-xl px-3 py-2 text-[13px] font-semibold truncate ${feedbackClass}`}>
                {scanFeedback.tone === 'ok' ? '✓ ' : scanFeedback.tone === 'warn' ? '✕ ' : '🔍 '}
                {scanFeedback.text}
              </div>
            ) : null}
            {selectedCount > 0 ? (
              <div className="flex gap-2 overflow-x-auto pb-1">
                {Object.entries(selections).map(([id, qty]) => {
                  const p = productById.get(String(id));
                  if (!p || !(qty > 0)) return null;
                  return (
                    <div key={id} className="relative flex-shrink-0 w-36 rounded-xl border border-border bg-light-gray p-2 pr-7">
                      <button
                        type="button"
                        onClick={() =>
                          setSelections((prev) => {
                            const next = { ...prev };
                            delete next[id];
                            return next;
                          })
                        }
                        className="absolute top-1.5 right-1.5 size-5 rounded-md text-danger text-xs flex items-center justify-center cursor-pointer hover:bg-white"
                        aria-label={`Retirer ${p.name}`}
                      >
                        🗑
                      </button>
                      <p className="text-[12px] font-semibold text-navy line-clamp-2">{p.name}</p>
                      <p className="text-[11px] text-muted">
                        × {qty} · {p.current_stock ?? '?'} en stock
                      </p>
                      {p.barcode ? <p className="text-[10px] text-muted truncate">▥ {p.barcode}</p> : null}
                    </div>
                  );
                })}
              </div>
            ) : null}
            <button
              type="button"
              onClick={closeScanner}
              className="w-full py-3 rounded-xl bg-navy text-white font-semibold cursor-pointer"
            >
              ☰ Voir la liste
            </button>
          </div>
        }
      />
    </FullPanel>
  );
}
