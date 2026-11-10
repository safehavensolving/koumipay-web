/**
 * Modifier les infos stock d'un produit (portage de StockProductEditScreen) :
 * nom, prix de vente, code-barres, seuil bas. La quantité ne se modifie que
 * par l'inventaire, le prix d'achat depuis la fiche.
 */
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppButton } from '../../components/ui';
import { CenterMessage, PageHeader, Spinner } from '../../components/layout/ModulePage';
import { AmountInput, Field, FormSection, INPUT } from '../../components/boutique/productForm/FormParts';
import { ApiError } from '../../api/client';
import { getProduct, updateProduct } from '../../api/partnerDomain';
import { formatGnf } from '../../utils/money';
import { toDecimalString } from '../../utils/productMedia';
import { normalizeNumber, useStock } from './stockUtils';

export function StockProductEditPage({ productId }) {
  const navigate = useNavigate();
  const { showToast } = useStock();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [product, setProduct] = useState(null);
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [barcode, setBarcode] = useState('');
  const [lowStockThreshold, setLowStockThreshold] = useState('');

  const isStockable = Boolean(product?.is_stockable);
  const detailUrl = `/stock/produits/${productId}`;

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const json = await getProduct(productId);
      const next = json?.data ?? json;
      setProduct(next);
      setName(next.name || '');
      setPrice(next.price != null ? String(Math.round(Number(next.price) || 0)) : '');
      setBarcode(String(next.barcode ?? ''));
      setLowStockThreshold(String(Number(next.low_stock_threshold ?? 0)));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Chargement impossible.');
    } finally {
      setLoading(false);
    }
  }, [productId]);

  useEffect(() => {
    load();
  }, [load]);

  async function onSave() {
    if (!name.trim()) {
      setError('Le nom du produit est obligatoire.');
      return;
    }
    const priceNum = Number(normalizeNumber(price));
    if (Number.isNaN(priceNum) || priceNum < 0) {
      setError('Entrez un prix de vente valide.');
      return;
    }
    const thresholdNum = Number(normalizeNumber(lowStockThreshold));
    if (isStockable && (Number.isNaN(thresholdNum) || thresholdNum < 0)) {
      setError('Entrez un seuil valide.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await updateProduct(productId, {
        name: name.trim(),
        price: toDecimalString(price || '0'),
        barcode: barcode.trim(),
        low_stock_threshold: toDecimalString(isStockable ? normalizeNumber(lowStockThreshold) || '0' : '0'),
      });
      showToast({
        message: isStockable
          ? 'Les informations stock du produit ont été enregistrées.'
          : 'Les informations du service ont été enregistrées.',
        type: 'success',
      });
      navigate(detailUrl, { replace: true });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Erreur réseau.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <>
        <PageHeader title="Modifier le stock" backTo={detailUrl} />
        <Spinner />
      </>
    );
  }
  if (!product) {
    return (
      <>
        <PageHeader title="Modifier le stock" backTo="/stock" />
        <CenterMessage message={error || 'Produit introuvable.'} />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={isStockable ? 'Modifier le stock' : 'Modifier le service'}
        subtitle={product.name}
        backTo={detailUrl}
      />
      <div className="max-w-2xl flex flex-col gap-4">
        <FormSection
          title={isStockable ? 'Informations stock' : 'Informations service'}
          subtitle={isStockable ? 'Modification dédiée au module stock' : 'Catalogue sans inventaire ni ajustement de stock'}
        >
          <Field label="Nom du produit" required>
            <input value={name} onChange={(e) => setName(e.target.value)} className={INPUT} />
          </Field>
          <Field label="Prix de vente (GNF)" required>
            <AmountInput value={price} onChange={setPrice} />
          </Field>
          <Field label="Code-barres" helper="Saisie manuelle ou douchette">
            <input
              value={barcode}
              onChange={(e) => setBarcode(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
              autoCapitalize="none"
              className={INPUT}
            />
          </Field>
          {isStockable ? (
            <Field label="Seuil stock bas">
              <input
                inputMode="decimal"
                value={lowStockThreshold}
                onChange={(e) => setLowStockThreshold(e.target.value)}
                className={INPUT}
              />
            </Field>
          ) : null}
          <p className="text-xs text-muted">
            {isStockable
              ? `Coût d'achat actuel : ${formatGnf(product.cost_price)}. La quantité reste modifiable uniquement via l'inventaire.`
              : `Coût d'achat actuel : ${formatGnf(product.cost_price)}. Aucun inventaire ni seuil stock bas n'est appliqué à cette offre.`}
          </p>
        </FormSection>
        {error ? <p className="text-sm text-danger">{error}</p> : null}
        <AppButton label={saving ? 'Enregistrement…' : 'Enregistrer'} size="lg" loading={saving} onPress={onSave} />
      </div>
    </>
  );
}
