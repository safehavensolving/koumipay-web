/**
 * Nouvelle dépense — copie de koumi-pay/src/screens/NouvelleDepenseScreen.js.
 * Dépense stock (produits du stock, réception ou non) ou dépense divers (une
 * ligne hors stock). Même enchaînement serveur que le mobile : la dépense est
 * créée « non payée », puis `pay/` enregistre le paiement si « Payé » est choisi.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PageHeader } from '../../components/layout/ModulePage';
import { AppButton, AppModal, AppToast, useToast } from '../../components/ui';
import { AmountInput } from '../../components/boutique/productForm/FormParts';
import { formatGnf } from '../../utils/money';
import { createExpense, listAllInventoryProducts, listBeneficiaries, payExpense } from './api';
import { extractPagedResults } from '../../api/client';
import { INPUT, SectionCard } from './components';
import { PAYMENT_METHODS, expenseDetailPath, isoDay, iconEmoji, sanitizeDecimal, tint, toDecimalString } from './expenseUtils';
import { StockProductPicker } from './newExpense/StockProductPicker';
import { SupplierCreateModal } from './newExpense/SupplierCreateModal';
import { ExpenseCategoryPickerModal } from './newExpense/ExpenseCategoryPickerModal';

const TYPE_OPTIONS = [
  { key: 'stock', title: 'Dépense stock', subtitle: 'Achat de produits avec impact possible sur le stock.', icon: '📦' },
  { key: 'divers', title: 'Dépense divers', subtitle: 'Transport, loyer, électricité et autres charges hors stock.', icon: '💸' },
];

function buildImpactText(type, paymentStatus, deliveryStatus) {
  if (type === 'divers') {
    return {
      title: 'Impact financier uniquement',
      lines: [
        'Aucun impact stock.',
        paymentStatus === 'paid' ? 'La dépense est comptabilisée comme réglée.' : 'La dépense est enregistrée comme dette fournisseur.',
      ],
    };
  }
  if (paymentStatus === 'paid' && deliveryStatus === 'delivered') {
    return { title: 'Cas 1 : Payé + Livré', lines: ['La dépense sera enregistrée.', 'Le stock sera augmenté immédiatement.'] };
  }
  if (paymentStatus === 'paid' && deliveryStatus === 'not_delivered') {
    return {
      title: 'Cas 2 : Payé + Non livré',
      lines: ['La dépense sera enregistrée.', "Le stock ne bougera pas tant que la livraison n'est pas validée."],
    };
  }
  if (paymentStatus === 'unpaid' && deliveryStatus === 'delivered') {
    return { title: 'Cas 3 : Non payé + Livré', lines: ['Le stock sera augmenté.', 'Le fournisseur gardera une dette ouverte automatiquement.'] };
  }
  return {
    title: 'Cas 4 : Non payé + Non livré',
    lines: ['La dépense sera enregistrée.', "Pas d'impact stock immédiat et dette fournisseur conservée."],
  };
}

function fmtDateFr(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('fr-FR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });
}

function ChoiceChip({ active, icon, label, onClick, tone = 'default' }) {
  const danger = tone === 'danger';
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex-1 inline-flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-medium cursor-pointer ${
        active ? (danger ? 'bg-danger-bg-soft border-[#FCA5A5] text-danger' : 'bg-success-bg border-[#86EFAC] text-emerald') : 'bg-white border-border text-muted'
      }`}
    >
      <span aria-hidden>{icon}</span>
      {label}
    </button>
  );
}

function PaymentMethodPicker({ value, onChange, label }) {
  return (
    <div>
      <p className="text-xs font-semibold text-navy mb-1.5">{label}</p>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {PAYMENT_METHODS.map((m) => {
          const active = value === m.key;
          return (
            <button
              key={m.key}
              type="button"
              onClick={() => onChange(active ? '' : m.key)}
              className="rounded-xl border px-2 py-2.5 text-xs font-medium flex flex-col items-center gap-1 cursor-pointer"
              style={active ? { borderColor: m.color, backgroundColor: tint(m.color, '18'), color: m.color } : { borderColor: 'var(--color-border)', color: '#64748B' }}
            >
              <span className="text-lg" aria-hidden>
                {m.icon}
              </span>
              {m.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function makeLine(product) {
  const cost = Number(product?.cost_price ?? 0);
  return {
    id: `${product.id}-${Date.now()}`,
    productId: product.id,
    shopId: product.shop_id,
    name: product.name,
    barcode: product.barcode || '',
    currentStock: product.current_stock,
    qty: '1',
    unitCost: cost > 0 ? String(cost) : '',
  };
}

function NewExpense({ shop }) {
  const navigate = useNavigate();
  const { toast, showToast } = useToast();
  const activeShopId = shop.id;

  const [type, setType] = useState('stock');
  const [label, setLabel] = useState('');
  const [expenseDate, setExpenseDate] = useState(isoDay(new Date()));
  const [unitPrice, setUnitPrice] = useState('');
  const [paymentStatus, setPaymentStatus] = useState('paid');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [deliveryStatus, setDeliveryStatus] = useState('delivered');
  const [supplierName, setSupplierName] = useState('');
  const [selectedBeneficiary, setSelectedBeneficiary] = useState(null);
  const [beneficiaryMatches, setBeneficiaryMatches] = useState([]);
  const [supplierModalVisible, setSupplierModalVisible] = useState(false);
  const [selectedExpenseCat, setSelectedExpenseCat] = useState(null);
  const [expCatPickerVisible, setExpCatPickerVisible] = useState(false);

  const [catalog, setCatalog] = useState([]);
  const [catalogErr, setCatalogErr] = useState(null);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [stockLines, setStockLines] = useState([]);
  const [productPickerVisible, setProductPickerVisible] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedExpense, setSavedExpense] = useState(null);

  const today = isoDay(new Date());
  const isToday = expenseDate === today;

  // Catalogue complet (le mobile demandait page_size 300, plafonné à 100 par le serveur).
  useEffect(() => {
    let cancelled = false;
    setLoadingCatalog(true);
    listAllInventoryProducts({ shop_id: activeShopId })
      .then((rows) => {
        if (cancelled) return;
        setCatalog(rows);
        setCatalogErr(null);
      })
      .catch((e) => {
        if (cancelled) return;
        setCatalogErr(e?.message || 'Catalogue indisponible.');
        setCatalog([]);
      })
      .finally(() => !cancelled && setLoadingCatalog(false));
    return () => {
      cancelled = true;
    };
  }, [activeShopId]);

  // Suggestions de bénéficiaires pendant la saisie du fournisseur.
  useEffect(() => {
    let cancelled = false;
    const query = supplierName.trim();
    if (!query) {
      setBeneficiaryMatches([]);
      return undefined;
    }
    const timer = window.setTimeout(async () => {
      try {
        const json = await listBeneficiaries({ page_size: 8, search: query });
        if (!cancelled) setBeneficiaryMatches(extractPagedResults(json).results);
      } catch {
        if (!cancelled) setBeneficiaryMatches([]);
      }
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [supplierName]);

  const stockables = useMemo(() => catalog.filter((p) => p.is_stockable), [catalog]);

  const parsedQty = 1;
  const parsedUnitPrice = parseFloat(String(unitPrice).replace(',', '.')) || 0;
  const trimmedSupplierName = supplierName.trim();

  const parsedStockLines = useMemo(
    () =>
      stockLines.map((line) => ({
        ...line,
        parsedQty: parseFloat(String(line.qty).replace(',', '.')) || 0,
        parsedUnitCost: parseFloat(String(line.unitCost).replace(',', '.')) || 0,
      })),
    [stockLines]
  );
  const stockTotal = useMemo(() => parsedStockLines.reduce((sum, l) => sum + l.parsedQty * l.parsedUnitCost, 0), [parsedStockLines]);
  const total = type === 'stock' ? stockTotal : parsedUnitPrice;

  const exactBeneficiary = useMemo(
    () => beneficiaryMatches.find((item) => String(item.name || '').trim().toLowerCase() === trimmedSupplierName.toLowerCase()) || null,
    [beneficiaryMatches, trimmedSupplierName]
  );
  const designation = label.trim();
  const impact = useMemo(() => buildImpactText(type, paymentStatus, deliveryStatus), [deliveryStatus, paymentStatus, type]);

  const canSave =
    type === 'stock'
      ? parsedStockLines.length > 0 && parsedStockLines.every((l) => l.parsedQty > 0 && l.parsedUnitCost > 0)
      : Boolean(designation) && parsedUnitPrice > 0;

  /* ── Lignes de stock ── */
  const addOrIncrement = useCallback((product) => {
    setStockLines((prev) => {
      const existing = prev.find((l) => l.productId === product.id);
      if (!existing) return [...prev, makeLine(product)];
      return prev.map((l) => (l.id === existing.id ? { ...l, qty: String((parseFloat(l.qty) || 0) + 1) } : l));
    });
  }, []);

  const toggleProduct = useCallback((product) => {
    setStockLines((prev) => {
      const existing = prev.find((l) => l.productId === product.id);
      return existing ? prev.filter((l) => l.id !== existing.id) : [...prev, makeLine(product)];
    });
  }, []);

  const decrementProduct = useCallback((product) => {
    setStockLines((prev) => {
      const existing = prev.find((l) => l.productId === product.id);
      if (!existing) return prev;
      const nextQty = (parseFloat(existing.qty) || 0) - 1;
      if (nextQty <= 0) return prev.filter((l) => l.id !== existing.id);
      return prev.map((l) => (l.id === existing.id ? { ...l, qty: String(nextQty) } : l));
    });
  }, []);

  const updateStockLine = (id, field, value) => setStockLines((prev) => prev.map((l) => (l.id === id ? { ...l, [field]: value } : l)));
  const removeStockLine = (id) => setStockLines((prev) => prev.filter((l) => l.id !== id));

  const resetForm = () => {
    setType('stock');
    setLabel('');
    setUnitPrice('');
    setPaymentStatus('paid');
    setPaymentMethod('cash');
    setDeliveryStatus('delivered');
    setSupplierName('');
    setSelectedBeneficiary(null);
    setBeneficiaryMatches([]);
    setStockLines([]);
    setProductPickerVisible(false);
  };

  async function onSave() {
    if (type === 'stock') {
      if (!parsedStockLines.length) {
        showToast({ message: 'Choisissez au moins un produit stockable pour une dépense stock.', type: 'error' });
        return;
      }
      if (parsedStockLines.some((l) => l.parsedQty <= 0 || l.parsedUnitCost <= 0)) {
        showToast({ message: "La quantité et le prix d'achat doivent être supérieurs à 0 pour chaque produit.", type: 'error' });
        return;
      }
    } else {
      if (!designation) {
        showToast({ message: 'Ajoutez une désignation claire pour cette dépense.', type: 'error' });
        return;
      }
      if (parsedUnitPrice <= 0) {
        showToast({ message: 'Le prix doit être supérieur à 0.', type: 'error' });
        return;
      }
    }

    const expenseType = type === 'stock' ? 'stock' : 'misc';
    const shouldRecordPayment = paymentStatus === 'paid';
    const body = {
      supplier_name: selectedBeneficiary?.name || exactBeneficiary?.name || trimmedSupplierName,
      expense_type: expenseType,
      payment_status: 'unpaid',
      expense_date: expenseDate,
      payment_method: paymentStatus === 'paid' ? paymentMethod || '' : '',
      expense_category_id: selectedExpenseCat?.id || null,
      items: [],
    };
    if (type === 'stock') {
      body.shop_id = parsedStockLines[0]?.shopId || activeShopId;
      body.delivery_status = deliveryStatus === 'delivered' ? 'delivered' : 'not_delivered';
      body.items = parsedStockLines.map((l) => ({
        product_id: l.productId,
        designation: l.name,
        quantity: toDecimalString(l.parsedQty),
        unit_cost: toDecimalString(l.parsedUnitCost),
      }));
    } else {
      body.delivery_status = 'not_applicable';
      body.shop_id = activeShopId;
      body.items = [
        { product_id: null, designation, quantity: toDecimalString(parsedQty), unit_cost: toDecimalString(parsedUnitPrice) },
      ];
    }

    setSaving(true);
    try {
      const json = await createExpense(body);
      let expense = json?.data ?? json;
      if (shouldRecordPayment && Number(expense.total_amount) > 0) {
        const payJson = await payExpense(expense.id, {
          amount: toDecimalString(expense.total_amount),
          method: paymentMethod || 'cash',
          reference: '',
        });
        expense = payJson?.data ?? payJson;
      }
      resetForm();
      setSavedExpense(expense);
    } catch (e) {
      showToast({ message: e?.message || 'Erreur réseau.', type: 'error' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <PageHeader title="Nouvelle dépense" subtitle="Stock ou divers, sans mélange de types dans une même dépense." backTo="/expenses" />

      <div className="grid lg:grid-cols-[minmax(0,1fr)_340px] gap-4 items-start">
        <div className="flex flex-col gap-4 min-w-0">
          <SectionCard title="Type de dépense" subtitle="Choisissez si la dépense concerne l'achat de marchandises ou une charge diverse.">
            <div className="grid sm:grid-cols-2 gap-3">
              {TYPE_OPTIONS.map((option) => {
                const active = type === option.key;
                return (
                  <button
                    key={option.key}
                    type="button"
                    onClick={() => {
                      setType(option.key);
                      if (option.key === 'divers') setStockLines([]);
                      else setDeliveryStatus('delivered');
                    }}
                    className={`rounded-xl border-2 p-3 text-left cursor-pointer transition ${active ? 'border-emerald bg-success-bg/40' : 'border-border bg-white hover:bg-neutral-bg-soft'}`}
                  >
                    <span className={`size-9 rounded-xl inline-flex items-center justify-center text-lg ${active ? 'bg-emerald' : 'bg-success-bg'}`} aria-hidden>
                      {option.icon}
                    </span>
                    <p className="text-sm font-semibold text-navy mt-2">{option.title}</p>
                    <p className="text-xs text-muted mt-0.5">{option.subtitle}</p>
                  </button>
                );
              })}
            </div>
          </SectionCard>

          {type === 'stock' ? (
            <SectionCard title="Produits du stock" subtitle="Ajoutez un ou plusieurs produits, comme au niveau des ventes.">
              {stockLines.length > 0 ? (
                <div className="overflow-x-auto -mx-1 px-1">
                  <table className="w-full text-sm min-w-[480px]">
                    <thead>
                      <tr className="text-xs text-muted">
                        <th className="text-left font-semibold pb-2">Désignation</th>
                        <th className="text-right font-semibold pb-2 w-20">Qté</th>
                        <th className="text-right font-semibold pb-2 w-36">PU achat</th>
                        <th className="text-right font-semibold pb-2 w-32">Total</th>
                        <th className="w-8" />
                      </tr>
                    </thead>
                    <tbody>
                      {parsedStockLines.map((line) => (
                        <tr key={line.id} className="border-t border-border">
                          <td className="py-2 pr-2">
                            <p className="text-navy font-medium truncate max-w-56">{line.name}</p>
                            {line.barcode ? <p className="text-[11px] text-muted">▥ {line.barcode}</p> : null}
                          </td>
                          <td className="py-2 pl-2">
                            <input
                              className={`${INPUT} text-right`}
                              inputMode="decimal"
                              value={line.qty}
                              onFocus={(e) => e.target.select()}
                              onChange={(e) => updateStockLine(line.id, 'qty', sanitizeDecimal(e.target.value))}
                            />
                          </td>
                          <td className="py-2 pl-2">
                            <AmountInput value={line.unitCost} onChange={(v) => updateStockLine(line.id, 'unitCost', sanitizeDecimal(v))} />
                          </td>
                          <td className="py-2 pl-2 text-right font-semibold text-navy whitespace-nowrap">
                            {line.parsedQty * line.parsedUnitCost > 0 ? formatGnf(line.parsedQty * line.parsedUnitCost) : '—'}
                          </td>
                          <td className="py-2 pl-2 text-right">
                            <button type="button" onClick={() => removeStockLine(line.id)} className="text-danger cursor-pointer" aria-label={`Retirer ${line.name}`}>
                              🗑
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="text-center py-6">
                  <p className="text-3xl" aria-hidden>
                    📦
                  </p>
                  <p className="text-sm font-semibold text-navy mt-1">Aucun produit sélectionné</p>
                  <p className="text-xs text-muted">Cliquez ci-dessous pour choisir un ou plusieurs produits.</p>
                </div>
              )}
              <AppButton
                label={stockLines.length > 0 ? 'Ajouter un autre produit' : 'Rechercher un produit'}
                icon={<span aria-hidden>{stockLines.length > 0 ? '＋' : '🔍'}</span>}
                className="w-full mt-3"
                onPress={() => setProductPickerVisible(true)}
              />
              <div className="flex items-center justify-between mt-3 rounded-xl bg-navy text-white px-4 py-3">
                <span className="text-sm">Montant total</span>
                <span className="text-lg font-bold">{formatGnf(total)}</span>
              </div>
            </SectionCard>
          ) : (
            <SectionCard title="Ligne de dépense divers" subtitle="Renseignez une charge hors stock comme transport, loyer ou électricité.">
              <div className="flex flex-col gap-4">
                <label className="block">
                  <span className="block text-xs font-semibold text-navy mb-1.5">Désignation</span>
                  <input className={INPUT} value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Ex: Transport" />
                </label>
                <div>
                  <span className="block text-xs font-semibold text-navy mb-1.5">Prix (GNF)</span>
                  <AmountInput value={unitPrice} onChange={(v) => setUnitPrice(sanitizeDecimal(v))} />
                </div>
                <div className="rounded-xl border border-border overflow-hidden">
                  <div className="flex text-xs text-muted bg-neutral-bg px-3 py-2">
                    <span className="flex-1">Désignation</span>
                    <span>Montant</span>
                  </div>
                  <div className="flex px-3 py-2.5 text-sm">
                    <span className="flex-1 text-navy truncate">{designation || '—'}</span>
                    <span className="font-semibold text-navy">{total > 0 ? formatGnf(total) : '—'}</span>
                  </div>
                </div>
                <div className="flex items-center justify-between rounded-xl bg-navy text-white px-4 py-3">
                  <span className="text-sm">Montant total</span>
                  <span className="text-lg font-bold">{formatGnf(total)}</span>
                </div>
              </div>
            </SectionCard>
          )}

          <SectionCard title="Date de la dépense" subtitle="Par défaut : aujourd'hui. Modifiez pour antidater une dépense passée.">
            <div className="flex flex-wrap items-center gap-3">
              <input
                type="date"
                className={`${INPUT} sm:max-w-56`}
                max={today}
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value || today)}
              />
              <div className="min-w-0">
                <p className={`text-sm font-semibold ${isToday ? 'text-emerald' : 'text-navy'} first-letter:uppercase`}>
                  {isToday ? "Aujourd'hui" : fmtDateFr(expenseDate)}
                </p>
                {!isToday ? <p className="text-xs text-[#D97706]">◷ Date antidatée</p> : null}
              </div>
              {!isToday ? (
                <button type="button" onClick={() => setExpenseDate(today)} className="text-xs font-semibold text-emerald cursor-pointer">
                  ↺ Revenir à aujourd'hui
                </button>
              ) : null}
            </div>
          </SectionCard>

          <SectionCard title="Partenaire / fournisseur" subtitle="Optionnel. S'il n'existe pas, il peut être créé pour suivre les dettes fournisseurs.">
            <label className="block">
              <span className="block text-xs font-semibold text-navy mb-1.5">Fournisseur</span>
              <input
                className={INPUT}
                value={supplierName}
                placeholder="Ex: Fanta"
                onChange={(e) => {
                  const value = e.target.value;
                  setSupplierName(value);
                  if (selectedBeneficiary && value.trim() !== String(selectedBeneficiary.name || '').trim()) setSelectedBeneficiary(null);
                }}
              />
            </label>
            {selectedBeneficiary ? (
              <div className="mt-2 flex items-center gap-3 rounded-xl bg-success-bg/50 border border-[#86EFAC] px-3 py-2">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-navy">{selectedBeneficiary.name}</p>
                  <p className="text-xs text-muted">
                    {selectedBeneficiary.phone || 'Bénéficiaire connu'} • Solde {formatGnf(selectedBeneficiary.balance || 0)}
                  </p>
                </div>
                <button
                  type="button"
                  className="text-xs font-semibold text-danger cursor-pointer"
                  onClick={() => {
                    setSelectedBeneficiary(null);
                    setSupplierName('');
                  }}
                >
                  Retirer
                </button>
              </div>
            ) : null}
            {beneficiaryMatches.length && !selectedBeneficiary ? (
              <ul className="mt-2 rounded-xl border border-border divide-y divide-border overflow-hidden">
                {beneficiaryMatches.map((item) => (
                  <li key={String(item.id)}>
                    <button
                      type="button"
                      className="w-full flex items-center justify-between gap-3 px-3 py-2 text-left hover:bg-neutral-bg-soft cursor-pointer"
                      onClick={() => {
                        setSelectedBeneficiary(item);
                        setSupplierName(item.name || '');
                        setBeneficiaryMatches([]);
                      }}
                    >
                      <span className="min-w-0">
                        <span className="block text-sm font-medium text-navy truncate">{item.name}</span>
                        {item.phone ? <span className="block text-xs text-muted">{item.phone}</span> : null}
                      </span>
                      <span className="text-xs text-muted whitespace-nowrap">{formatGnf(item.balance || 0)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            {!selectedBeneficiary && trimmedSupplierName && !exactBeneficiary ? (
              <button type="button" onClick={() => setSupplierModalVisible(true)} className="mt-2 text-sm font-semibold text-emerald cursor-pointer">
                👤＋ Créer ce fournisseur
              </button>
            ) : (
              <p className="text-xs text-muted mt-2">
                {type === 'stock'
                  ? 'Le fournisseur aide à suivre les dettes sur les achats de stock.'
                  : 'Le fournisseur ou prestataire reste facultatif pour une dépense diverse.'}
              </p>
            )}
          </SectionCard>

          <SectionCard title="Catégorie de dépense" subtitle="Classez vos dépenses pour un meilleur suivi.">
            <button
              type="button"
              onClick={() => setExpCatPickerVisible(true)}
              className="w-full flex items-center gap-2 rounded-xl border border-border px-3 py-2.5 text-sm text-left cursor-pointer hover:bg-neutral-bg-soft"
            >
              {selectedExpenseCat ? (
                <span className="flex-1 flex items-center gap-2 text-navy font-medium">
                  <span className="size-3.5 rounded-full" style={{ backgroundColor: selectedExpenseCat.color || '#475569' }} />
                  {iconEmoji(selectedExpenseCat.icon)} {selectedExpenseCat.name}
                </span>
              ) : (
                <span className="flex-1 text-muted">Sélectionner une catégorie (optionnel)</span>
              )}
              <span className="text-muted">›</span>
            </button>
            {selectedExpenseCat ? (
              <button type="button" onClick={() => setSelectedExpenseCat(null)} className="mt-2 text-xs text-muted cursor-pointer">
                ✕ Retirer la catégorie
              </button>
            ) : null}
          </SectionCard>
        </div>

        <div className="flex flex-col gap-4 lg:sticky lg:top-4">
          <SectionCard title="Statuts" subtitle="Le paiement et la livraison pilotent l'impact financier et stock.">
            <div className="flex flex-col gap-4">
              <div>
                <p className="text-xs font-semibold text-navy mb-1.5">Paiement</p>
                <div className="flex gap-2">
                  <ChoiceChip active={paymentStatus === 'paid'} icon="✓" label="Payé" onClick={() => setPaymentStatus('paid')} />
                  <ChoiceChip active={paymentStatus === 'unpaid'} icon="◷" label="Non payé" tone="danger" onClick={() => setPaymentStatus('unpaid')} />
                </div>
              </div>
              {paymentStatus === 'paid' ? (
                <PaymentMethodPicker value={paymentMethod} onChange={setPaymentMethod} label="Moyen de paiement utilisé" />
              ) : null}
              {type === 'stock' ? (
                <div>
                  <p className="text-xs font-semibold text-navy mb-1.5">Livraison</p>
                  <div className="flex gap-2">
                    <ChoiceChip active={deliveryStatus === 'delivered'} icon="🚚" label="Livré" onClick={() => setDeliveryStatus('delivered')} />
                    <ChoiceChip
                      active={deliveryStatus === 'not_delivered'}
                      icon="🚚"
                      label="Non livré"
                      tone="danger"
                      onClick={() => setDeliveryStatus('not_delivered')}
                    />
                  </div>
                </div>
              ) : (
                <p className="text-xs text-navy bg-neutral-bg rounded-xl px-3 py-2.5">
                  ⓘ Les dépenses diverses n'ont pas de statut de livraison et n'impactent jamais le stock.
                </p>
              )}
            </div>
          </SectionCard>

          <SectionCard title={impact.title} subtitle="Règles de gestion appliquées lors de l'enregistrement.">
            <ul className="flex flex-col gap-2">
              {impact.lines.map((line) => (
                <li key={line} className="flex items-start gap-2 text-sm text-navy">
                  <span className="text-emerald" aria-hidden>
                    ✓
                  </span>
                  {line}
                </li>
              ))}
            </ul>
          </SectionCard>

          <AppButton
            label={saving ? 'Enregistrement…' : 'Enregistrer la dépense'}
            size="lg"
            className="w-full"
            disabled={!canSave}
            loading={saving}
            onPress={onSave}
          />
        </div>
      </div>

      <StockProductPicker
        visible={productPickerVisible}
        onClose={() => setProductPickerVisible(false)}
        stockables={stockables}
        loading={loadingCatalog}
        error={catalogErr}
        stockLines={stockLines}
        onToggle={toggleProduct}
        onIncrement={addOrIncrement}
        onDecrement={decrementProduct}
        onAddByBarcode={addOrIncrement}
      />

      {supplierModalVisible ? (
        <SupplierCreateModal
          initialName={trimmedSupplierName}
          showToast={showToast}
          onClose={() => setSupplierModalVisible(false)}
          onCreated={(created) => {
            setSelectedBeneficiary(created);
            setSupplierName(created?.name || '');
            setBeneficiaryMatches([]);
            setSupplierModalVisible(false);
          }}
        />
      ) : null}

      {expCatPickerVisible ? (
        <ExpenseCategoryPickerModal
          selected={selectedExpenseCat}
          showToast={showToast}
          onClose={() => setExpCatPickerVisible(false)}
          onSelect={(cat) => {
            setSelectedExpenseCat(cat);
            setExpCatPickerVisible(false);
          }}
        />
      ) : null}

      <AppModal visible={Boolean(savedExpense)} onClose={() => setSavedExpense(null)} title="Dépense enregistrée">
        <p className="text-sm text-muted">La sortie d'argent a été enregistrée conformément au statut choisi.</p>
        <div className="flex gap-2 mt-5">
          <AppButton label="Nouvelle dépense" variant="ghost" className="flex-1" onPress={() => setSavedExpense(null)} />
          <AppButton
            label="Voir le détail"
            className="flex-1"
            onPress={() => navigate(expenseDetailPath(savedExpense.id), { replace: true })}
          />
        </div>
      </AppModal>

      <AppToast {...toast} />
    </>
  );
}

export { NewExpense as NewExpenseScreen };
