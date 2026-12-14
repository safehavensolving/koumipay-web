/**
 * Sélecteur des produits stockables d'une dépense stock (modal « Choisir des
 * produits » du mobile). Le champ de recherche reçoit aussi la saisie d'une
 * douchette — Entrée sur un code-barres connu ajoute le produit (+1 s'il est
 * déjà choisi) et vide le champ.
 *
 * Bouton « Scanner » (comme le mobile) : caméra « Scanner code-barres ». Code
 * connu → produit ajouté (+1) et retour à la liste ; code inconnu → il
 * devient la recherche, le scanner affiche « Code détecté » et « Continuer ».
 */
import { useMemo, useRef, useState } from 'react';
import { AppButton, AppModal } from '../../../components/ui';
import { CodeScannerModal } from '../../../components/scanner/CodeScannerModal';
import { formatGnf } from '../../../utils/money';
import { INPUT } from '../components';

function ProductQuickCard({ item, qty, onToggle, onIncrement, onDecrement }) {
  const stockQty = Number(item.current_stock ?? 0);
  const selected = qty > 0;
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onToggle}
      onKeyDown={(e) => {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault();
          onToggle();
        }
      }}
      className={`rounded-xl border p-3 cursor-pointer transition ${selected ? 'border-emerald bg-success-bg/50' : 'border-border bg-white hover:bg-neutral-bg-soft'}`}
    >
      <div className="flex items-center gap-2">
        <span
          className={`size-5 rounded-md border flex items-center justify-center text-[11px] text-white flex-shrink-0 ${
            selected ? 'bg-emerald border-emerald' : 'border-border'
          }`}
        >
          {selected ? '✓' : ''}
        </span>
        <span className="flex-1 min-w-0 text-sm font-semibold text-navy truncate">{item.name}</span>
        {item.barcode ? <span className="text-[11px] text-muted bg-neutral-bg rounded px-1.5 py-0.5 truncate max-w-32">▥ {item.barcode}</span> : null}
      </div>
      <div className="flex items-end justify-between gap-2 mt-2">
        <div className="text-xs text-muted">
          <p>Stock actuel: {Number.isFinite(stockQty) ? stockQty : 0}</p>
          <p>Coût actuel: {formatGnf(Number(item.cost_price ?? 0))}</p>
        </div>
        <div className={`flex items-center rounded-full border ${selected ? 'border-emerald' : 'border-border'}`}>
          <button
            type="button"
            aria-label="Diminuer"
            onClick={(e) => {
              e.stopPropagation();
              onDecrement();
            }}
            className={`size-8 rounded-full flex items-center justify-center cursor-pointer ${selected ? 'bg-emerald text-white' : 'text-muted'}`}
          >
            −
          </button>
          <span className={`w-8 text-center text-sm font-semibold ${selected ? 'text-emerald' : 'text-muted'}`}>{qty || 0}</span>
          <button
            type="button"
            aria-label="Augmenter"
            onClick={(e) => {
              e.stopPropagation();
              onIncrement();
            }}
            className={`size-8 rounded-full flex items-center justify-center cursor-pointer ${selected ? 'bg-emerald text-white' : 'text-muted'}`}
          >
            +
          </button>
        </div>
      </div>
    </div>
  );
}

export function StockProductPicker({
  visible,
  onClose,
  stockables,
  loading,
  error,
  stockLines,
  onToggle,
  onIncrement,
  onDecrement,
  onAddByBarcode,
}) {
  const [search, setSearch] = useState('');
  const [scanMsg, setScanMsg] = useState(null);
  const [scannerVisible, setScannerVisible] = useState(false);
  const [scannedCode, setScannedCode] = useState('');
  const inputRef = useRef(null);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return stockables;
    return stockables.filter((item) => {
      const name = String(item.name || '').toLowerCase();
      const barcode = String(item.barcode || '').toLowerCase();
      return name.includes(query) || barcode.includes(query);
    });
  }, [search, stockables]);

  const qtyById = useMemo(() => {
    const m = new Map();
    stockLines.forEach((l) => m.set(l.productId, parseFloat(l.qty) || 0));
    return m;
  }, [stockLines]);

  function handleEnter() {
    const code = search.trim();
    if (!code) return;
    const match = stockables.find((item) => String(item.barcode || '').trim() === code);
    if (match) {
      onAddByBarcode(match);
      setSearch('');
      setScanMsg({ ok: true, text: `✓ ${match.name} ajouté` });
    } else if (/^\d{6,}$/.test(code)) {
      setScanMsg({ ok: false, text: `✕ Produit introuvable (${code})` });
    }
    window.setTimeout(() => setScanMsg(null), 2000);
    inputRef.current?.focus();
  }

  function openScanner() {
    setScannedCode('');
    setScannerVisible(true);
  }

  function closeScanner() {
    setScannerVisible(false);
    setScannedCode('');
    window.setTimeout(() => inputRef.current?.focus(), 0);
  }

  function handleCameraScanned(raw) {
    if (scannedCode) return;
    const code = String(raw || '').trim();
    const match = stockables.find((item) => String(item.barcode || '').trim() === code);
    if (match) {
      onAddByBarcode(match);
      setScanMsg({ ok: true, text: `✓ ${match.name} ajouté` });
      window.setTimeout(() => setScanMsg(null), 2000);
      closeScanner();
      return;
    }
    setScannedCode(code);
    setSearch(code);
  }

  return (
    <>
      <AppModal visible={visible} onClose={onClose} title="Choisir des produits" scrollable className="sm:max-w-2xl">
        <p className="text-xs text-muted -mt-1 mb-3">Sélectionnez et ajustez la quantité de chaque article</p>
        <div className="flex gap-2">
          <input
            ref={inputRef}
            autoFocus
            className={`${INPUT} flex-1 min-w-0`}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleEnter();
              }
            }}
            placeholder="Nom ou code-barres du produit"
          />
          <button
            type="button"
            onClick={openScanner}
            className="flex-shrink-0 flex items-center gap-1.5 rounded-xl bg-emerald text-white px-3 text-sm font-semibold cursor-pointer hover:opacity-90"
          >
            <span aria-hidden>▥</span> Scanner
          </button>
        </div>
        <p className="text-[11px] text-muted mt-1">▥ Douchette : scannez le code-barres, le produit est ajouté directement.</p>
        {scanMsg ? (
          <p className={`mt-2 text-sm font-semibold rounded-lg px-3 py-2 text-white ${scanMsg.ok ? 'bg-emerald' : 'bg-danger'}`}>{scanMsg.text}</p>
        ) : null}

        <div className="mt-3">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted">
              <span className="size-4 rounded-full border-2 border-emerald border-t-transparent animate-spin" />
              Chargement des produits…
            </div>
          ) : filtered.length === 0 ? (
            <p className="text-sm text-muted text-center py-8">{error || 'Aucun produit stockable trouvé pour cette recherche.'}</p>
          ) : (
            <div className="grid sm:grid-cols-2 gap-2">
              {filtered.slice(0, 200).map((item) => (
                <ProductQuickCard
                  key={item.id}
                  item={item}
                  qty={qtyById.get(item.id) || 0}
                  onToggle={() => onToggle(item)}
                  onIncrement={() => onIncrement(item)}
                  onDecrement={() => onDecrement(item)}
                />
              ))}
            </div>
          )}
          {filtered.length > 200 ? (
            <p className="text-xs text-muted text-center mt-2">{filtered.length - 200} autres produits — affinez la recherche.</p>
          ) : null}
        </div>

        {stockLines.length > 0 ? (
          <div className="sticky bottom-0 bg-white pt-3 mt-3">
            <AppButton label={`✓ Valider la sélection (${stockLines.length})`} className="w-full" onPress={onClose} />
          </div>
        ) : null}
      </AppModal>

      <CodeScannerModal
        visible={visible && scannerVisible}
        title="Scanner code-barres"
        hint="Placez le code-barres du produit dans le cadre."
        // Une lecture à la fois : un code inconnu reste affiché jusqu'à « Continuer ».
        paused={Boolean(scannedCode)}
        onScanned={handleCameraScanned}
        onClose={closeScanner}
        footer={
          scannedCode ? (
            <div className="text-center">
              <p className="text-xs text-muted">Code détecté</p>
              <p className="text-base font-semibold text-navy break-all">{scannedCode}</p>
              <button
                type="button"
                onClick={closeScanner}
                className="mt-2 w-full rounded-xl bg-emerald text-white py-2.5 text-sm font-semibold cursor-pointer"
              >
                Continuer
              </button>
            </div>
          ) : null
        }
      />
    </>
  );
}
