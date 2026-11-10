/**
 * Inventaire rapide en série (portage d'InventoryScanScreen, Master 1 §2.1).
 *
 * Sur le web, pas de caméra : un champ toujours en focus reçoit la douchette
 * (ou une saisie au clavier) et Entrée valide. Le produit trouvé ouvre
 * l'écran d'inventaire ; « Valider l'inventaire » revient ici
 * automatiquement pour le produit suivant. Code inconnu → proposition de
 * créer le produit, code-barres pré-rempli.
 *
 * Correspondance des codes : `findInventoryProductByBarcode` essaie les
 * écritures équivalentes (EAN-13 sans sa clé, UPC-A…) — jamais de
 * correspondance partielle.
 */
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppButton, AppModal } from '../../components/ui';
import { PageHeader } from '../../components/layout/ModulePage';
import { ApiError } from '../../api/client';
import { findInventoryProductByBarcode } from './api';
import { useStock } from './stockUtils';

export function InventoryScanPage({ shop }) {
  const navigate = useNavigate();
  const { inventory, setInventory } = useStock();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const inputRef = useRef(null);
  const count = inventory?.count || 0;
  const last = inventory?.last || null;

  function refocus() {
    window.setTimeout(() => inputRef.current?.focus(), 0);
  }

  useEffect(() => {
    refocus();
  }, []);

  async function handleScanned(raw) {
    const scanned = String(raw || '').trim();
    if (!scanned || busy) return;
    setBusy(true);
    try {
      const product = await findInventoryProductByBarcode(scanned, shop.id);
      if (!product) {
        setNotice({ kind: 'unknown', code: scanned });
        return;
      }
      if (!product.is_stockable) {
        setNotice({ kind: 'service', name: product.name });
        return;
      }
      setCode('');
      navigate(`/stock/produits/${product.id}/ajuster?retour=inventaire`);
    } catch (e) {
      setNotice({ kind: 'error', message: e instanceof ApiError ? e.message : 'Erreur réseau.' });
    } finally {
      setBusy(false);
    }
  }

  function closeNotice() {
    setNotice(null);
    setCode('');
    refocus();
  }

  return (
    <>
      <PageHeader
        title="Inventaire rapide"
        subtitle="Scannez chaque produit : stock réel, motif, validation — enchaînez."
        backTo="/stock"
      />

      <div className="max-w-xl flex flex-col gap-4">
        <form
          className="bg-navy rounded-2xl p-5"
          onSubmit={(e) => {
            e.preventDefault();
            handleScanned(code);
          }}
        >
          <p className="text-white text-[15px] font-semibold">🔫 Code-barres du produit</p>
          <p className="text-white/70 text-xs mt-1">
            Cliquez dans le champ puis scannez avec la douchette — ou tapez le code et appuyez sur Entrée.
          </p>
          <div className="flex gap-2 mt-4">
            <input
              ref={inputRef}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              disabled={busy}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="En attente d'un scan…"
              className="flex-1 min-w-0 rounded-xl bg-white px-4 py-3 text-lg font-mono text-navy outline-none focus:ring-2 focus:ring-emerald disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={busy || !code.trim()}
              className="rounded-xl bg-emerald text-white px-4 font-medium disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
            >
              {busy ? '…' : 'OK'}
            </button>
          </div>
        </form>

        <div className="bg-white border border-border rounded-2xl p-4 flex items-center gap-3">
          <span className="size-10 rounded-xl bg-success-bg flex items-center justify-center text-lg">📋</span>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-navy">
              {count} inventaire{count > 1 ? 's' : ''} validé{count > 1 ? 's' : ''}
            </p>
            {last ? <p className="text-xs text-muted truncate">Dernier : {last.name}</p> : null}
          </div>
          {count ? (
            <button
              type="button"
              onClick={() => {
                setInventory({ count: 0, last: null });
                refocus();
              }}
              className="text-xs text-muted hover:text-navy cursor-pointer"
            >
              Remettre à zéro
            </button>
          ) : null}
        </div>
      </div>

      <AppModal
        visible={Boolean(notice)}
        onClose={closeNotice}
        title={notice?.kind === 'unknown' ? 'Produit introuvable' : notice?.kind === 'service' ? 'Service' : 'Erreur'}
      >
        <p className="text-sm text-muted">
          {notice?.kind === 'unknown'
            ? `Aucun produit du stock ne porte le code ${notice.code}.`
            : notice?.kind === 'service'
              ? `« ${notice.name} » n'est pas un produit stockable : pas d'inventaire.`
              : notice?.message}
        </p>
        <div className="flex gap-2 mt-5">
          {notice?.kind === 'unknown' ? (
            <>
              <AppButton label="Continuer" variant="ghost" className="flex-1" onPress={closeNotice} />
              <AppButton
                label="Créer le produit"
                className="flex-1"
                onPress={() => navigate(`/stock/nouveau?code=${encodeURIComponent(notice.code)}`)}
              />
            </>
          ) : (
            <AppButton label="OK" className="flex-1" onPress={closeNotice} />
          )}
        </div>
      </AppModal>
    </>
  );
}
