/**
 * Nouvelle facture / proforma — portage de koumi-pay/src/screens/QuickInvoiceScreen.js.
 *
 * Hôtel / Résidence (Master 1 §4.1) : une ligne peut désigner une chambre du
 * catalogue et porter des dates de séjour (bornes incluses) ; la quantité
 * devient le nombre de nuits et le serveur réserve la chambre. Un chevauchement
 * revient en 409 `room_conflict` → « Modifier les dates » / « Choisir une autre chambre ».
 *
 * Dictée IA (koumi-pay, 14 déc. 2026) : « Dicter la facture avec l’IA » ouvre
 * l'assistant vocal de la vente rapide en mode `facturation`. Les lignes
 * comprises s'AJOUTENT à celles déjà saisies ; type de document, client,
 * remise, TVA et moyen de paiement sont repris quand la phrase les donne.
 * Une ligne dictée à compléter affiche ses raisons sous la désignation ; la
 * modifier efface l'avertissement.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppButton, AppModal } from '../../../components/ui';
import { ModulePage, PageHeader } from '../../../components/layout/ModulePage';
import { useAuth } from '../../../contexts/AuthContext';
import { formatGnf } from '../../../utils/money';
import { formatGuineaPhoneInput } from '../../../utils/phone';
import { normalizeSector } from '../../../utils/sector';
import { createQuickInvoice, listCustomers, listInventoryProducts } from '../api';
import { extractPagedResults } from '../../../api/client';
import { API_PAGE_SIZE, fetchAllPages } from '../lib/pagination';
import { PAYMENT_METHODS } from '../lib/documents';
import { getGeneralObservation, loadReceiptPrefs } from '../lib/documentPrefs';
import { resolveDocumentTemplate } from '../lib/documentTemplates';
import { FieldLabel, INPUT_CLASS, Section } from '../components/common';
import { CustomerCreateModal } from '../components/CustomerCreateModal';
import { RoomPickerModal, StayPeriodModal } from '../components/hotel';
import { formatStay } from '../lib/stay';
import { getVoiceSaleStatus, listAllInventoryProducts } from '../../caisse/api';
import { VoiceSaleAssistant } from '../../caisse/components/VoiceSaleAssistant';
import { ETAT } from '../../caisse/voiceSale';

const DOC_TYPES = [
  { key: 'invoice', label: 'Facture', icon: '📄' },
  { key: 'proforma', label: 'Proforma', icon: '📝' },
];

const BLANK_LINE = {
  description: '',
  quantity: '1',
  unit_price: '',
  productId: null,
  productName: '',
  stayStart: null,
  stayEnd: null,
};

function Row({ label, value, tone }) {
  return (
    <div className="flex justify-between gap-4 py-1 text-sm">
      <span className="text-white/70">{label}</span>
      <span className="font-semibold" style={tone ? { color: tone } : undefined}>
        {value}
      </span>
    </div>
  );
}

function QuickInvoice({ shop }) {
  const navigate = useNavigate();
  const { sellerProfile } = useAuth();

  const [docType, setDocType] = useState('invoice');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [customerMatches, setCustomerMatches] = useState([]);
  const [lines, setLines] = useState([{ ...BLANK_LINE }]);
  const [discount, setDiscount] = useState('0');
  const [taxRate, setTaxRate] = useState('0');
  const [paidAmount, setPaidAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [footerNote, setFooterNote] = useState('Merci pour votre confiance envers Koumi.');
  const [observations, setObservations] = useState('');
  const [saving, setSaving] = useState(false);
  const [customerModalVisible, setCustomerModalVisible] = useState(false);
  const [alert, setAlert] = useState(null); // { title, message, actions? }
  const [voiceAvailable, setVoiceAvailable] = useState(false);
  const [voiceChecked, setVoiceChecked] = useState(false);
  const [voiceVisible, setVoiceVisible] = useState(false);
  const [voiceProducts, setVoiceProducts] = useState([]);

  // Pas de bouton qui échouerait à tous les coups : on demande d'abord au
  // serveur si l'assistant IA est disponible aujourd'hui.
  useEffect(() => {
    let cancelled = false;
    getVoiceSaleStatus()
      .then((status) => {
        if (!cancelled) setVoiceAvailable(Boolean(status?.available));
      })
      .catch(() => {
        if (!cancelled) setVoiceAvailable(false);
      })
      .finally(() => {
        if (!cancelled) setVoiceChecked(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Le catalogue sert à retrouver chaque produit dicté (stock, puis services).
  useEffect(() => {
    if (!voiceAvailable) return undefined;
    let cancelled = false;
    listAllInventoryProducts(shop?.id ? { shop_id: shop.id } : {})
      .then((products) => {
        if (!cancelled) setVoiceProducts(products);
      })
      .catch(() => {
        if (!cancelled) setVoiceProducts([]);
      });
    return () => {
      cancelled = true;
    };
  }, [voiceAvailable, shop?.id]);

  // ── Hôtel : chambres du catalogue + dates de séjour ──
  const hotelMode =
    normalizeSector(shop?.sector) === 'hotel' || normalizeSector(sellerProfile?.activity_sector) === 'hotel';
  const [rooms, setRooms] = useState([]);
  const [roomsLoading, setRoomsLoading] = useState(false);
  const [roomPickerIdx, setRoomPickerIdx] = useState(null);
  const [stayPickerIdx, setStayPickerIdx] = useState(null);

  const loadRooms = useCallback(async () => {
    if (!hotelMode || !shop?.id) return;
    setRoomsLoading(true);
    try {
      // Le mobile demande page_size 300 : le serveur plafonne à 100, on suit les pages.
      const all = await fetchAllPages((page) =>
        listInventoryProducts({ page_size: API_PAGE_SIZE, page, shop_id: shop.id })
      );
      // Les chambres sont des services non stockables (statut `occupancy` servi par le serveur).
      setRooms(all.filter((p) => !p.is_stockable));
    } catch {
      setRooms([]);
    } finally {
      setRoomsLoading(false);
    }
  }, [hotelMode, shop?.id]);

  useEffect(() => {
    loadRooms();
  }, [loadRooms]);

  const stayPickerLine = stayPickerIdx != null ? lines[stayPickerIdx] : null;

  function selectRoom(idx, room) {
    setLines((prev) =>
      prev.map((l, i) =>
        i === idx
          ? {
              ...l,
              productId: room.id,
              productName: room.name,
              description: room.name,
              unit_price: l.unit_price || String(Math.round(Number(room.price) || 0)),
              // Changement de chambre → dates à reconfirmer.
              stayStart: l.productId === room.id ? l.stayStart : null,
              stayEnd: l.productId === room.id ? l.stayEnd : null,
            }
          : l
      )
    );
    setRoomPickerIdx(null);
  }

  function clearRoom(idx) {
    setLines((prev) =>
      prev.map((l, i) => (i === idx ? { ...l, productId: null, productName: '', stayStart: null, stayEnd: null } : l))
    );
  }

  // Recherche de clients existants au fil de la saisie.
  useEffect(() => {
    let cancelled = false;
    const query = customerName.trim();
    if (!query) {
      setCustomerMatches([]);
      return undefined;
    }
    const t = window.setTimeout(async () => {
      try {
        const json = await listCustomers({ page_size: 8, search: query });
        if (!cancelled) setCustomerMatches(extractPagedResults(json).results);
      } catch {
        if (!cancelled) setCustomerMatches([]);
      }
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [customerName]);

  function updateLine(idx, field, value) {
    // Une ligne retouchée par le vendeur n'a plus à porter l'avis de la dictée.
    setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, [field]: value, voice: null } : l)));
  }

  const subtotal = lines.reduce((sum, l) => sum + (parseFloat(l.quantity) || 0) * (parseFloat(l.unit_price) || 0), 0);

  function handleVoiceApply({ lignes: dictated, comprehension }) {
    if (!dictated?.length) return;
    const newLines = dictated.map((line) => ({
      ...BLANK_LINE,
      description: line.label || line.voice?.produitDit || '',
      quantity: line.qty || '',
      unit_price: line.unitPrice || '',
      productId: line.productId || null,
      productName: line.productId ? line.label : '',
      voice: line.voice,
    }));
    // Une dictée ajoutée ne doit pas effacer les lignes déjà saisies.
    setLines((previous) => [
      ...previous.filter((line) => line.description.trim() || line.unit_price || line.productId),
      ...newLines,
    ]);

    if (comprehension?.document === 'devis') setDocType('proforma');
    else if (comprehension?.document === 'facture') setDocType('invoice');
    if (comprehension?.client) {
      setCustomerName(comprehension.client);
      setSelectedCustomer(null);
      setCustomerPhone('');
    }
    const remise = comprehension?.remise;
    if (remise?.type === 'montant') setDiscount(String(Math.round(remise.valeur)));
    else if (remise?.type === 'pourcent') {
      const dictatedSubtotal = dictated.reduce(
        (sum, line) => sum + (Number(line.qty) || 0) * (Number(line.unitPrice) || 0),
        0
      );
      setDiscount(String(Math.round(((subtotal + dictatedSubtotal) * remise.valeur) / 100)));
    }
    if (comprehension?.tva != null) setTaxRate(String(comprehension.tva));
    const payment = String(comprehension?.paiement || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
    if (/espece|cash|liquide/.test(payment)) setPaymentMethod('cash');
    else if (/money|momo|orange|mtn|wave|electronique|mobile/.test(payment)) setPaymentMethod('mobile_money');
    else if (/virement|banque|bank/.test(payment)) setPaymentMethod('bank_transfer');
  }
  const discountGnf = parseFloat(discount) || 0;
  const afterDiscount = Math.max(0, subtotal - discountGnf);
  const taxAmt = (afterDiscount * (parseFloat(taxRate) || 0)) / 100;
  const total = afterDiscount + taxAmt;
  const paid = parseFloat(paidAmount) || 0;
  const remaining = Math.max(0, total - paid);
  const trimmedCustomerName = customerName.trim();
  const hasExactCustomerMatch = useMemo(
    () => customerMatches.some((c) => String(c.name || '').trim().toLowerCase() === trimmedCustomerName.toLowerCase()),
    [customerMatches, trimmedCustomerName]
  );

  function pickCustomer(customer) {
    setSelectedCustomer(customer);
    setCustomerName(customer.name || '');
    setCustomerPhone(customer.phone || '');
    setCustomerMatches([]);
  }

  async function handleSubmit() {
    // Une ligne commencée (prix ou produit) sans désignation ni quantité ne
    // doit pas disparaître du document sans que le vendeur le sache.
    const incomplete = lines.filter(
      (l) =>
        (l.description.trim() || l.unit_price || l.productId) &&
        (!(parseFloat(l.quantity) > 0) || !l.description.trim())
    );
    if (incomplete.length) {
      setAlert({
        title: 'Lignes incomplètes',
        message: 'Complétez la désignation et la quantité de chaque ligne avant de créer le document.',
      });
      return;
    }
    const validLines = lines.filter((l) => l.description.trim() && parseFloat(l.unit_price) > 0);
    if (!validLines.length) {
      setAlert({ title: 'Lignes manquantes', message: 'Ajoutez au moins une ligne avec désignation et prix.' });
      return;
    }
    if (!trimmedCustomerName) {
      setAlert({
        title: 'Client requis',
        message:
          docType === 'invoice'
            ? 'Le client est obligatoire pour générer une facture.'
            : 'Le client est obligatoire pour générer une proforma.',
      });
      return;
    }
    // Une ligne nommée mais sans prix était **supprimée en silence** à la
    // création (koumi-pay, déc. 2026) : on le dit au lieu de faire
    // disparaître un article.
    const pricelessLines = lines.filter((l) => l.description.trim() && !(parseFloat(l.unit_price) > 0));
    if (pricelessLines.length) {
      const names = pricelessLines.map((l) => l.description.trim()).join(', ');
      setAlert({
        title: 'Prix manquant',
        message:
          pricelessLines.length > 1
            ? `Ces articles n'ont pas de prix et ne seront pas sur le document : ${names}.`
            : `« ${names} » n'a pas de prix et ne sera pas sur le document.`,
        cancelLabel: 'Compléter les prix',
        actions: [{ label: 'Créer sans ces lignes', onPress: () => submitDocument(validLines) }],
      });
      return;
    }
    await submitDocument(validLines);
  }

  async function submitDocument(validLines) {
    setSaving(true);
    try {
      let templateFields = {};
      if (docType === 'invoice') {
        const prefs = await loadReceiptPrefs(shop?.id);
        const resolved = resolveDocumentTemplate('invoice', prefs);
        // Observation générale (boutique) et particulière (cette facture) : jamais fusionnées.
        templateFields = {
          template_variant: resolved?.variant || '',
          template_label: resolved?.label || '',
          template_accent: resolved?.palette?.accent || '',
          template_accent_secondary: resolved?.palette?.accentSecondary || '',
          template_observation: getGeneralObservation(prefs),
          invoice_observation: observations.trim(),
        };
      }
      const doc = await createQuickInvoice({
        document_type: docType,
        lines: validLines.map((l) => ({
          description: l.description.trim(),
          quantity: parseFloat(l.quantity) || 1,
          unit_price: parseFloat(l.unit_price) || 0,
          ...(l.productId ? { product_id: l.productId } : {}),
          ...(l.productId && l.stayStart && l.stayEnd
            ? { occupation_start: l.stayStart, occupation_end: l.stayEnd }
            : {}),
        })),
        discount_amount: discountGnf,
        tax_rate: parseFloat(taxRate) || 0,
        paid_amount: paidAmount ? paid : undefined,
        customer_id: selectedCustomer?.id,
        customer_name: selectedCustomer?.name || trimmedCustomerName,
        customer_phone: customerPhone.trim(),
        footer_note: docType !== 'invoice' ? footerNote.trim() : '',
        observations: docType === 'invoice' ? observations.trim() : '',
        ...templateFields,
        shop_id: shop?.id,
        payment_method: docType !== 'proforma' ? paymentMethod || 'cash' : '',
      });
      const data = doc?.data ?? doc;
      navigate(`/facturation/${data.id}`, { replace: true });
    } catch (e) {
      if (e?.firstCode === 'room_conflict') {
        const details = e.errors?.[0]?.details || {};
        const conflictIdx = lines.findIndex((l) => String(l.productId) === String(details.product_id));
        setAlert({
          title: 'Conflit détecté',
          message: e.message,
          danger: true,
          actions: [
            { label: 'Modifier les dates', onPress: () => conflictIdx >= 0 && setStayPickerIdx(conflictIdx) },
            { label: 'Choisir une autre chambre', onPress: () => conflictIdx >= 0 && setRoomPickerIdx(conflictIdx) },
          ],
        });
        return;
      }
      setAlert({ title: 'Erreur', message: e?.message || 'Impossible de créer le document.' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <PageHeader title="Nouvelle facture/proforma" subtitle="Facture rapide" backTo="/facturation" />

      <div className="grid lg:grid-cols-[1fr_340px] gap-4 items-start">
        <div className="flex flex-col gap-4 min-w-0">
          <Section title="Type de document">
            <div className="grid grid-cols-2 gap-2">
              {DOC_TYPES.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setDocType(t.key)}
                  className={`flex items-center justify-center gap-2 rounded-xl border py-3 font-semibold cursor-pointer ${
                    docType === t.key ? 'bg-navy border-navy text-white' : 'bg-white border-border text-muted hover:bg-light-gray'
                  }`}
                >
                  {t.icon} {t.label}
                </button>
              ))}
            </div>
            <p className="text-xs text-muted mt-2">
              {docType === 'invoice'
                ? 'Facture : document détaillé, client formel, PDF et partage.'
                : "Proforma / devis : aucun impact comptable tant que la vente n'est pas confirmée."}
            </p>
          </Section>

          <Section title="Client (obligatoire)">
            <p className="text-sm text-danger-text bg-danger-bg-soft border border-danger-border rounded-xl px-3 py-2 mb-3">
              ⚠️ Pour une facture ou une proforma, vous devez sélectionner, créer ou saisir un client.
            </p>
            <div className="flex flex-col gap-3">
              <div>
                <FieldLabel>Nom client</FieldLabel>
                <input
                  className={INPUT_CLASS}
                  placeholder="Mamadou Sylla"
                  value={customerName}
                  onChange={(e) => {
                    const value = e.target.value;
                    setCustomerName(value);
                    if (selectedCustomer && value.trim() !== String(selectedCustomer.name || '').trim()) {
                      setSelectedCustomer(null);
                    }
                  }}
                />
                <p className="text-xs text-muted mt-1">Tapez son nom pour retrouver un client déjà enregistré.</p>
              </div>

              {selectedCustomer ? (
                <div className="flex items-center gap-3 rounded-xl bg-success-bg px-3 py-2">
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-navy truncate">{selectedCustomer.name}</p>
                    <p className="text-xs text-muted">
                      {selectedCustomer.phone || 'Client de la base'} • Solde {formatGnf(selectedCustomer.balance || 0)}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="text-sm font-semibold text-danger cursor-pointer"
                    onClick={() => {
                      setSelectedCustomer(null);
                      setCustomerName('');
                      setCustomerPhone('');
                    }}
                  >
                    Retirer
                  </button>
                </div>
              ) : null}

              {customerMatches.length && !selectedCustomer ? (
                <div className="rounded-xl border border-border divide-y divide-border overflow-hidden">
                  {customerMatches.map((c) => (
                    <button
                      key={String(c.id)}
                      type="button"
                      onClick={() => pickCustomer(c)}
                      className="w-full flex justify-between gap-3 px-3 py-2 text-left hover:bg-light-gray cursor-pointer"
                    >
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold text-navy truncate">{c.name}</span>
                        {c.phone ? <span className="block text-xs text-muted">{c.phone}</span> : null}
                      </span>
                      <span className="text-xs text-muted whitespace-nowrap">{formatGnf(c.balance || 0)}</span>
                    </button>
                  ))}
                </div>
              ) : null}

              {trimmedCustomerName && !selectedCustomer && !customerMatches.length ? (
                <p className="text-sm text-muted bg-light-gray rounded-xl px-3 py-2">
                  Aucun client trouvé — aucun client existant ne correspond à « {trimmedCustomerName} ».
                </p>
              ) : null}

              <div>
                <FieldLabel>Téléphone</FieldLabel>
                <input
                  className={INPUT_CLASS}
                  type="tel"
                  placeholder="620 00 00 00"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(formatGuineaPhoneInput(e.target.value))}
                />
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <p className="text-xs text-muted flex-1 min-w-48">
                  {!trimmedCustomerName
                    ? ''
                    : selectedCustomer
                      ? 'Ce client existant sera utilisé pour ce document.'
                      : hasExactCustomerMatch
                        ? 'Choisissez un client existant dans la liste pour utiliser sa fiche.'
                        : "Si le client n'existe pas encore, vous pouvez le créer immédiatement."}
                </p>
                {!selectedCustomer && !hasExactCustomerMatch ? (
                  <AppButton
                    label={trimmedCustomerName ? 'Créer ce client' : 'Créer un client'}
                    variant="secondary"
                    size="sm"
                    onPress={() => setCustomerModalVisible(true)}
                  />
                ) : null}
              </div>
            </div>
          </Section>

          {voiceAvailable ? (
            <button
              type="button"
              onClick={() => setVoiceVisible(true)}
              className="flex items-center gap-3 rounded-2xl bg-navy px-4 py-3.5 text-left text-white cursor-pointer hover:bg-navy/90"
            >
              <span className="text-xl" aria-hidden>
                🎤
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-semibold">Dicter la facture avec l’IA</span>
                <span className="block text-xs text-[#CBD5E1]">Parlez : les lignes se remplissent automatiquement</span>
              </span>
              <span aria-hidden>›</span>
            </button>
          ) : voiceChecked ? (
            <div className="flex items-center gap-3 rounded-2xl bg-[#E2E8F0] px-4 py-3.5">
              <span aria-hidden>✨</span>
              <p className="flex-1 text-xs text-muted">
                Assistant IA momentanément indisponible. Saisissez les lignes ci-dessous.
              </p>
            </div>
          ) : null}

          <Section title="Lignes">
            <div className="flex flex-col gap-3">
              {lines.map((line, idx) => (
                <div key={idx} className="rounded-xl border border-border p-3 bg-light-gray/40">
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-sm font-semibold text-navy">Ligne {idx + 1}</p>
                    {lines.length > 1 ? (
                      <button
                        type="button"
                        aria-label="Supprimer la ligne"
                        onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-danger cursor-pointer"
                      >
                        🗑️
                      </button>
                    ) : null}
                  </div>

                  {hotelMode ? (
                    <div className="flex flex-col gap-2 mb-2">
                      <div className="flex items-center gap-2 rounded-xl border border-border bg-white px-3 py-2">
                        <button
                          type="button"
                          onClick={() => setRoomPickerIdx(idx)}
                          className={`flex-1 min-w-0 text-left text-sm truncate cursor-pointer ${
                            line.productId ? 'text-navy font-medium' : 'text-muted'
                          }`}
                        >
                          {line.productId ? '🛏️ ' : '＋ '}
                          {line.productName || 'Choisir une chambre du catalogue…'}
                        </button>
                        {line.productId ? (
                          <button type="button" onClick={() => clearRoom(idx)} className="text-muted cursor-pointer" aria-label="Retirer la chambre">
                            ✕
                          </button>
                        ) : null}
                      </div>
                      {line.productId ? (
                        <button
                          type="button"
                          onClick={() => setStayPickerIdx(idx)}
                          className={`rounded-xl border border-border bg-white px-3 py-2 text-left text-sm cursor-pointer ${
                            line.stayStart ? 'text-navy font-medium' : 'text-muted'
                          }`}
                        >
                          📅{' '}
                          {line.stayStart
                            ? `Séjour : ${formatStay(line.stayStart, line.stayEnd)} · ${parseFloat(line.quantity) || 1} nuit${
                                (parseFloat(line.quantity) || 1) > 1 ? 's' : ''
                              }`
                            : 'Dates de séjour (début → fin)'}
                        </button>
                      ) : null}
                    </div>
                  ) : null}

                  <input
                    className={INPUT_CLASS}
                    placeholder="Désignation"
                    value={line.description}
                    onChange={(e) => updateLine(idx, 'description', e.target.value)}
                  />
                  {line.voice?.etat !== ETAT.OK && line.voice?.raisons?.length ? (
                    <p className="text-[11px] font-medium text-[#B45309] mt-1.5">{line.voice.raisons.join(' · ')}</p>
                  ) : null}
                  <div className="grid grid-cols-3 gap-2 mt-2">
                    <div>
                      <p className="text-xs text-muted mb-1">{line.productId ? 'Nuits' : 'Quantité'}</p>
                      <input
                        className={INPUT_CLASS}
                        inputMode="decimal"
                        value={line.quantity}
                        onChange={(e) => updateLine(idx, 'quantity', e.target.value)}
                      />
                    </div>
                    <div className="col-span-2">
                      <p className="text-xs text-muted mb-1">
                        {line.productId ? 'Prix par nuit (GNF)' : 'Prix unitaire (GNF)'}
                      </p>
                      <input
                        className={INPUT_CLASS}
                        inputMode="decimal"
                        placeholder="0"
                        value={line.unit_price}
                        onChange={(e) => updateLine(idx, 'unit_price', e.target.value)}
                      />
                    </div>
                  </div>
                  {parseFloat(line.quantity) > 0 && parseFloat(line.unit_price) > 0 ? (
                    <p className="text-right text-sm font-semibold text-emerald mt-2">
                      = {formatGnf((parseFloat(line.quantity) || 0) * (parseFloat(line.unit_price) || 0))}
                    </p>
                  ) : null}
                </div>
              ))}
              <button
                type="button"
                onClick={() => setLines((prev) => [...prev, { ...BLANK_LINE }])}
                className="rounded-xl border border-dashed border-emerald text-emerald font-semibold py-2.5 hover:bg-success-bg cursor-pointer"
              >
                + Ajouter une ligne
              </button>
            </div>
          </Section>

          <Section title="Calculs financiers">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <FieldLabel>Remise (GNF)</FieldLabel>
                <input className={INPUT_CLASS} inputMode="decimal" placeholder="0" value={discount} onChange={(e) => setDiscount(e.target.value)} />
              </div>
              <div>
                <FieldLabel>TVA (%)</FieldLabel>
                <input className={INPUT_CLASS} inputMode="decimal" placeholder="0" value={taxRate} onChange={(e) => setTaxRate(e.target.value)} />
              </div>
            </div>
            <div className="mt-3">
              <FieldLabel>Acompte payé (GNF)</FieldLabel>
              <input
                className={INPUT_CLASS}
                inputMode="decimal"
                value={paidAmount}
                onChange={(e) => setPaidAmount(e.target.value)}
                placeholder={`Laisser vide = ${formatGnf(total)} (tout payé)`}
              />
            </div>
            {docType !== 'proforma' ? (
              <div className="mt-3">
                <div className="flex items-center gap-2 mb-2">
                  <p className="text-xs font-medium text-muted">Moyen de paiement</p>
                  {docType === 'invoice' ? (
                    <span className="text-[10px] font-semibold text-[#1D4ED8] bg-[#EFF6FF] rounded-lg px-1.5 py-0.5">
                      Affiché sur la facture
                    </span>
                  ) : null}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {PAYMENT_METHODS.map((m) => {
                    const active = paymentMethod === m.key;
                    return (
                      <button
                        key={m.key}
                        type="button"
                        onClick={() => setPaymentMethod(m.key)}
                        className="flex items-center justify-center gap-1.5 rounded-xl border py-2 text-sm font-medium cursor-pointer"
                        style={
                          active
                            ? { backgroundColor: m.color, borderColor: m.color, color: '#fff' }
                            : { borderColor: '#e2e8f0', color: '#64748b' }
                        }
                      >
                        {m.icon} {m.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}
            {docType !== 'invoice' ? (
              <div className="mt-3">
                <FieldLabel>Message de bas de document</FieldLabel>
                <textarea
                  className={`${INPUT_CLASS} min-h-20`}
                  value={footerNote}
                  onChange={(e) => setFooterNote(e.target.value)}
                  placeholder="Merci pour votre confiance..."
                />
              </div>
            ) : (
              <div className="mt-3">
                <FieldLabel>Observations (affichées sur la facture)</FieldLabel>
                <textarea
                  className={`${INPUT_CLASS} min-h-20`}
                  value={observations}
                  onChange={(e) => setObservations(e.target.value)}
                  placeholder="Ex. Livraison prévue lundi matin, garantie 6 mois…"
                />
              </div>
            )}
          </Section>
        </div>

        <div className="lg:sticky lg:top-4 flex flex-col gap-3">
          <div className="bg-navy text-white rounded-2xl p-4">
            <Row label="Montant HT" value={formatGnf(subtotal)} />
            {discountGnf > 0 ? <Row label="Remise" value={`- ${formatGnf(discountGnf)}`} /> : null}
            {taxAmt > 0 ? <Row label={`TVA (${taxRate}%)`} value={formatGnf(taxAmt)} /> : null}
            <div className="flex justify-between gap-4 border-t border-white/15 mt-2 pt-2">
              <span className="font-bold">TOTAL TTC</span>
              <span className="font-bold text-lg">{formatGnf(total)}</span>
            </div>
            {paidAmount !== '' ? (
              <>
                <Row label="Payé" value={formatGnf(paid)} />
                <Row label="Reste à payer" value={formatGnf(remaining)} tone={remaining > 0 ? '#f87171' : '#4ade80'} />
              </>
            ) : null}
          </div>
          <AppButton label={saving ? 'Enregistrement…' : '✓ Créer le document'} onPress={handleSubmit} loading={saving} className="w-full" />
        </div>
      </div>

      <VoiceSaleAssistant
        visible={voiceVisible}
        onClose={() => setVoiceVisible(false)}
        onApply={handleVoiceApply}
        products={voiceProducts}
        target="facturation"
        documentType={docType}
      />

      <CustomerCreateModal
        visible={customerModalVisible}
        initialName={trimmedCustomerName}
        onClose={() => setCustomerModalVisible(false)}
        onCreated={(c) => {
          pickCustomer(c);
          setCustomerModalVisible(false);
        }}
      />

      <StayPeriodModal
        visible={stayPickerIdx != null}
        productId={stayPickerLine?.productId || null}
        productName={stayPickerLine?.productName || ''}
        initialStart={stayPickerLine?.stayStart || null}
        initialEnd={stayPickerLine?.stayEnd || null}
        onClose={() => setStayPickerIdx(null)}
        onConfirm={({ start, end, nights }) => {
          if (stayPickerIdx == null) return;
          // La quantité devient le nombre de nuits (prix « par nuit »).
          setLines((prev) =>
            prev.map((l, i) => (i === stayPickerIdx ? { ...l, stayStart: start, stayEnd: end, quantity: String(nights) } : l))
          );
        }}
      />

      <RoomPickerModal
        visible={roomPickerIdx != null}
        rooms={rooms}
        loading={roomsLoading}
        onReload={loadRooms}
        onClose={() => setRoomPickerIdx(null)}
        onSelect={(room) => roomPickerIdx != null && selectRoom(roomPickerIdx, room)}
      />

      <AppModal visible={Boolean(alert)} onClose={() => setAlert(null)} title={alert?.title}>
        <p className={`text-sm ${alert?.danger ? 'text-danger-text' : 'text-muted'}`}>{alert?.message}</p>
        <div className="flex flex-col gap-2 mt-5">
          {(alert?.actions || []).map((a) => (
            <AppButton
              key={a.label}
              label={a.label}
              variant="secondary"
              onPress={() => {
                setAlert(null);
                a.onPress();
              }}
            />
          ))}
          <AppButton label={alert?.cancelLabel || (alert?.actions ? 'Annuler' : 'OK')} variant="ghost" onPress={() => setAlert(null)} />
        </div>
      </AppModal>
    </>
  );
}

export function QuickInvoicePage() {
  return <ModulePage wide>{(shop) => <QuickInvoice shop={shop} />}</ModulePage>;
}
