/**
 * Détail d'une vente — koumi-pay/src/screens/PartnerSaleDetailScreen.js.
 * Récapitulatif financier (montants du serveur, jamais recalculés), pièce de
 * vente, articles, encaissement d'un paiement, documents liés / à générer,
 * aperçu du reçu ou du PDF A4 (rendu serveur), annulation.
 *
 * Impression thermique Bluetooth comme sur le mobile : « Imprimer le reçu »
 * (imprimante Caisse connectée) et « Imprimer le bon de cuisine » (restaurant,
 * imprimante Cuisine affectée). « Voir / imprimer le reçu » ouvre en plus
 * l'aperçu PNG du serveur. Les documents s'ouvrent en aperçu.
 */
import { useCallback, useEffect, useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import { ApiError } from '../../../api/client';
import { CenterMessage, ModulePage, PageHeader, Spinner } from '../../../components/layout/ModulePage';
import { AppModal, AppToast, ConfirmModal, useToast } from '../../../components/ui';
import { formatGnf } from '../../../utils/money';
import { usePrinter } from '../../printer/PrinterContext';
import { loadPrinterPrefs, printKitchenTicket, printReceiptViaBackend } from '../../printer/thermalPrinter';
import { isRestaurantSector } from '../../restaurant/utils';
import {
  cancelSale,
  createSaleDocument,
  findDeliveryNoteForSale,
  generateDocumentFromSale,
  getSale,
  listSaleDocuments,
  openDocumentPreview,
  paySale,
} from '../api';
import {
  DOC_TYPE_ICON,
  PAYMENT_METHODS,
  documentStatusLabel,
  documentTypeLabel,
  fmtDateLong,
  toDecimalString,
} from '../helpers';
import { AmountField, FieldLabel } from '../components/fields';

const SALE_TYPE_META = {
  normal: { label: 'Vente normale', color: '#1D4ED8', bg: '#DBEAFE' },
  credit: { label: 'Vente à crédit', color: '#7C3AED', bg: '#EDE9FE' },
  proforma: { label: 'Proforma / Devis', color: '#0369A1', bg: '#E0F2FE' },
};

const PAYMENT_META = {
  paid: { label: 'Payée', color: '#16A34A', bg: '#DCFCE7', icon: '✅' },
  partial: { label: 'Acompte', color: '#D97706', bg: '#FEF3C7', icon: '⏳' },
  unpaid: { label: 'Non payée', color: '#DC2626', bg: '#FEE2E2', icon: '⚠️' },
};

const DOC_TYPE_COLOR = { invoice: '#4F46E5', proforma: '#0369A1', delivery_note: '#0F766E', receipt: '#16A34A' };

function Badge({ bg, color, children }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-semibold" style={{ backgroundColor: bg, color }}>
      {children}
    </span>
  );
}

function Card({ title, icon, children }) {
  return (
    <section className="bg-white border border-border rounded-2xl p-4 mb-4">
      <h2 className="flex items-center gap-2 text-[15px] font-semibold text-navy mb-3">
        {icon ? <span>{icon}</span> : null}
        {title}
      </h2>
      {children}
    </section>
  );
}

function InfoRow({ label, value, valueClass = 'text-navy', valueStyle }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2 border-b border-border last:border-b-0 text-sm">
      <span className="text-muted">{label}</span>
      <span className={`font-semibold text-right ${valueClass}`} style={valueStyle}>
        {value}
      </span>
    </div>
  );
}

function DocumentRow({ doc, onOpen }) {
  return (
    <button
      type="button"
      onClick={() => onOpen(doc)}
      className="w-full flex items-center gap-3 rounded-xl border border-border px-3 py-2.5 text-left cursor-pointer hover:bg-light-gray"
    >
      <span
        className="size-9 rounded-lg flex items-center justify-center flex-shrink-0"
        style={{ backgroundColor: `${DOC_TYPE_COLOR[doc.document_type] || '#16A34A'}1A` }}
      >
        {DOC_TYPE_ICON[doc.document_type] || '🧾'}
      </span>
      <span className="flex-1 min-w-0">
        <span className="block text-sm font-semibold text-navy truncate">{doc.number || documentTypeLabel(doc)}</span>
        <span className="block text-xs text-muted truncate">
          {documentTypeLabel(doc)} · {documentStatusLabel(doc)}
        </span>
      </span>
      <span className="text-muted">›</span>
    </button>
  );
}

function SaleDetail({ saleId, shop }) {
  const location = useLocation();
  const kitchenEnabled = isRestaurantSector(shop);
  const { isReady: printerReady, print: printerPrint, printers, ensureConnected } = usePrinter();
  const [isPrinting, setIsPrinting] = useState(false);
  const [isPrintingKitchen, setIsPrintingKitchen] = useState(false);
  const backTo = location.state?.fromSale ? '/venterapide' : location.state?.from || '/historique';
  const { toast, showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [sale, setSale] = useState(null);
  const [documents, setDocuments] = useState([]);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('cash');
  const [showPayForm, setShowPayForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionsVisible, setActionsVisible] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  // { title, message, doc? } — équivalent de showAlert (avec « Ouvrir »)
  const [alert, setAlert] = useState(null);

  const load = useCallback(async () => {
    if (!saleId) {
      setError('Vente introuvable.');
      setLoading(false);
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const [saleJson, docs] = await Promise.all([getSale(saleId), listSaleDocuments(saleId).catch(() => [])]);
      const d = saleJson?.data ?? saleJson;
      setSale(d);
      setDocuments(Array.isArray(docs) ? docs : []);
      const rem = Number(d.remaining_amount ?? 0);
      setPayAmount(rem > 0 ? String(rem) : '');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Chargement impossible.');
    } finally {
      setLoading(false);
    }
  }, [saleId]);

  useEffect(() => {
    load();
  }, [load]);

  const openDocument = useCallback(
    async (doc) => {
      try {
        await openDocumentPreview(doc);
      } catch (e) {
        showToast({ message: e?.message || 'Aperçu indisponible.', type: 'error' });
      }
    },
    [showToast]
  );

  async function openExistingDocument(type) {
    let linked = documents;
    let existing = linked.find((doc) => doc.document_type === type);
    if (!existing) {
      try {
        linked = await listSaleDocuments(saleId);
        setDocuments(linked);
        existing = linked.find((doc) => doc.document_type === type);
      } catch {
        // garder les documents déjà connus
      }
    }
    if (existing?.id) {
      openDocument(existing);
      return;
    }
    const label = type === 'receipt' ? 'reçu' : 'facture';
    setAlert({
      title: 'Document introuvable',
      message: `Le ${label} existe peut-être déjà, mais il n'a pas pu être retrouvé automatiquement.`,
    });
  }

  async function onPay() {
    const amt = parseFloat(String(payAmount).replace(',', '.'));
    if (!amt || amt <= 0) {
      setAlert({ title: 'Montant', message: 'Entrez un montant positif.' });
      return;
    }
    setBusy(true);
    try {
      const json = await paySale(saleId, { amount: toDecimalString(amt), method: payMethod || 'cash', reference: '' });
      const updated = json?.data ?? json;
      setSale(updated);
      const rem = Number(updated?.remaining_amount ?? 0);
      setPayAmount(rem > 0 ? String(rem) : '');
      setShowPayForm(false);
      setAlert({ title: '✅ Paiement enregistré', message: `Reste à payer : ${formatGnf(rem)}.` });
      load();
    } catch (e) {
      setAlert({ title: 'Échec', message: e instanceof ApiError ? e.message : 'Erreur réseau.' });
    } finally {
      setBusy(false);
    }
  }

  async function onDoc(type) {
    if (type === 'invoice' && !String(sale?.customer_name || '').trim()) {
      setAlert({ title: 'Client requis', message: 'Le nom du client est obligatoire pour générer une facture.' });
      return;
    }
    setBusy(true);
    try {
      const json = await createSaleDocument(saleId, { document_type: type });
      const doc = json?.data ?? json;
      const label = type === 'receipt' ? 'Reçu' : 'Facture';
      await load();
      setAlert({ title: `✅ ${label} généré`, message: `Numéro : ${doc.number || '—'}`, doc });
    } catch (e) {
      if (e instanceof ApiError && /existe déjà/i.test(e.message || '')) {
        await openExistingDocument(type);
      } else {
        setAlert({ title: 'Échec', message: e instanceof ApiError ? e.message : 'Erreur réseau.' });
      }
    } finally {
      setBusy(false);
    }
  }

  async function onGenerateDeliveryNote() {
    if (!sale) return;
    if (Number(sale.remaining_amount ?? 0) > 0) {
      setAlert({
        title: 'Vente non soldée',
        message: 'Le bon de livraison ne peut être généré que lorsque la vente est entièrement payée.',
      });
      return;
    }
    setActionsVisible(false);
    setBusy(true);
    try {
      const json = await generateDocumentFromSale(saleId, { document_type: 'delivery_note' });
      const doc = json?.data ?? json;
      await load();
      setAlert({
        title: 'Bon de livraison prêt',
        message: 'Le document de livraison a été généré et lié à cette vente.',
        doc,
      });
    } catch (e) {
      if (e instanceof ApiError && /existe déjà/i.test(e.message || '')) {
        const existing = await findDeliveryNoteForSale(saleId).catch(() => null);
        await load();
        if (existing) {
          setAlert({ title: 'Bon de livraison', message: 'Ce bon de livraison existe déjà.', doc: existing });
        } else {
          setAlert({ title: 'Bon de livraison', message: "Le document existe déjà mais n'a pas pu être retrouvé automatiquement." });
        }
      } else {
        setAlert({
          title: 'Bon de livraison',
          message: e instanceof ApiError ? e.message : 'Impossible de générer le bon de livraison.',
        });
      }
    } finally {
      setBusy(false);
    }
  }

  async function doCancel() {
    setBusy(true);
    try {
      await cancelSale(saleId, { reason: 'Annulation web' });
      setConfirmCancel(false);
      await load();
      setAlert({
        title: 'Vente annulée',
        message: 'La vente a été annulée et le stock a été remis si les articles étaient stockés.',
      });
    } catch (e) {
      setConfirmCancel(false);
      setAlert({ title: 'Échec', message: e instanceof ApiError ? e.message : 'Erreur réseau.' });
    } finally {
      setBusy(false);
    }
  }

  if (loading && !sale) {
    return (
      <>
        <PageHeader title="Détail vente" backTo={backTo} />
        <Spinner />
      </>
    );
  }

  if (error && !sale) {
    return (
      <>
        <PageHeader title="Détail vente" backTo={backTo} />
        <CenterMessage
          message={error}
          action={
            <button type="button" onClick={load} className="text-sm font-semibold text-emerald cursor-pointer">
              Réessayer
            </button>
          }
        />
      </>
    );
  }

  if (!sale) return null;

  const cancelled = sale.is_cancelled;

  async function handlePrint() {
    if (!printerReady || !sale) return;
    const doc = documents.find((d) => d.document_type === 'receipt');
    if (!doc?.id) {
      setAlert({ title: 'Impression', message: 'Aucun reçu disponible pour cette vente.' });
      return;
    }
    setIsPrinting(true);
    try {
      const prefs = loadPrinterPrefs(shop?.id);
      const { ok, error } = await printReceiptViaBackend(doc.id, { print: printerPrint, paperWidth: prefs.paperWidth });
      if (!ok) setAlert({ title: "Erreur d'impression", message: error ?? "L'impression a échoué." });
    } finally {
      setIsPrinting(false);
    }
  }

  // « Imprimer le bon de cuisine » : toujours disponible quand une imprimante
  // Cuisine est affectée (indispensable si son impression automatique est coupée).
  async function handlePrintKitchen() {
    if (!sale || isPrintingKitchen) return;
    setIsPrintingKitchen(true);
    try {
      const prefs = loadPrinterPrefs(shop?.id);
      if (!prefs.cuisine.categories.length) {
        setAlert({
          title: 'Bon de cuisine',
          message: "Aucune catégorie n'est cochée pour la cuisine. Choisissez-les dans Paramètres › Imprimantes.",
        });
        return;
      }
      if (!printers.cuisine.isReady) {
        const res = await ensureConnected('cuisine');
        if (!res?.ok) {
          setAlert({ title: 'Imprimante cuisine', message: res?.error || "Impossible de se connecter à l'imprimante cuisine." });
          return;
        }
      }
      const result = await printKitchenTicket({
        print: (bytes) => printerPrint(bytes, 'cuisine'),
        saleId: sale.id,
        categories: prefs.cuisine.categories,
        paperWidth: prefs.cuisine.paperWidth,
        charset: prefs.charset,
      });
      if (result?.skipped) {
        setAlert({ title: 'Bon de cuisine', message: 'Rien à préparer : cette vente ne contient aucun produit non stockable des catégories cochées.' });
      } else if (!result?.ok) {
        setAlert({ title: "Erreur d'impression", message: result?.error ?? "L'impression du bon de cuisine a échoué." });
      }
    } finally {
      setIsPrintingKitchen(false);
    }
  }
  const remaining = Number(sale.remaining_amount ?? 0);
  const primaryDoc = documents.find((d) => d.document_type === 'invoice' || d.document_type === 'receipt');
  const psLabel = (() => {
    if (sale.payment_status === 'paid') return 'Payée';
    if (sale.payment_status !== 'partial') return PAYMENT_META[sale.payment_status]?.label ?? 'Non payée';
    if (!primaryDoc) return 'Acompte';
    const paidAmt = Number(primaryDoc.paid_amount ?? 0);
    const deposit = Number(primaryDoc.deposit_amount ?? 0);
    if (deposit > 0 && paidAmt > deposit) return 'Acompte · Encaissé';
    if (deposit > 0) return 'Acompte';
    return 'Encaissé';
  })();
  const psMeta = PAYMENT_META[sale.payment_status] ?? PAYMENT_META.unpaid;
  const typeMeta = SALE_TYPE_META[sale.sale_type] ?? SALE_TYPE_META.normal;
  const isProforma = sale.sale_type === 'proforma';
  const receiptDoc = documents.find((doc) => doc.document_type === 'receipt');
  const hasReceipt = Boolean(receiptDoc);
  const hasInvoice = documents.some((doc) => doc.document_type === 'invoice');
  const deliveryDoc = documents.find((doc) => doc.document_type === 'delivery_note');
  const hasDeliveryNote = Boolean(deliveryDoc);
  const primaryDocument =
    documents.find((doc) => doc.document_type === 'invoice') ||
    receiptDoc ||
    documents.find((doc) => doc.document_type === 'proforma') ||
    deliveryDoc ||
    null;
  const pm = sale.payment_method ? PAYMENT_METHODS.find((m) => m.key === sale.payment_method) : null;
  const deliveryBlocked = !hasDeliveryNote && remaining > 0;

  const docBtn = 'flex flex-col items-center gap-0.5 rounded-xl border border-border px-2 py-3 cursor-pointer hover:bg-light-gray disabled:opacity-50 disabled:cursor-not-allowed';

  return (
    <>
      <PageHeader
        title="Détail de la vente"
        subtitle={sale.customer_name || 'Sans client'}
        backTo={backTo}
        actions={
          <button
            type="button"
            onClick={() => setActionsVisible(true)}
            className="px-3 py-2 rounded-xl bg-white border border-border text-navy text-sm font-medium cursor-pointer hover:bg-light-gray"
          >
            ⋮ Actions
          </button>
        }
      />

      <div className="lg:grid lg:grid-cols-2 lg:gap-5 lg:items-start">
        <div className="min-w-0">
          {/* ── Carte hero ── */}
          <div className="bg-navy text-white rounded-2xl p-5 mb-4">
            <div className="flex items-center gap-3">
              <span className="size-11 rounded-full bg-white/15 flex items-center justify-center text-lg font-bold">
                {(sale.customer_name || 'C')[0].toUpperCase()}
              </span>
              <div className="min-w-0">
                <p className="font-semibold truncate">{sale.customer_name || 'Sans client'}</p>
                <p className="text-xs text-white/70">{fmtDateLong(sale.created_at)}</p>
              </div>
            </div>
            <p className="text-3xl font-bold mt-4">{formatGnf(Number(sale.total_amount))}</p>
            {remaining > 0 && !cancelled ? (
              <p className="text-sm text-amber-300 mt-1">Reste à payer : {formatGnf(remaining)}</p>
            ) : null}
            <div className="flex flex-wrap gap-2 mt-3">
              {cancelled ? (
                <Badge bg="#F1F5F9" color="#64748B">
                  ✕ Annulée
                </Badge>
              ) : (
                <Badge bg={psMeta.bg} color={psMeta.color}>
                  {psMeta.icon} {psLabel}
                </Badge>
              )}
              <Badge bg={typeMeta.bg} color={typeMeta.color}>
                {typeMeta.label}
              </Badge>
              {sale.payment_method ? (
                <Badge bg={pm ? `${pm.color}22` : '#F1F5F9'} color={pm?.color || '#475569'}>
                  {pm?.icon || '💵'} {pm?.label || sale.payment_method}
                </Badge>
              ) : null}
            </div>
          </div>

          {/* ── Récapitulatif financier ── */}
          <Card title="Récapitulatif financier" icon="🧮">
            <InfoRow label="Sous-total HT" value={formatGnf(Number(sale.subtotal))} />
            {Number(sale.discount_amount) > 0 ? (
              <InfoRow label="Remise" value={`- ${formatGnf(Number(sale.discount_amount))}`} valueStyle={{ color: '#DC2626' }} />
            ) : null}
            {Number(sale.tax_amount) > 0 ? <InfoRow label="Taxes" value={formatGnf(Number(sale.tax_amount))} /> : null}
            <InfoRow label="TOTAL TTC" value={formatGnf(Number(sale.total_amount))} valueClass="text-navy text-base font-bold" />
            <InfoRow label="Déjà payé" value={formatGnf(Number(sale.amount_paid))} valueStyle={{ color: '#16A34A' }} />
            <InfoRow
              label="Reste à payer"
              value={formatGnf(remaining)}
              valueClass="font-bold"
              valueStyle={{ color: remaining > 0 ? '#DC2626' : '#16A34A' }}
            />
            {sale.payment_method ? <InfoRow label="Moyen de paiement" value={pm?.label || sale.payment_method} /> : null}
          </Card>

          {/* ── Pièce de vente ── */}
          <Card title="Pièce de vente" icon="📄">
            <p className="text-xs text-muted mb-3">
              La vente doit toujours rester lisible comme une facture, un reçu ou un proforma pour remplacer les cahiers de dettes.
            </p>
            {primaryDocument ? (
              <DocumentRow doc={primaryDocument} onOpen={openDocument} />
            ) : (
              <p className="rounded-xl bg-light-gray p-3 text-sm text-muted">Aucune pièce générée pour cette vente pour le moment.</p>
            )}
          </Card>

          {/* ── Articles ── */}
          {(sale.items || []).length > 0 ? (
            <Card title="Articles" icon="📦">
              <div className="divide-y divide-border">
                {sale.items.map((item, idx) => (
                  <div key={item.id || idx} className="flex items-center gap-3 py-2.5">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-navy truncate">{item.designation || 'Article'}</p>
                      <p className="text-xs text-muted">
                        {item.quantity} × {formatGnf(Number(item.unit_price))}
                      </p>
                    </div>
                    <p className="text-sm font-bold text-navy whitespace-nowrap">
                      {formatGnf(Number(item.total_price ?? Number(item.quantity) * Number(item.unit_price)))}
                    </p>
                  </div>
                ))}
              </div>
            </Card>
          ) : null}
        </div>

        <div className="min-w-0">
          {/* ── Paiement ── */}
          {!cancelled && remaining > 0 ? (
            <Card title="Encaisser un paiement" icon="💰">
              {!showPayForm ? (
                <button
                  type="button"
                  onClick={() => setShowPayForm(true)}
                  className="w-full py-3 rounded-xl bg-emerald text-white font-semibold cursor-pointer"
                >
                  💵 Encaisser {formatGnf(remaining)}
                </button>
              ) : (
                <>
                  <FieldLabel>Montant à encaisser (GNF)</FieldLabel>
                  <AmountField value={payAmount} onChange={setPayAmount} placeholder={String(remaining)} />
                  <div className="mt-3">
                    <FieldLabel>Moyen de paiement</FieldLabel>
                    <div className="grid grid-cols-2 gap-2">
                      {PAYMENT_METHODS.map((m) => {
                        const active = payMethod === m.key;
                        return (
                          <button
                            key={m.key}
                            type="button"
                            onClick={() => setPayMethod(m.key)}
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
                  </div>
                  <div className="flex gap-2 mt-4">
                    <button
                      type="button"
                      onClick={() => {
                        setShowPayForm(false);
                        setPayAmount(String(remaining));
                      }}
                      className="flex-1 py-3 rounded-xl border border-border text-muted font-medium cursor-pointer hover:bg-light-gray"
                    >
                      Annuler
                    </button>
                    <button
                      type="button"
                      onClick={onPay}
                      disabled={busy}
                      className="flex-[2] py-3 rounded-xl bg-emerald text-white font-semibold disabled:opacity-50 cursor-pointer"
                    >
                      {busy ? 'Enregistrement…' : 'Valider le paiement'}
                    </button>
                  </div>
                </>
              )}
            </Card>
          ) : null}

          {/* ── Documents liés ── */}
          {documents.length > 0 ? (
            <Card title="Documents liés" icon="🗂️">
              <p className="text-xs text-muted mb-3">
                Chaque vente conserve ses justificatifs sans duplication. Ouvrez-les pour consulter, télécharger ou imprimer.
              </p>
              <div className="space-y-2">
                {documents.map((doc) => (
                  <DocumentRow key={doc.id || doc.number} doc={doc} onOpen={openDocument} />
                ))}
              </div>
            </Card>
          ) : null}

          {/* ── Générer un document ── */}
          {!cancelled && !isProforma ? (
            <Card title="Générer un document" icon="📄">
              <p className="text-xs text-muted mb-3">
                Générez un document unique lié à cette vente. Les paiements partiels mettront automatiquement le reste à jour.
              </p>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => (hasReceipt ? openExistingDocument('receipt') : onDoc('receipt'))}
                  className={docBtn}
                >
                  <span className="text-lg">🧾</span>
                  <span className="text-[13px] font-semibold text-emerald text-center">{hasReceipt ? 'Ouvrir le reçu' : 'Reçu'}</span>
                  <span className="text-[11px] text-muted text-center">{hasReceipt ? 'Document déjà généré' : 'Format court'}</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => (hasInvoice ? openExistingDocument('invoice') : onDoc('invoice'))}
                  className={docBtn}
                >
                  <span className="text-lg">📄</span>
                  <span className="text-[13px] font-semibold text-center" style={{ color: '#4F46E5' }}>
                    {hasInvoice ? 'Ouvrir la facture' : 'Facture'}
                  </span>
                  <span className="text-[11px] text-muted text-center">{hasInvoice ? 'Document déjà généré' : 'Format complet'}</span>
                </button>
                <button
                  type="button"
                  disabled={busy || deliveryBlocked}
                  onClick={() => (deliveryDoc ? openDocument(deliveryDoc) : onGenerateDeliveryNote())}
                  className={docBtn}
                >
                  <span className="text-lg">🚚</span>
                  <span className="text-[13px] font-semibold text-center" style={{ color: deliveryBlocked ? '#64748B' : '#D97706' }}>
                    {hasDeliveryNote ? 'Ouvrir BL' : 'Bon de livraison'}
                  </span>
                  <span className="text-[11px] text-muted text-center">
                    {hasDeliveryNote ? 'Document déjà généré' : remaining > 0 ? 'Vente non soldée' : 'Livraison'}
                  </span>
                </button>
              </div>
            </Card>
          ) : null}

          {/* ── Impression thermique (imprimante Caisse) ── */}
          {!cancelled && !isProforma && printerReady ? (
            <button
              type="button"
              onClick={handlePrint}
              disabled={busy || isPrinting}
              className="w-full mb-3 py-3 rounded-xl bg-emerald text-white font-semibold cursor-pointer disabled:opacity-50"
            >
              {isPrinting ? 'Impression en cours…' : '🖨️ Imprimer le reçu'}
            </button>
          ) : null}

          {/* ── Bon de cuisine (imprimante Cuisine) ── */}
          {!cancelled && !isProforma && kitchenEnabled && printers.cuisine.savedDevice ? (
            <button
              type="button"
              onClick={handlePrintKitchen}
              disabled={busy || isPrintingKitchen}
              className="w-full mb-3 py-3 rounded-xl text-white font-semibold cursor-pointer disabled:opacity-50"
              style={{ backgroundColor: '#C2410C' }}
            >
              {isPrintingKitchen ? 'Impression en cours…' : '🧑‍🍳 Imprimer le bon de cuisine'}
            </button>
          ) : null}

          {/* ── Reçu (aperçu serveur) ── */}
          {!cancelled && !isProforma && receiptDoc ? (
            <button
              type="button"
              onClick={() => openDocument(receiptDoc)}
              disabled={busy}
              className="w-full mb-3 py-3 rounded-xl bg-navy text-white font-semibold cursor-pointer disabled:opacity-50"
            >
              🖨️ Voir / imprimer le reçu
            </button>
          ) : null}

          {!cancelled ? (
            <button
              type="button"
              onClick={() => setConfirmCancel(true)}
              disabled={busy}
              className="w-full mb-6 py-3 rounded-xl border border-danger text-danger font-semibold cursor-pointer hover:bg-danger-bg-soft disabled:opacity-50"
            >
              ⊗ Annuler la vente
            </button>
          ) : (
            <div className="flex items-center gap-2 rounded-xl p-3 mb-6 text-sm font-medium" style={{ backgroundColor: '#FEF2F2', color: '#B91C1C' }}>
              🚫 Cette vente a été annulée.
            </div>
          )}
        </div>
      </div>

      {/* ── Actions sur la vente ── */}
      <AppModal visible={actionsVisible} onClose={() => setActionsVisible(false)} title="Actions sur la vente">
        <p className="text-sm text-muted mb-3">Gérez le paiement, la livraison et l'annulation depuis un seul menu.</p>
        {[
          {
            icon: '💰',
            title: 'Ajouter un paiement',
            subtitle: 'Enregistrer un paiement partiel et recalculer le reste à payer.',
            disabled: cancelled || remaining <= 0 || isProforma,
            onPress: () => {
              setActionsVisible(false);
              setShowPayForm(true);
            },
          },
          {
            icon: '🚚',
            title: hasDeliveryNote ? 'Ouvrir le bon de livraison' : 'Générer bon de livraison',
            subtitle: 'Créer un document de livraison imprimable lié à cette vente.',
            disabled: cancelled,
            onPress: () => {
              if (deliveryDoc) {
                setActionsVisible(false);
                openDocument(deliveryDoc);
                return;
              }
              onGenerateDeliveryNote();
            },
          },
          {
            icon: '⊗',
            title: 'Annuler la facture',
            subtitle: 'Annuler la vente et remettre le stock automatiquement.',
            danger: true,
            disabled: cancelled,
            onPress: () => {
              setActionsVisible(false);
              setConfirmCancel(true);
            },
          },
        ].map((item) => (
          <button
            key={item.title}
            type="button"
            disabled={item.disabled}
            onClick={item.onPress}
            className="w-full flex items-center gap-3 rounded-xl px-2 py-3 text-left cursor-pointer hover:bg-light-gray disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <span
              className="size-9 rounded-lg flex items-center justify-center flex-shrink-0"
              style={{ backgroundColor: item.danger ? '#FEE2E2' : '#F1F5F9' }}
            >
              {item.icon}
            </span>
            <span className="flex-1 min-w-0">
              <span className={`block text-sm font-semibold ${item.danger ? 'text-danger' : 'text-navy'}`}>{item.title}</span>
              <span className="block text-xs text-muted">{item.subtitle}</span>
            </span>
            <span className="text-muted">›</span>
          </button>
        ))}
        <button
          type="button"
          onClick={() => setActionsVisible(false)}
          className="w-full mt-2 py-3 rounded-xl border border-border text-muted font-medium cursor-pointer hover:bg-light-gray"
        >
          Fermer
        </button>
      </AppModal>

      <ConfirmModal
        visible={confirmCancel}
        title="Annuler la vente ?"
        message="Cette action est irréversible. Les mouvements de stock seront restaurés si applicable."
        confirmText="Confirmer l'annulation"
        destructive
        busy={busy}
        onConfirm={doCancel}
        onClose={() => setConfirmCancel(false)}
      />

      <AppModal visible={Boolean(alert)} onClose={() => setAlert(null)} title={alert?.title}>
        <p className="text-sm text-muted whitespace-pre-line">{alert?.message}</p>
        <div className="flex gap-2 mt-5">
          <button
            type="button"
            onClick={() => setAlert(null)}
            className={`flex-1 py-3 rounded-xl font-semibold cursor-pointer ${alert?.doc ? 'border border-border text-muted' : 'bg-emerald text-white'}`}
          >
            {alert?.doc ? 'Fermer' : 'OK'}
          </button>
          {alert?.doc?.id ? (
            <button
              type="button"
              onClick={() => {
                const doc = alert.doc;
                setAlert(null);
                openDocument(doc);
              }}
              className="flex-1 py-3 rounded-xl bg-emerald text-white font-semibold cursor-pointer"
            >
              Ouvrir
            </button>
          ) : null}
        </div>
      </AppModal>

      <AppToast {...toast} />
    </>
  );
}

export function SaleDetailPage() {
  const { saleId } = useParams();
  return <ModulePage>{(shop) => <SaleDetail key={saleId} saleId={saleId} shop={shop} />}</ModulePage>;
}
