/**
 * Inventaire d'un produit (portage de PartnerInventoryAdjustScreen) : stock
 * actuel, stock réel compté, motif, note → `POST /inventory/products/<id>/adjust/`
 * avec l'écart. `?retour=inventaire` (inventaire rapide, Master 1 §2.1) :
 * « Valider l'inventaire » ramène directement au scan pour le produit suivant.
 */
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { CenterMessage, PageHeader, Spinner } from '../../components/layout/ModulePage';
import { INPUT } from '../../components/boutique/productForm/FormParts';
import { ApiError } from '../../api/client';
import { getProduct } from '../../api/partnerDomain';
import { toDecimalString } from '../../utils/productMedia';
import { adjustInventory } from './api';
import { fmtQty, normalizeNumber, useStock } from './stockUtils';

const MOTIFS = [
  { key: 'Inventaire', label: 'Inventaire', icon: '📋' },
  { key: 'Perte', label: 'Perte', icon: '📉' },
  { key: 'Casse', label: 'Casse', icon: '💥' },
  { key: 'Erreur', label: 'Erreur saisie', icon: '✏️' },
  { key: 'Autre', label: 'Autre', icon: '⋯' },
];

export function InventoryAdjustPage({ productId }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { showToast, setInventory } = useStock();
  const fromScan = params.get('retour') === 'inventaire';
  const backTo = fromScan ? '/stock/inventaire' : `/stock/produits/${productId}`;

  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [newStock, setNewStock] = useState('');
  const [motif, setMotif] = useState('Inventaire');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const inputRef = useRef(null);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    getProduct(productId)
      .then((json) => {
        if (!alive) return;
        const p = json?.data ?? json;
        setProduct(p);
        setNewStock(fmtQty(p.current_stock));
      })
      .catch((e) => alive && setLoadError(e instanceof ApiError ? e.message : 'Produit introuvable.'))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [productId]);

  useEffect(() => {
    if (product && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [product]);

  const currentStock = Number(product?.current_stock ?? 0);
  const parsedNew = Number(normalizeNumber(newStock));
  const delta = newStock.trim() !== '' && Number.isFinite(parsedNew) ? parsedNew - currentStock : null;

  async function onSubmit() {
    if (saving) return;
    if (!Number.isFinite(parsedNew) || parsedNew < 0 || newStock.trim() === '') {
      setError('Entrez une valeur numérique valide (≥ 0).');
      return;
    }
    if (delta === 0) {
      setError('Le stock réel est identique au stock actuel.');
      return;
    }
    const reason = note.trim() ? `${motif} — ${note.trim()}` : motif;
    setSaving(true);
    setError('');
    try {
      await adjustInventory(productId, {
        quantity: toDecimalString(String(delta)),
        reason,
        unit_cost: '0',
      });
      if (fromScan) {
        setInventory((prev) => ({ count: (prev?.count || 0) + 1, last: { id: product.id, name: product.name } }));
      }
      showToast({ message: `Inventaire validé : ${product.name} → ${fmtQty(parsedNew)}`, type: 'success' });
      navigate(backTo, { replace: true });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Erreur réseau. Réessayez.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <>
        <PageHeader title="Inventaire" backTo={backTo} />
        <Spinner />
      </>
    );
  }
  if (!product) {
    return (
      <>
        <PageHeader title="Inventaire" backTo={backTo} />
        <CenterMessage message={loadError || 'Produit introuvable.'} />
      </>
    );
  }
  if (!product.is_stockable) {
    return (
      <>
        <PageHeader title="Inventaire" subtitle={product.name} backTo={backTo} />
        <CenterMessage title="Service" message={`« ${product.name} » n'est pas un produit stockable : pas d'inventaire.`} />
      </>
    );
  }

  const deltaLabel = delta === null ? '' : `${delta > 0 ? '+' : ''}${fmtQty(delta)}`;

  return (
    <>
      <PageHeader title="Inventaire" subtitle={product.name} backTo={backTo} />
      <form
        className="max-w-xl flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
      >
        <div className="bg-navy text-white rounded-2xl p-5 text-center">
          <p className="text-sm text-white/70">Stock actuel</p>
          <p className="text-4xl font-bold mt-1">{fmtQty(currentStock)}</p>
        </div>

        <div>
          <p className="text-sm font-semibold text-navy">Nouveau stock réel</p>
          <p className="text-xs text-muted mb-2">Entrez la quantité physiquement comptée.</p>
          <div className="flex items-center gap-3">
            <input
              ref={inputRef}
              inputMode="decimal"
              value={newStock}
              onChange={(e) => setNewStock(e.target.value)}
              placeholder="0"
              className={`${INPUT} text-2xl font-bold text-center flex-1`}
            />
            {delta !== null && delta !== 0 ? (
              <span
                className={`px-3 py-1.5 rounded-full text-sm font-semibold ${
                  delta > 0 ? 'bg-success-bg text-success-text' : 'bg-danger-bg text-danger-text'
                }`}
              >
                {delta > 0 ? '↑' : '↓'} {deltaLabel}
              </span>
            ) : null}
          </div>
        </div>

        <div>
          <p className="text-sm font-semibold text-navy mb-2">Motif</p>
          <div className="flex flex-wrap gap-2">
            {MOTIFS.map((m) => (
              <button
                key={m.key}
                type="button"
                onClick={() => setMotif(m.key)}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-full text-[13px] font-medium border cursor-pointer ${
                  motif === m.key ? 'bg-success-bg border-emerald text-emerald' : 'bg-white border-border text-navy hover:bg-light-gray'
                }`}
              >
                <span>{m.icon}</span>
                {m.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="text-sm font-semibold text-navy mb-2">
            Note <span className="font-normal text-muted">(optionnel)</span>
          </p>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Précisions supplémentaires…"
            rows={3}
            className={INPUT}
          />
        </div>

        {error ? <p className="text-sm text-danger">{error}</p> : null}

        <button
          type="submit"
          disabled={saving || delta === 0 || delta === null}
          className="inline-flex items-center justify-center gap-2 font-medium bg-emerald text-white hover:bg-emerald/90 py-4 px-6 text-base rounded-2xl disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
        >
          {saving ? 'Enregistrement…' : "✓ Valider l'inventaire"}
        </button>
        {fromScan ? (
          <p className="text-xs text-muted text-center">Après validation, le scan reprend pour le produit suivant.</p>
        ) : null}
      </form>
    </>
  );
}
