/**
 * Ajout de produit au stock (portage de StockProductCreateScreen mobile).
 * Plusieurs lignes en une fois, une catégorie commune, produit stockable
 * (quantité initiale, seuil bas, code-barres) ou service sans inventaire.
 *
 * Le stock interne n'est pas la boutique : tout produit créé ici part avec
 * `is_listed_in_shop: false` — il ne sort pas de KOUMI PAI, aucune position
 * n'est exigée. La publication se fait ensuite depuis la fiche produit.
 *
 * `?code=…` pré-remplit le code-barres (code inconnu lu à l'inventaire rapide).
 *
 * Code-barres de chaque ligne : saisie, douchette (elle tape dans le champ),
 * ou bouton « Scanner » → caméra « Scanner le code-barres », qui se referme
 * d'elle-même après une lecture et remplit la ligne (comme le mobile).
 */
import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AppButton, AppModal } from '../../components/ui';
import { PageHeader } from '../../components/layout/ModulePage';
import { CodeScannerModal } from '../../components/scanner/CodeScannerModal';
import { AmountInput, Field, FormSection, INPUT } from '../../components/boutique/productForm/FormParts';
import { ApiError, extractPagedResults } from '../../api/client';
import { createProduct, listProductCategories } from '../../api/partnerDomain';
import { toDecimalString } from '../../utils/productMedia';
import { createProductCategory } from './api';
import { normalizeNumber, parsePositiveOrZero, useStock } from './stockUtils';

const OFFER_MODES = [
  { key: 'stockable', label: 'Produit stockable', icon: '📦', hint: 'Stock, inventaire, seuil bas' },
  { key: 'service', label: 'Service / non stockable', icon: '💼', hint: 'Catalogue sans stock ni inventaire' },
];

function createEmptyLine(barcode = '') {
  return {
    key: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name: '',
    costPrice: '',
    salePrice: '',
    quantity: '',
    lowStockThreshold: '',
    barcode,
  };
}

/** Création rapide d'une catégorie sans quitter le formulaire (les lignes saisies restent). */
function QuickCategoryModal({ visible, onClose, shopId, categoryType, onCreated }) {
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (visible) {
      setName('');
      setError('');
    }
  }, [visible]);

  async function save() {
    if (!name.trim()) {
      setError('Le nom de la catégorie est obligatoire.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const json = await createProductCategory({ shop_id: shopId, name: name.trim(), description: '', category_type: categoryType });
      onCreated(json?.data);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Erreur réseau.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppModal visible={visible} onClose={() => !saving && onClose()} title="Nouvelle catégorie">
      <Field label="Nom" required error={error}>
        <input
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && save()}
          className={INPUT}
          placeholder="Ex. Boissons"
        />
      </Field>
      <div className="flex gap-2 mt-5">
        <AppButton label="Annuler" variant="ghost" className="flex-1" onPress={onClose} disabled={saving} />
        <AppButton label="Créer la catégorie" className="flex-1" loading={saving} onPress={save} />
      </div>
    </AppModal>
  );
}

export function StockProductCreatePage({ shop }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { showToast } = useStock();
  const shopId = shop.id;
  const [categories, setCategories] = useState([]);
  const [loadingMeta, setLoadingMeta] = useState(true);
  const [categoryId, setCategoryId] = useState('');
  const [offerMode, setOfferMode] = useState('stockable');
  const [lines, setLines] = useState(() => [createEmptyLine(params.get('code') || '')]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [quickCategory, setQuickCategory] = useState(false);
  // Ligne dont le code-barres est en cours de scan à la caméra (null = fermé).
  const [scannerLineKey, setScannerLineKey] = useState(null);

  const loadCategories = useCallback(async () => {
    setLoadingMeta(true);
    try {
      const json = await listProductCategories({
        shop_id: shopId,
        is_active: 'true',
        page_size: 100,
        category_type: offerMode === 'service' ? 'service' : 'stockable',
      });
      setCategories(extractPagedResults(json).results);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Impossible de charger les catégories.');
      setCategories([]);
    } finally {
      setLoadingMeta(false);
    }
  }, [shopId, offerMode]);

  useEffect(() => {
    loadCategories();
  }, [loadCategories]);

  function changeMode(mode) {
    setOfferMode(mode);
    setCategoryId('');
  }

  function setLineValue(key, field, value) {
    setLines((prev) => prev.map((line) => (line.key === key ? { ...line, [field]: value } : line)));
  }

  function addLine() {
    setLines((prev) => [...prev, createEmptyLine()]);
  }

  function removeLine(key) {
    setLines((prev) => (prev.length <= 1 ? prev : prev.filter((line) => line.key !== key)));
  }

  const stockable = offerMode === 'stockable';

  function validateLines() {
    if (stockable && categories.length > 0 && !categoryId) {
      return 'Choisissez une catégorie pour les produits du stock.';
    }
    for (const line of lines) {
      if (!line.name.trim()) return 'Le nom du produit est obligatoire pour chaque ligne.';
      if (stockable && parsePositiveOrZero(line.costPrice) === null) {
        return "Le prix d'achat doit être un nombre valide supérieur ou égal à 0.";
      }
      if (parsePositiveOrZero(line.salePrice) === null) {
        return 'Le prix de vente doit être un nombre valide supérieur ou égal à 0.';
      }
      if (stockable && parsePositiveOrZero(line.quantity) === null) {
        return 'La quantité disponible doit être un nombre valide supérieur ou égal à 0.';
      }
      if (stockable && parsePositiveOrZero(line.lowStockThreshold) === null) {
        return 'Le seuil du stock bas doit être un nombre valide supérieur ou égal à 0.';
      }
    }
    return '';
  }

  async function onSave() {
    const validationError = validateLines();
    if (validationError) {
      setError(validationError);
      return;
    }
    setSaving(true);
    setError('');
    // Les lignes déjà enregistrées sont retirées du formulaire : en cas
    // d'échec en cours de route, un nouvel essai ne crée pas de doublon.
    let created = 0;
    try {
      for (const line of lines) {
        await createProduct({
          shop_id: shopId,
          category_id: categoryId || undefined,
          name: line.name.trim(),
          description: '',
          product_type: stockable ? 'physical' : 'service',
          price: toDecimalString(normalizeNumber(line.salePrice)),
          cost_price: toDecimalString(normalizeNumber(line.costPrice || '0')),
          is_stockable: stockable,
          is_listed_in_shop: false,
          initial_stock: stockable ? toDecimalString(normalizeNumber(line.quantity)) : '0',
          low_stock_threshold: stockable ? toDecimalString(normalizeNumber(line.lowStockThreshold || '0')) : '0',
          barcode: line.barcode.trim(),
        });
        created += 1;
        setLines((prev) => (prev.length > 1 ? prev.filter((l) => l.key !== line.key) : prev));
      }
      showToast({
        message: stockable
          ? `${created} produit${created > 1 ? 's ont été ajoutés' : ' a été ajouté'} au stock.`
          : `${created} service${created > 1 ? 's ont été ajoutés' : ' a été ajouté'} au catalogue.`,
        type: 'success',
      });
      navigate('/stock', { replace: true });
    } catch (e) {
      const prefix = created ? `${created} ligne${created > 1 ? 's' : ''} enregistrée${created > 1 ? 's' : ''}. ` : '';
      setError(prefix + (e instanceof ApiError ? e.message : "Impossible d'enregistrer le stock."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Ajout de produit"
        subtitle={shop.name}
        backTo="/stock"
        actions={<AppButton label="Ligne" variant="secondary" icon={<span>＋</span>} onPress={addLine} />}
      />

      <div className="max-w-3xl flex flex-col gap-4">
        <div className="bg-success-bg/60 border border-emerald/30 rounded-2xl p-4">
          <p className="text-[15px] font-semibold text-navy">
            {stockable ? 'Stock initial simplifié' : 'Catalogue services simplifié'}
          </p>
          <p className="text-sm text-muted mt-1">
            {stockable
              ? 'Créez vos produits stockables avec quantité initiale, seuil bas et code-barres en une seule étape.'
              : 'Enregistrez vos services et offres non stockables pour les retrouver rapidement dans les ventes et la facturation.'}
          </p>
          <p className="text-xs text-muted mt-2">
            Ces produits restent dans votre stock interne : ils ne sont pas publiés dans la boutique KOUMI.
          </p>
        </div>

        <FormSection title="Type d'offre" subtitle="Le système active le stock uniquement si nécessaire">
          <div className="grid sm:grid-cols-2 gap-2">
            {OFFER_MODES.map((mode) => {
              const active = offerMode === mode.key;
              return (
                <button
                  key={mode.key}
                  type="button"
                  onClick={() => changeMode(mode.key)}
                  className={`flex items-center gap-3 rounded-xl border px-3 py-3 text-left cursor-pointer transition ${
                    active ? 'bg-emerald border-emerald text-white' : 'bg-white border-border text-navy hover:bg-light-gray'
                  }`}
                >
                  <span className="text-xl">{mode.icon}</span>
                  <span>
                    <span className="block text-sm font-semibold">{mode.label}</span>
                    <span className={`block text-xs ${active ? 'text-white/80' : 'text-muted'}`}>{mode.hint}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </FormSection>

        <FormSection
          title="Catégorie"
          subtitle={
            stockable
              ? 'Une catégorie commune pour les produits saisis ici'
              : 'Optionnelle — pour filtrer et retrouver rapidement vos services'
          }
        >
          <select
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className={INPUT}
            disabled={loadingMeta}
          >
            <option value="">
              {loadingMeta ? 'Chargement…' : categories.length ? 'Sélectionner une catégorie' : 'Aucune catégorie disponible'}
            </option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <div className="flex flex-wrap gap-4">
            {categoryId ? (
              <button type="button" onClick={() => setCategoryId('')} className="text-sm text-muted cursor-pointer">
                ✕ Retirer la catégorie
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setQuickCategory(true)}
              className="text-sm font-medium text-emerald cursor-pointer"
            >
              ＋ Créer une nouvelle catégorie
            </button>
          </div>
        </FormSection>

        {lines.map((line, index) => (
          <section key={line.key} className="bg-white rounded-2xl border border-border p-4 sm:p-5 flex flex-col gap-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[15px] font-semibold text-navy">Produit {index + 1}</p>
                <p className="text-xs text-muted">{stockable ? 'Création et stock initial' : 'Création sans inventaire'}</p>
              </div>
              {lines.length > 1 ? (
                <button
                  type="button"
                  onClick={() => removeLine(line.key)}
                  className="text-sm text-danger border border-danger-border rounded-lg px-2.5 py-1 hover:bg-danger-bg-soft cursor-pointer"
                >
                  🗑 Retirer
                </button>
              ) : null}
            </div>

            <Field label="Nom du produit" required>
              <input
                value={line.name}
                onChange={(e) => setLineValue(line.key, 'name', e.target.value)}
                placeholder="Ex. Cahier 200 pages"
                className={INPUT}
              />
            </Field>

            {stockable ? (
              <div className="grid sm:grid-cols-2 gap-4">
                <Field label="Prix d'achat (GNF)" required>
                  <AmountInput value={line.costPrice} onChange={(v) => setLineValue(line.key, 'costPrice', v)} />
                </Field>
                <Field label="Prix de vente (GNF)" required>
                  <AmountInput value={line.salePrice} onChange={(v) => setLineValue(line.key, 'salePrice', v)} />
                </Field>
                <Field label="Quantité disponible" required>
                  <input
                    inputMode="decimal"
                    value={line.quantity}
                    onChange={(e) => setLineValue(line.key, 'quantity', e.target.value)}
                    placeholder="0"
                    className={INPUT}
                  />
                </Field>
                <Field label="Seuil stock bas" required>
                  <input
                    inputMode="decimal"
                    value={line.lowStockThreshold}
                    onChange={(e) => setLineValue(line.key, 'lowStockThreshold', e.target.value)}
                    placeholder="0"
                    className={INPUT}
                  />
                </Field>
              </div>
            ) : (
              <>
                <Field label="Prix (GNF)" required>
                  <AmountInput value={line.salePrice} onChange={(v) => setLineValue(line.key, 'salePrice', v)} />
                </Field>
                <p className="text-xs rounded-xl px-3 py-2.5 bg-info-bg/50 text-info-text">
                  ℹ️ Cette offre sera enregistrée dans le catalogue sans quantité, sans inventaire et sans alertes stock.
                </p>
              </>
            )}

            {stockable ? (
              <Field label="Code-barres" helper="Optionnel — saisie manuelle, douchette ou scan rapide">
                <div className="flex gap-2">
                  <input
                    value={line.barcode}
                    onChange={(e) => setLineValue(line.key, 'barcode', e.target.value)}
                    // La douchette termine par Entrée : on ne laisse rien se déclencher.
                    onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
                    placeholder="Ex. 44555535463"
                    autoCapitalize="none"
                    className={`${INPUT} flex-1 min-w-0`}
                  />
                  <button
                    type="button"
                    onClick={() => setScannerLineKey(line.key)}
                    className="flex-shrink-0 flex items-center gap-1.5 rounded-xl bg-emerald text-white px-3 text-sm font-semibold cursor-pointer hover:opacity-90"
                  >
                    <span aria-hidden>▥</span> Scanner
                  </button>
                </div>
              </Field>
            ) : null}
          </section>
        ))}

        <button
          type="button"
          onClick={addLine}
          className="border-2 border-dashed border-border rounded-2xl py-3 text-sm font-medium text-emerald hover:bg-success-bg/40 cursor-pointer"
        >
          ＋ Ajouter une autre ligne
        </button>

        {error ? <p className="text-sm text-danger">{error}</p> : null}

        <AppButton label={saving ? 'Enregistrement…' : 'Enregistrer'} size="lg" loading={saving} onPress={onSave} />
      </div>

      <CodeScannerModal
        visible={scannerLineKey != null}
        title="Scanner le code-barres"
        hint="Placez le code-barres dans le cadre."
        onScanned={(code) => {
          // Une lecture suffit : la ligne est remplie et le scanner se referme.
          if (scannerLineKey != null) setLineValue(scannerLineKey, 'barcode', code);
          setScannerLineKey(null);
        }}
        onClose={() => setScannerLineKey(null)}
      />

      <QuickCategoryModal
        visible={quickCategory}
        onClose={() => setQuickCategory(false)}
        shopId={shopId}
        categoryType={stockable ? 'stockable' : 'service'}
        onCreated={(category) => {
          setQuickCategory(false);
          if (category?.id) {
            setCategories((prev) => [category, ...prev.filter((c) => c.id !== category.id)]);
            setCategoryId(category.id);
          }
        }}
      />
    </>
  );
}
