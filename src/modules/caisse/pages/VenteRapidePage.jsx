/**
 * « Nouvelle vente » — la caisse (koumi-pay/src/screens/VenteRapideScreen.js).
 *
 * Une seule requête : `POST /sales/` avec `payment` et `document` — le serveur
 * crée vente + paiement + document dans la même transaction. `payment.amount`
 * est omis pour une vente normale (le serveur solde son propre total) ;
 * acompte saisi pour une vente à crédit ; rien pour un proforma.
 *
 * Impression thermique Bluetooth comme sur le mobile (Web Bluetooth) : reçu
 * imprimé automatiquement si activé dans Paramètres › Imprimantes, bon de
 * cuisine pour un restaurant. « Voir / imprimer le reçu » ouvre l'aperçu serveur.
 *
 * Paramètres d'URL (équivalents des paramètres de navigation mobile) :
 * `?openScanner=1` ouvre le sélecteur caméra allumée, `?reserveRoom=1` ajoute une chambre
 * à choisir, `?reserveProductId=<id>` ajoute cette chambre et ouvre le séjour.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ApiError, extractPagedResults } from '../../../api/client';
import { ModulePage, PageHeader } from '../../../components/layout/ModulePage';
import { AppModal } from '../../../components/ui';
import { useAuth } from '../../../contexts/AuthContext';
import { formatGnf } from '../../../utils/money';
import { createSale, getVoiceSaleStatus, listAllInventoryProducts, listCustomers, openDocumentPreview } from '../api';
import { loadCatalogCache, saveCatalogCache } from '../catalogCache';
import {
  DOC_CHOICES,
  PAYMENT_METHODS,
  SALE_TYPES,
  createBlankLine,
  isHotelSector,
  parseAmount,
  toDecimalString,
} from '../helpers';
import { loadInvoiceTemplateFields } from '../invoiceTemplate';
import { computeSaleTotals } from '../saleTotals';
import { CustomerCreateModal } from '../components/CustomerCreateModal';
import { AmountField, FieldLabel, INPUT_CLASS, SectionCard } from '../components/fields';
import { OffstockLineCard, ServiceLineCard } from '../components/LineCards';
import { ServicePickerModal } from '../components/ServicePickerModal';
import { StayPeriodPicker } from '../components/StayPeriodPicker';
import { StockPickerModal } from '../components/StockPickerModal';
import { VoiceSaleAssistant } from '../components/VoiceSaleAssistant';
import { ETAT } from '../voiceSale';
import { usePrinter } from '../../printer/PrinterContext';
import {
  buildKitchenRequest,
  decodeEscposBase64,
  loadPrinterPrefs,
  triggerAutoKitchenPrint,
  triggerAutoReceiptPrint,
} from '../../printer/thermalPrinter';
import { isRestaurantSector } from '../../restaurant/utils';

function ChipGroup({ items, value, onChange, size = 'md' }) {
  return (
    <div className={`grid gap-2 ${items.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
      {items.map((item) => {
        const active = value === item.value;
        return (
          <button
            key={String(item.value)}
            type="button"
            onClick={() => onChange(item.value)}
            className={`flex flex-col items-center justify-center gap-0.5 rounded-xl border px-2 cursor-pointer ${
              size === 'sm' ? 'py-2' : 'py-2.5'
            } ${active ? 'bg-navy border-navy text-white' : 'bg-white border-border text-navy hover:bg-light-gray'}`}
          >
            <span className="text-[13px] font-semibold">
              {item.icon ? `${item.icon} ` : ''}
              {item.label}
            </span>
            {item.hint && size !== 'sm' ? (
              <span className={`text-[11px] ${active ? 'text-white/70' : 'text-muted'}`}>{item.hint}</span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

function PaymentMethodPicker({ value, onChange }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {PAYMENT_METHODS.map((m) => {
        const active = value === m.key;
        return (
          <button
            key={m.key}
            type="button"
            onClick={() => onChange(m.key)}
            className="flex items-center gap-2 rounded-xl border px-3 py-2.5 text-[13px] font-medium cursor-pointer text-left"
            style={
              active
                ? { backgroundColor: m.color, borderColor: m.color, color: '#fff' }
                : { backgroundColor: '#fff', borderColor: '#E2E8F0', color: '#64748B' }
            }
          >
            <span>{m.icon}</span>
            <span className="truncate">{m.label}</span>
          </button>
        );
      })}
    </div>
  );
}

function SummaryRow({ label, value, className = '' }) {
  return (
    <div className={`flex items-center justify-between py-1.5 text-sm ${className}`}>
      <span>{label}</span>
      <span className="font-semibold">{value}</span>
    </div>
  );
}

/** Avertissement d'une ligne remplie par l'assistant vocal (orange / rouge). */
function VoiceHint({ line }) {
  if (!line.voice || line.voice.etat === ETAT.OK || !line.voice.raisons?.length) return null;
  return (
    <p className={`text-[11px] ${line.voice.etat === ETAT.MANQUANT ? 'text-[#B91C1C]' : 'text-[#B45309]'}`}>
      {line.voice.raisons.join(' · ')}
    </p>
  );
}

function VenteRapide({ shop }) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { sellerProfile } = useAuth();
  const activeShopId = shop.id;
  const hotelMode = isHotelSector(shop?.sector) || isHotelSector(sellerProfile?.activity_sector);
  // Impression thermique Bluetooth (koumi-pay PrinterContext) : reçu sur la
  // caisse, bon de cuisine sur l'imprimante Cuisine d'un restaurant.
  const kitchenEnabled = isRestaurantSector(shop);
  const { isReady, print, ensureConnected, printers } = usePrinter();
  const printedSaleIds = useRef(new Set());

  const [products, setProducts] = useState([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [catalogProgress, setCatalogProgress] = useState(null);
  const [lines, setLines] = useState([]);
  const [discount, setDiscount] = useState('0');
  const [vatRate, setVatRate] = useState('0');
  const [saleType, setSaleType] = useState('normal');
  const [docKind, setDocKind] = useState('receipt');
  const [observations, setObservations] = useState('');
  const [clientName, setClientName] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [customerMatches, setCustomerMatches] = useState([]);
  const [paid, setPaid] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [submitting, setSubmitting] = useState(false);
  const [customerModalVisible, setCustomerModalVisible] = useState(false);
  // ── Assistant vocal de vente (koumi-pay, cahier du 2 déc. 2026) ──────────
  // Le bouton n'apparaît que si le serveur peut réellement répondre : sans
  // clé, ou coupé au back-office, il échouerait à tous les coups.
  const [voiceAvailable, setVoiceAvailable] = useState(false);
  const [voiceVisible, setVoiceVisible] = useState(false);
  const [stockPickerVisible, setStockPickerVisible] = useState(false);
  const [stockPickerTab, setStockPickerTab] = useState('stock');
  const [pickerAutoScan, setPickerAutoScan] = useState(false);
  const [servicePickerLineId, setServicePickerLineId] = useState(null);
  const [stayPickerLineId, setStayPickerLineId] = useState(null);
  // { title, message } — équivalent de showAlert
  const [alert, setAlert] = useState(null);
  // { sale, doc } — fenêtre « Succès » après la vente
  const [success, setSuccess] = useState(null);
  // { message, lineId } — chevauchement de séjour (room_conflict)
  const [roomConflict, setRoomConflict] = useState(null);
  const [previewError, setPreviewError] = useState('');
  const reserveConsumed = useRef(false);

  function openStockPicker(tab = 'stock', { scan = false } = {}) {
    setPickerAutoScan(scan);
    setStockPickerTab(tab);
    setStockPickerVisible(true);
  }

  const loadProducts = useCallback(async () => {
    const cached = loadCatalogCache(activeShopId);
    const hasCache = Boolean(cached?.length);
    if (hasCache) {
      setProducts((prev) => (prev.length ? prev : cached));
      setLoadingProducts(false);
    } else {
      setLoadingProducts(true);
    }
    try {
      const results = await listAllInventoryProducts(activeShopId ? { shop_id: activeShopId } : {}, {
        onPage: (partial, { loaded, total }) => {
          if (!hasCache) {
            setProducts(partial);
            setLoadingProducts(false);
          }
          setCatalogProgress(loaded < total ? { loaded, total } : null);
        },
      });
      setProducts(results);
      saveCatalogCache(activeShopId, results);
    } catch {
      if (!hasCache) setProducts([]);
    } finally {
      setCatalogProgress(null);
      setLoadingProducts(false);
    }
  }, [activeShopId]);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  const registerScannedProduct = useCallback((product) => {
    if (!product?.id) return;
    setProducts((prev) => (prev.some((p) => String(p.id) === String(product.id)) ? prev : [...prev, product]));
  }, []);

  // Paramètres d'URL : scanner / réservation de chambre (onglet Hôtel).
  useEffect(() => {
    if (reserveConsumed.current) return;
    const openScanner = searchParams.get('openScanner');
    const reserveRoom = searchParams.get('reserveRoom');
    const reserveProductId = searchParams.get('reserveProductId');
    if (!openScanner && !reserveRoom && !reserveProductId) return;
    if (reserveProductId && loadingProducts) return; // attendre le catalogue
    reserveConsumed.current = true;
    if (openScanner) openStockPicker('stock', { scan: true });
    if (reserveProductId || reserveRoom) {
      const room = reserveProductId ? products.find((p) => String(p.id) === String(reserveProductId)) : null;
      const line = createBlankLine('service');
      if (room) {
        line.productId = room.id;
        line.shopId = room.shop_id;
        line.label = room.name || '';
        line.unitPrice = String(room.price ?? '0');
        line.barcode = room.barcode || '';
      }
      setLines((prev) => [...prev, line]);
      if (room) setStayPickerLineId(line.id);
      else setServicePickerLineId(line.id);
    }
    setSearchParams({}, { replace: true });
  }, [searchParams, loadingProducts, products, setSearchParams]);

  useEffect(() => {
    let cancelled = false;
    const query = clientName.trim();
    if (!query) {
      setCustomerMatches([]);
      return () => {
        cancelled = true;
      };
    }
    const id = setTimeout(async () => {
      try {
        const json = await listCustomers({ page_size: 8, search: query });
        const { results } = extractPagedResults(json);
        if (!cancelled) setCustomerMatches(results);
      } catch {
        if (!cancelled) setCustomerMatches([]);
      }
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(id);
    };
  }, [clientName]);

  // Dérivés
  const stockLines = useMemo(() => lines.filter((l) => l.entryType === 'stock'), [lines]);
  const otherLines = useMemo(() => lines.filter((l) => l.entryType !== 'stock'), [lines]);

  const stockInitialSelections = useMemo(() => {
    const sel = {};
    lines.forEach((l) => {
      if (l.productId && (l.entryType === 'stock' || (l.entryType === 'service' && l.serviceMode === 'catalog'))) {
        sel[l.productId] = parseAmount(l.qty) || 1;
      }
    });
    return sel;
  }, [stockPickerVisible]); // eslint-disable-line react-hooks/exhaustive-deps

  const parsedLines = useMemo(
    () =>
      lines
        .map((line) => {
          const isServiceManual = line.entryType === 'service' && line.serviceMode === 'manual';
          const isService = line.entryType === 'service';
          const rawQty = parseAmount(line.qty);
          const qty = isService ? (rawQty > 0 ? rawQty : 1) : rawQty;
          const unitPrice = parseAmount(line.unitPrice);
          const unitCost = line.entryType === 'service' ? null : parseAmount(line.unitCost);
          const label = String(line.label || '').trim();
          const hasCatalogProduct = Boolean(line.productId);
          const isValid =
            line.entryType === 'offstock'
              ? label.length > 0 && qty > 0 && unitPrice >= 0
              : isServiceManual
                ? label.length > 0 && unitPrice >= 0
                : hasCatalogProduct && qty > 0 && unitPrice >= 0;
          return { ...line, label, qty, unitPrice, unitCost, isValid };
        })
        .filter((l) => l.isValid),
    [lines]
  );

  const stayPickerLine = useMemo(() => lines.find((l) => l.id === stayPickerLineId) || null, [lines, stayPickerLineId]);

  useEffect(() => {
    let cancelled = false;
    getVoiceSaleStatus()
      .then((status) => {
        if (!cancelled) setVoiceAvailable(Boolean(status?.available));
      })
      .catch(() => {
        // Serveur ancien, hors ligne, route absente : pas de micro. La vente
        // à la main n'est jamais touchée.
        if (!cancelled) setVoiceAvailable(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  /**
   * Lignes dictées qui ne passeraient pas telles quelles : écartées par le
   * filtre de validité, sans prix, ou fiche pas encore choisie parmi
   * plusieurs. R8 et R12 : une seule suffit à bloquer « Créer la vente » —
   * aucune ligne dictée ne disparaît en silence.
   */
  const voiceIncomplete = useMemo(
    () =>
      lines.filter(
        (l) =>
          l.voice &&
          (l.voice.etat === ETAT.MANQUANT ||
            !parsedLines.some((pl) => pl.id === l.id) ||
            String(l.unitPrice ?? '').trim() === '' ||
            String(l.qty ?? '').trim() === '' ||
            (l.voice.choix?.length > 1 && !l.productId))
      ),
    [lines, parsedLines]
  );
  const voiceBlocking = voiceIncomplete.length > 0;

  const handleVoiceApply = useCallback(({ lignes, comprehension }) => {
    if (!lignes?.length) return;
    setLines(lignes);

    // R11 : le devis ne sort pas de stock — c'est ce que « proforma » veut dire ici.
    const doc = comprehension?.document || 'vente';
    if (doc === 'devis') {
      setSaleType('proforma');
      setDocKind('invoice');
    } else {
      setSaleType('normal');
      setDocKind(doc === 'facture' ? 'invoice' : 'receipt');
    }

    if (comprehension?.client) {
      setClientName(comprehension.client);
      setSelectedCustomer(null);
    }

    // `discount` est un **montant** : une remise en pourcent se convertit
    // sur le sous-total des lignes dictées.
    const remise = comprehension?.remise;
    if (remise?.type === 'montant') {
      setDiscount(String(Math.round(remise.valeur)));
    } else if (remise?.type === 'pourcent') {
      const sousTotal = lignes.reduce((somme, l) => somme + parseAmount(l.qty) * parseAmount(l.unitPrice), 0);
      setDiscount(String(Math.round((sousTotal * remise.valeur) / 100)));
    }

    if (comprehension?.tva != null) setVatRate(String(comprehension.tva));

    // Le moyen de paiement dit en clair est ramené aux choix de l'écran ;
    // rien ne change quand aucun ne correspond.
    const dit = String(comprehension?.paiement || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
    if (dit) {
      if (/espece|cash|liquide/.test(dit)) setPaymentMethod('cash');
      else if (/money|momo|orange|mtn|wave|electronique|mobile/.test(dit)) setPaymentMethod('mobile_money');
      else if (/virement|banque|bank/.test(dit)) setPaymentMethod('bank_transfer');
    }
  }, []);

  const totals = useMemo(
    () => computeSaleTotals(parsedLines, parseAmount(discount), parseAmount(vatRate)),
    [parsedLines, discount, vatRate]
  );

  const paidNum = parseAmount(paid);
  const remaining = Math.max(0, totals.totalTtc - paidNum);
  const trimmedClientName = clientName.trim();
  const hasExactCustomerMatch = useMemo(
    () => customerMatches.some((c) => String(c.name || '').trim().toLowerCase() === trimmedClientName.toLowerCase()),
    [customerMatches, trimmedClientName]
  );

  // Handlers
  function handleStockPickerConfirm(result) {
    setLines((prev) => {
      const existing = {};
      prev.forEach((l) => {
        if (l.productId && (l.entryType === 'stock' || (l.entryType === 'service' && l.serviceMode === 'catalog'))) {
          existing[String(l.productId)] = l;
        }
      });
      const newStockLines = [];
      const newServiceLines = [];
      Object.values(result).forEach(({ qty, product }) => {
        const kept = existing[String(product.id)];
        if (kept) {
          (product.is_stockable ? newStockLines : newServiceLines).push({ ...kept, qty: String(qty) });
          return;
        }
        const finalPrice = String(product.price ?? '0');
        if (product.is_stockable) {
          newStockLines.push({
            ...createBlankLine('stock'),
            productId: product.id,
            shopId: product.shop_id,
            label: product.name,
            qty: String(qty),
            unitPrice: finalPrice,
            unitCost: String(product.cost_price ?? '0'),
            barcode: product.barcode || '',
          });
        } else {
          newServiceLines.push({
            ...createBlankLine('service'),
            serviceMode: 'catalog',
            productId: product.id,
            shopId: product.shop_id,
            label: product.name,
            qty: String(qty),
            unitPrice: finalPrice,
            barcode: product.barcode || '',
          });
        }
      });
      const others = prev.filter(
        (l) => l.entryType !== 'stock' && !(l.entryType === 'service' && l.serviceMode === 'catalog')
      );
      return [...newStockLines, ...newServiceLines, ...others];
    });
    setStockPickerVisible(false);
  }

  function handleStockPickerAddManualService() {
    setStockPickerVisible(false);
    setLines((prev) => [...prev, { ...createBlankLine('service'), serviceMode: 'manual' }]);
  }

  const updateLine = useCallback((id, field, value) => {
    // Une ligne dictée que le vendeur corrige n'est plus « à vérifier » :
    // son avertissement s'efface (le blocage, lui, relit les valeurs).
    setLines((prev) =>
      prev.map((l) =>
        l.id === id ? { ...l, [field]: value, voice: l.voice ? { ...l.voice, etat: ETAT.OK, raisons: [] } : l.voice } : l
      )
    );
  }, []);

  const removeLine = useCallback((id) => {
    setLines((prev) => prev.filter((l) => l.id !== id));
  }, []);

  function selectServiceProduct(product) {
    const pickedLineId = servicePickerLineId;
    setLines((prev) =>
      prev.map((l) =>
        l.id === pickedLineId
          ? {
              ...l,
              productId: product.id,
              shopId: product.shop_id,
              label: product.name,
              unitPrice: String(product.price ?? '0'),
              barcode: product.barcode || '',
            }
          : l
      )
    );
    setServicePickerLineId(null);
    if (hotelMode && pickedLineId) setStayPickerLineId(pickedLineId);
  }

  function handleCustomerCreated(customer) {
    setSelectedCustomer(customer);
    setClientName(customer.name || trimmedClientName);
    setCustomerMatches([]);
    setCustomerModalVisible(false);
  }

  function resetForm() {
    setLines([]);
    setClientName('');
    setSelectedCustomer(null);
    setPaid('');
    setPaymentMethod('cash');
    setDiscount('0');
    setVatRate('0');
    setSaleType('normal');
    setDocKind('receipt');
    setObservations('');
  }

  // Reconnexion silencieuse des imprimantes dès l'ouverture de l'écran, comme
  // sur le mobile (au focus), pour que le ticket parte sans attente.
  useEffect(() => {
    const prefs = loadPrinterPrefs(activeShopId);
    if (prefs.autoPrint) ensureConnected('caisse').catch(() => {});
    if (kitchenEnabled && prefs.cuisine.autoPrint && prefs.cuisine.categories.length) {
      ensureConnected('cuisine').catch(() => {});
    }
  }, [activeShopId, kitchenEnabled, ensureConnected]);

  // Erreur d'impression : affichée dans la fenêtre « Succès » de la vente si
  // elle est encore ouverte, sinon en alerte.
  function reportPrintError(saleId, message) {
    setSuccess((prev) => {
      if (prev?.sale?.id === saleId) return { ...prev, printErrors: [...(prev.printErrors || []), message] };
      setAlert({ title: 'Impression', message: `Vente enregistrée. ${message}` });
      return prev;
    });
  }

  async function onSave() {
    if (!activeShopId) {
      setAlert({ title: 'Boutique manquante', message: 'Sélectionnez une boutique active avant de créer une vente.' });
      return;
    }
    if (!parsedLines.length) {
      setAlert({ title: 'Éléments manquants', message: 'Ajoutez au moins un produit valide.' });
      return;
    }
    if ((saleType === 'proforma' || docKind === 'invoice') && !trimmedClientName) {
      setAlert({ title: 'Client requis', message: 'Le nom du client est obligatoire pour une facture et un proforma.' });
      return;
    }
    setSubmitting(true);
    try {
      const items = parsedLines.map((line) => ({
        ...(line.productId ? { product_id: line.productId } : {}),
        quantity: toDecimalString(line.qty),
        unit_price: toDecimalString(line.unitPrice),
        ...(line.unitCost != null ? { unit_cost: toDecimalString(line.unitCost) } : {}),
        designation: line.label,
        ...(line.productId && line.stayStart && line.stayEnd
          ? { occupation_start: line.stayStart, occupation_end: line.stayEnd }
          : {}),
      }));
      const effectiveDocKind = saleType === 'proforma' ? 'proforma' : docKind;

      // normale → règlement intégral du total serveur (montant omis) ;
      // crédit → acompte saisi ; proforma → aucun paiement.
      let payment = null;
      if (saleType === 'normal') {
        payment = { method: paymentMethod || 'cash', reference: '' };
      } else if (saleType === 'credit' && paidNum > 0) {
        payment = { amount: toDecimalString(paidNum), method: paymentMethod || 'cash', reference: '' };
      }

      let templateFields = {};
      if (effectiveDocKind === 'invoice') {
        templateFields = await loadInvoiceTemplateFields(activeShopId, observations.trim());
      }
      // Préférences lues à chaque vente : un changement dans Paramètres ›
      // Imprimantes s'applique tout de suite.
      const printerPrefs = loadPrinterPrefs(activeShopId);
      const documentBody = effectiveDocKind
        ? {
            document_type: effectiveDocKind,
            ...(effectiveDocKind === 'invoice' ? { observations: observations.trim(), ...templateFields } : {}),
            // Reçu : le serveur renvoie les octets ESC/POS dans la réponse →
            // impression immédiate, sans téléchargement séparé.
            ...(effectiveDocKind === 'receipt'
              ? {
                  include_escpos: true,
                  paper_width: printerPrefs.paperWidth.replace('mm', ''),
                  charset: printerPrefs.charset,
                }
              : {}),
          }
        : null;

      // Bon de cuisine dans la même requête : seulement si une imprimante
      // Cuisine est affectée et qu'une catégorie est cochée. Une proforma
      // n'est pas une commande : rien ne part en cuisine.
      const kitchenBody =
        kitchenEnabled && saleType !== 'proforma' && printers.cuisine.savedDevice
          ? buildKitchenRequest({
              categories: printerPrefs.cuisine.categories,
              paperWidth: printerPrefs.cuisine.paperWidth,
              charset: printerPrefs.charset,
            })
          : null;

      const createRes = await createSale({
        shop_id: activeShopId,
        customer_name: selectedCustomer?.name || trimmedClientName,
        sale_type: saleType,
        discount_amount: toDecimalString(parseAmount(discount)),
        tax_amount: toDecimalString(totals.vatAmt),
        items,
        ...(payment ? { payment } : {}),
        ...(documentBody ? { document: documentBody } : {}),
        ...(kitchenBody ? { kitchen: kitchenBody } : {}),
      });
      const newSale = createRes?.data ?? createRes;
      const createdDoc = documentBody ? newSale.document || null : null;
      setSuccess({ sale: newSale, doc: createdDoc, docError: newSale.document_error || '' });

      // ── Impression automatique du reçu thermique (sans attendre) ──────────
      if (effectiveDocKind === 'receipt' && newSale?.id && !printedSaleIds.current.has(newSale.id)) {
        const saleId = newSale.id;
        triggerAutoReceiptPrint(newSale, createdDoc, {
          docKind: effectiveDocKind,
          autoPrint: printerPrefs.autoPrint,
          isReady,
          print,
          ensureConnected,
          paperWidth: printerPrefs.paperWidth,
          charset: printerPrefs.charset,
        })
          .then((result) => {
            if (result?.ok) printedSaleIds.current.add(saleId);
            else if (result?.error) {
              reportPrintError(saleId, `Le reçu n'a pas pu être envoyé à l'imprimante : ${result.error}`);
            }
          })
          .catch(() => {});
      }

      // ── Impression automatique du bon de cuisine (en parallèle) ──────────
      if (kitchenBody && newSale?.id) {
        triggerAutoKitchenPrint({
          autoPrint: printerPrefs.cuisine.autoPrint,
          isReady: printers.cuisine.isReady,
          print: (bytes) => print(bytes, 'cuisine'),
          ensureConnected: () => ensureConnected('cuisine'),
          saleId: newSale.id,
          categories: printerPrefs.cuisine.categories,
          paperWidth: printerPrefs.cuisine.paperWidth,
          charset: printerPrefs.charset,
          bytes: decodeEscposBase64(newSale.kitchen_ticket?.escpos_b64),
        })
          .then((result) => {
            if (result?.error) {
              reportPrintError(newSale.id, `Le bon de cuisine n'a pas pu être envoyé : ${result.error}`);
            }
          })
          .catch(() => {});
      }
    } catch (e) {
      if (e instanceof ApiError && e.firstCode === 'room_conflict') {
        const details = e.errors?.[0]?.details || {};
        const conflictLine = lines.find((l) => String(l.productId) === String(details.product_id));
        setRoomConflict({ message: e.message, lineId: conflictLine?.id || null });
        return;
      }
      setAlert({ title: 'Echec', message: e instanceof ApiError ? e.message : 'Erreur réseau. Réessayez.' });
    } finally {
      setSubmitting(false);
    }
  }

  async function onPreview(doc) {
    setPreviewError('');
    try {
      await openDocumentPreview(doc);
    } catch (e) {
      setPreviewError(e?.message || 'Aperçu indisponible.');
    }
  }

  const showPaymentMethod = saleType !== 'proforma' && (saleType !== 'credit' || (paid && paid.trim() !== '' && paid.trim() !== '0'));
  const missingCost = stockLines.some((l) => parseAmount(l.unitCost) === 0);

  return (
    <>
      <PageHeader title="Nouvelle vente" subtitle="Produits stockables, services et hors stock" backTo="/" />

      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-5 lg:items-start">
        <div className="min-w-0">
          {voiceAvailable ? (
            <button
              type="button"
              onClick={() => setVoiceVisible(true)}
              className="w-full mb-3 flex items-center gap-3 bg-navy border-[1.5px] border-emerald rounded-2xl px-3 py-2.5 text-left cursor-pointer hover:bg-navy/90"
            >
              <span className="size-8 rounded-full bg-emerald flex items-center justify-center text-white" aria-hidden>
                🎤
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-[13px] font-semibold text-white">Dicter la vente</span>
                <span className="block text-[11px] text-[#94A3B8] truncate">Dites vos produits, l’écran se remplit</span>
              </span>
              <span className="text-[#94A3B8]" aria-hidden>
                ›
              </span>
            </button>
          ) : null}

          {/* ── Produits du stock ── */}
          <SectionCard title="Produits du stock">
            {stockLines.length > 0 ? (
              <div className="@container divide-y divide-border">
                <div className="hidden @lg:grid grid-cols-[minmax(0,2fr)_110px_120px_120px] gap-2 pb-2 text-[11px] font-semibold uppercase text-muted">
                  <span>Désignation</span>
                  <span className="text-center">Qté</span>
                  <span className="text-right">Prix.U</span>
                  <span className="text-right">Montant</span>
                </div>
                {stockLines.map((line) => {
                  const qty = parseAmount(line.qty) || 1;
                  const price = parseAmount(line.unitPrice);
                  const total = qty * price;
                  const noCost = parseAmount(line.unitCost) === 0;
                  // Codes couleur du cahier : vert trouvé, orange à vérifier, rouge manquant.
                  const voiceTint =
                    line.voice?.etat === ETAT.MANQUANT
                      ? 'bg-[#FEF2F2]'
                      : line.voice?.etat === ETAT.VERIFIER
                        ? 'bg-[#FFFBEB]'
                        : line.voice
                          ? 'bg-[#F0FDF4]'
                          : '';
                  return (
                    <div
                      key={line.id}
                      className={`grid grid-cols-[minmax(0,1fr)_auto] @lg:grid-cols-[minmax(0,2fr)_110px_120px_120px] gap-2 py-2.5 items-center ${voiceTint ? `${voiceTint} -mx-2 px-2 rounded-lg` : ''}`}
                    >
                      <div className="min-w-0">
                        <p className="text-[14px] font-medium text-navy truncate">{line.label || '—'}</p>
                        {/* Le prix d'achat est confidentiel : seul un coût manquant est signalé. */}
                        {noCost ? (
                          <p className="text-[11px] font-medium" style={{ color: '#D97706' }}>
                            ⚠️ Coût non défini
                          </p>
                        ) : line.barcode ? (
                          <p className="text-[11px] text-muted truncate">{line.barcode}</p>
                        ) : null}
                      </div>
                      <div className="flex items-center justify-center gap-1 @lg:order-none order-3">
                        <button
                          type="button"
                          onClick={() => updateLine(line.id, 'qty', String(Math.max(1, qty - 1)))}
                          className="size-7 rounded-lg bg-light-gray text-navy font-bold cursor-pointer"
                          aria-label="Moins"
                        >
                          −
                        </button>
                        <input
                          className="w-11 text-center rounded-lg border border-border py-1 text-[14px] text-navy outline-none focus:border-emerald"
                          inputMode="numeric"
                          value={line.qty}
                          onChange={(e) => updateLine(line.id, 'qty', e.target.value)}
                          onFocus={(e) => e.target.select()}
                        />
                        <button
                          type="button"
                          onClick={() => updateLine(line.id, 'qty', String(qty + 1))}
                          className="size-7 rounded-lg bg-light-gray text-navy font-bold cursor-pointer"
                          aria-label="Plus"
                        >
                          +
                        </button>
                      </div>
                      <div className="order-4 @lg:order-none">
                        <input
                          className="w-full text-right rounded-lg border border-border px-2 py-1 text-[14px] text-navy outline-none focus:border-emerald"
                          inputMode="numeric"
                          value={line.unitPrice}
                          onChange={(e) => updateLine(line.id, 'unitPrice', e.target.value)}
                          onFocus={(e) => e.target.select()}
                          aria-label="Prix unitaire"
                        />
                      </div>
                      <p className="text-right text-[14px] font-bold text-navy order-2 @lg:order-none">
                        {total > 0 ? formatGnf(total) : '—'}
                      </p>
                      {line.voice && line.voice.etat !== ETAT.OK ? (
                        <div className="col-span-full order-5 @lg:order-none">
                          <VoiceHint line={line} />
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="py-6 text-center">
                <p className="text-2xl">📦</p>
                <p className="font-semibold text-navy text-sm mt-1">Aucun produit sélectionné</p>
                <p className="text-xs text-muted mt-1">Appuyez sur le bouton ci-dessous pour choisir vos produits</p>
              </div>
            )}

            {missingCost ? (
              <div className="flex gap-2 rounded-xl border p-2.5 mt-2 text-[12px]" style={{ borderColor: '#FDE68A', backgroundColor: '#FFFBEB', color: '#92400E' }}>
                <span>⚠️</span>
                <span>
                  Un ou plusieurs produits n'ont pas de coût d'achat — le bénéfice sera inexact. Renseignez le prix d'achat
                  dans la fiche produit (Stock → produit → modifier).
                </span>
              </div>
            ) : null}

            <button
              type="button"
              onClick={() => openStockPicker('stock')}
              className="w-full mt-3 py-3 rounded-xl border-2 border-dashed border-emerald text-emerald font-semibold text-sm cursor-pointer hover:bg-success-bg"
            >
              {stockLines.length > 0 ? '✏️ Modifier la sélection' : '＋ Choisir des produits du stock'}
            </button>
          </SectionCard>

          {/* ── Services et hors stock ── */}
          {otherLines.length > 0 ? (
            <SectionCard title={hotelMode ? 'Chambres, services et hors stock' : 'Services et hors stock'}>
              {otherLines.map((line) =>
                line.entryType === 'service' ? (
                  <div key={line.id}>
                    <VoiceHint line={line} />
                    <ServiceLineCard
                      line={line}
                      canRemove
                      hotelMode={hotelMode}
                      onUpdate={(field, val) => updateLine(line.id, field, val)}
                      onRemove={() => removeLine(line.id)}
                      onPickProduct={() => (hotelMode ? setServicePickerLineId(line.id) : openStockPicker('service'))}
                      onPickStay={() => setStayPickerLineId(line.id)}
                    />
                  </div>
                ) : (
                  <OffstockLineCard
                    key={line.id}
                    line={line}
                    canRemove
                    onUpdate={(field, val) => updateLine(line.id, field, val)}
                    onRemove={() => removeLine(line.id)}
                  />
                )
              )}
            </SectionCard>
          ) : null}

          {hotelMode ? (
            <button
              type="button"
              onClick={() => {
                const line = createBlankLine('service');
                setLines((prev) => [...prev, line]);
                setServicePickerLineId(line.id);
              }}
              className="w-full mb-3 py-3.5 rounded-xl bg-navy text-white font-semibold cursor-pointer hover:bg-navy/90"
            >
              🛏️ Ajouter une chambre (séjour)
            </button>
          ) : null}
          <div className="grid grid-cols-2 gap-2 mb-4">
            <button
              type="button"
              onClick={() => openStockPicker('service')}
              className="py-2.5 rounded-xl border border-border bg-white text-navy text-[13px] font-medium cursor-pointer hover:bg-light-gray truncate px-2"
            >
              💼 Ajouter des services
            </button>
            <button
              type="button"
              onClick={() => setLines((prev) => [...prev, createBlankLine('offstock')])}
              className="py-2.5 rounded-xl border border-border bg-white text-navy text-[13px] font-medium cursor-pointer hover:bg-light-gray truncate px-2"
            >
              ✏️ Hors stock
            </button>
          </div>

          {/* ── Client ── */}
          <SectionCard title="Client">
            <input
              className={INPUT_CLASS}
              placeholder="Nom du client…"
              value={clientName}
              onChange={(e) => {
                const v = e.target.value;
                setClientName(v);
                if (selectedCustomer && v.trim() !== String(selectedCustomer.name || '').trim()) setSelectedCustomer(null);
              }}
            />
            <button
              type="button"
              onClick={() => setCustomerModalVisible(true)}
              className="mt-2 text-sm font-semibold text-emerald cursor-pointer hover:underline"
            >
              👤 Créer un client
            </button>
            {selectedCustomer ? (
              <div className="flex items-center gap-3 rounded-xl bg-success-bg border border-emerald p-3 mt-2">
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-navy truncate">{selectedCustomer.name}</p>
                  <p className="text-xs text-muted truncate">
                    {selectedCustomer.phone || 'Client de la base'} • Solde {formatGnf(selectedCustomer.balance || 0)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCustomer(null);
                    setClientName('');
                  }}
                  className="text-sm font-semibold text-danger cursor-pointer"
                >
                  Retirer
                </button>
              </div>
            ) : null}
            {customerMatches.length > 0 && !selectedCustomer ? (
              <div className="mt-2 rounded-xl border border-border divide-y divide-border overflow-hidden">
                {customerMatches.map((c) => (
                  <button
                    key={String(c.id)}
                    type="button"
                    onClick={() => {
                      setSelectedCustomer(c);
                      setClientName(c.name || '');
                      setCustomerMatches([]);
                    }}
                    className="w-full flex items-center justify-between gap-3 px-3 py-2.5 text-left cursor-pointer hover:bg-light-gray"
                  >
                    <span className="min-w-0">
                      <span className="block text-sm font-medium text-navy truncate">{c.name}</span>
                      {c.phone ? <span className="block text-xs text-muted">{c.phone}</span> : null}
                    </span>
                    <span className="text-xs text-muted whitespace-nowrap">{formatGnf(c.balance || 0)}</span>
                  </button>
                ))}
              </div>
            ) : null}
            {trimmedClientName && !selectedCustomer && !customerMatches.length ? (
              <p className="text-xs text-muted mt-2">
                {hasExactCustomerMatch
                  ? 'Choisissez un client dans la liste.'
                  : "Ce client n'existe pas encore. Utilisez « Créer un client » ci-dessus."}
              </p>
            ) : null}
            {!trimmedClientName ? (
              <p className="text-xs text-muted mt-2">Sélectionnez un client ou laissez vide pour une vente sans client.</p>
            ) : null}
          </SectionCard>
        </div>

        <div className="min-w-0 lg:sticky lg:top-4">
          {/* ── Calculs financiers ── */}
          <SectionCard title="Calculs financiers">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <FieldLabel>Remise (GNF)</FieldLabel>
                <AmountField value={discount} onChange={setDiscount} placeholder="0" />
              </div>
              <div>
                <FieldLabel>TVA (%)</FieldLabel>
                <input
                  className={INPUT_CLASS}
                  inputMode="decimal"
                  value={vatRate}
                  onChange={(e) => setVatRate(e.target.value)}
                  onFocus={(e) => e.target.select()}
                  placeholder="0"
                />
              </div>
            </div>
          </SectionCard>

          {/* ── Type de vente ── */}
          <SectionCard title="Type de vente">
            <ChipGroup items={SALE_TYPES} value={saleType} onChange={setSaleType} />
            {saleType === 'credit' ? (
              <div className="mt-3">
                <FieldLabel>Acompte payé maintenant (GNF)</FieldLabel>
                <AmountField value={paid} onChange={setPaid} placeholder="Laisser vide si aucun acompte" />
              </div>
            ) : null}
            {showPaymentMethod ? (
              <div className="mt-3">
                <div className="flex items-center gap-2 mb-1">
                  <FieldLabel>{saleType === 'credit' ? 'Moyen de paiement prévu' : 'Moyen de paiement'}</FieldLabel>
                  {docKind === 'invoice' ? (
                    <span className="rounded-lg px-2 py-0.5 text-[10px] font-semibold mb-1" style={{ backgroundColor: '#EFF6FF', color: '#1D4ED8' }}>
                      Affiché sur la facture
                    </span>
                  ) : null}
                </div>
                <PaymentMethodPicker value={paymentMethod} onChange={setPaymentMethod} />
              </div>
            ) : null}
          </SectionCard>

          {saleType !== 'proforma' ? (
            <SectionCard title="Document à générer">
              <ChipGroup items={DOC_CHOICES} value={docKind} onChange={setDocKind} size="sm" />
              <p className="text-xs text-muted mt-2">
                {docKind === 'receipt' && 'Reçu : format court, imprimable thermique'}
                {docKind === 'invoice' && 'Facture : format complet, téléchargeable PDF'}
                {docKind === null && 'Aucun document généré'}
              </p>
              {docKind === 'invoice' ? (
                <div className="mt-3">
                  <FieldLabel>Observations (affichées sur la facture)</FieldLabel>
                  <textarea
                    className={`${INPUT_CLASS} min-h-[70px]`}
                    value={observations}
                    onChange={(e) => setObservations(e.target.value)}
                    placeholder="Ex. Livraison prévue lundi matin, garantie 6 mois…"
                  />
                </div>
              ) : null}
            </SectionCard>
          ) : null}

          {/* ── Récapitulatif ── */}
          <div className="bg-navy text-white rounded-2xl p-4 mb-4">
            <SummaryRow label="Sous-total HT" value={formatGnf(totals.subtotal)} className="text-white/80" />
            {parseAmount(discount) > 0 ? (
              <SummaryRow label="Remise" value={`- ${formatGnf(parseAmount(discount))}`} className="text-red-300" />
            ) : null}
            {parseAmount(vatRate) > 0 ? (
              <SummaryRow label={`TVA (${vatRate}%)`} value={formatGnf(totals.vatAmt)} className="text-white/80" />
            ) : null}
            <div className="flex items-center justify-between border-t border-white/15 mt-2 pt-3">
              <span className="font-bold">TOTAL TTC</span>
              <span className="text-xl font-bold">{formatGnf(totals.totalTtc)}</span>
            </div>
            {saleType === 'credit' ? (
              <>
                <SummaryRow label="Acompte" value={formatGnf(paidNum)} className="text-emerald" />
                <SummaryRow label="Reste à payer" value={formatGnf(remaining)} className="text-amber-300" />
              </>
            ) : null}
          </div>

          {voiceBlocking ? (
            <p className="flex gap-2 text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FCA5A5] rounded-xl p-3 mb-3">
              <span aria-hidden>⊘</span>
              <span>
                {voiceIncomplete.length === 1
                  ? `« ${voiceIncomplete[0].label || voiceIncomplete[0].voice.produitDit} » : ligne dictée incomplète (prix, quantité ou produit à choisir). Complétez-la pour valider.`
                  : `${voiceIncomplete.length} lignes dictées sont incomplètes. Complétez-les pour valider — aucune ne sera supprimée en silence.`}
              </span>
            </p>
          ) : null}

          <button
            type="button"
            onClick={onSave}
            disabled={submitting || !parsedLines.length || voiceBlocking}
            className="w-full py-4 rounded-2xl bg-emerald text-white font-semibold text-base disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer mb-6"
          >
            {submitting ? 'Enregistrement…' : '✓ Créer la vente'}
          </button>
        </div>
      </div>

      <VoiceSaleAssistant
        visible={voiceVisible}
        onClose={() => setVoiceVisible(false)}
        onApply={handleVoiceApply}
        products={products}
      />

      <CustomerCreateModal
        visible={customerModalVisible}
        initialName={trimmedClientName}
        onClose={() => setCustomerModalVisible(false)}
        onCreated={handleCustomerCreated}
      />

      <StockPickerModal
        visible={stockPickerVisible}
        initialTab={stockPickerTab}
        autoOpenScanner={pickerAutoScan}
        products={products}
        loadingProducts={loadingProducts}
        catalogProgress={catalogProgress}
        initialSelections={stockInitialSelections}
        shopId={activeShopId}
        onProductDiscovered={registerScannedProduct}
        onClose={() => setStockPickerVisible(false)}
        onConfirm={handleStockPickerConfirm}
        onAddManualService={handleStockPickerAddManualService}
      />

      <StayPeriodPicker
        visible={stayPickerLineId != null}
        productId={stayPickerLine?.productId || null}
        productName={stayPickerLine?.label || ''}
        initialStart={stayPickerLine?.stayStart || null}
        initialEnd={stayPickerLine?.stayEnd || null}
        onClose={() => setStayPickerLineId(null)}
        onConfirm={({ start, end, nights }) => {
          if (!stayPickerLineId) return;
          // La quantité devient le nombre de nuits (prix affiché « / nuit »).
          setLines((prev) =>
            prev.map((l) => (l.id === stayPickerLineId ? { ...l, stayStart: start, stayEnd: end, qty: String(nights) } : l))
          );
        }}
      />

      <ServicePickerModal
        visible={servicePickerLineId != null}
        products={products}
        loadingProducts={loadingProducts}
        hotelMode={hotelMode}
        onClose={() => setServicePickerLineId(null)}
        onSelect={selectServiceProduct}
      />

      <AppModal visible={Boolean(alert)} onClose={() => setAlert(null)} title={alert?.title}>
        <p className="text-sm text-muted whitespace-pre-line">{alert?.message}</p>
        <button
          type="button"
          onClick={() => setAlert(null)}
          className="w-full mt-5 py-3 rounded-xl bg-emerald text-white font-semibold cursor-pointer"
        >
          OK
        </button>
      </AppModal>

      <AppModal visible={Boolean(roomConflict)} onClose={() => setRoomConflict(null)} title="Conflit détecté">
        <p className="text-sm" style={{ color: '#B91C1C' }}>
          📅 {roomConflict?.message}
        </p>
        <div className="flex flex-col gap-2 mt-5">
          <button
            type="button"
            onClick={() => {
              const id = roomConflict?.lineId;
              setRoomConflict(null);
              if (id) setStayPickerLineId(id);
            }}
            className="py-3 rounded-xl bg-navy text-white font-semibold cursor-pointer"
          >
            Modifier les dates
          </button>
          <button
            type="button"
            onClick={() => {
              const id = roomConflict?.lineId;
              setRoomConflict(null);
              if (id) setServicePickerLineId(id);
            }}
            className="py-3 rounded-xl border border-navy text-navy font-semibold cursor-pointer"
          >
            Choisir une autre chambre
          </button>
          <button type="button" onClick={() => setRoomConflict(null)} className="py-2 text-muted cursor-pointer">
            Annuler
          </button>
        </div>
      </AppModal>

      <AppModal visible={Boolean(success)} onClose={() => {}} title="Succès">
        <p className="text-sm text-navy">
          {success?.doc?.number ? (
            <>
              Vente enregistrée !<br />
              Document : <strong>{success.doc.number}</strong>
            </>
          ) : (
            'Vente enregistrée avec succès.'
          )}
        </p>
        {success?.docError ? <p className="text-xs text-danger mt-2">Document non créé : {success.docError}</p> : null}
        {(success?.printErrors || []).map((m) => (
          <p key={m} className="text-xs text-danger mt-2">🖨️ {m}</p>
        ))}
        {previewError ? <p className="text-xs text-danger mt-2">{previewError}</p> : null}
        <div className="flex flex-col gap-2 mt-5">
          {success?.doc?.id ? (
            <button
              type="button"
              onClick={() => onPreview(success.doc)}
              className="py-3 rounded-xl bg-emerald text-white font-semibold cursor-pointer"
            >
              {success.doc.document_type === 'receipt' ? '🖨️ Voir / imprimer le reçu' : '📄 Voir / imprimer le document'}
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => navigate(`/ventes/${success.sale.id}`, { state: { fromSale: true } })}
            className="py-3 rounded-xl border border-emerald text-emerald font-semibold cursor-pointer"
          >
            Voir le détail
          </button>
          <button
            type="button"
            onClick={() => {
              setSuccess(null);
              setPreviewError('');
              resetForm();
            }}
            className="py-3 rounded-xl border border-border text-navy font-semibold cursor-pointer hover:bg-light-gray"
          >
            Nouvelle vente
          </button>
        </div>
      </AppModal>
    </>
  );
}

export function VenteRapidePage() {
  return <ModulePage wide>{(shop) => <VenteRapide key={shop.id} shop={shop} />}</ModulePage>;
}
