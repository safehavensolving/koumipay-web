/**
 * Fiche d'un document — portage de koumi-pay/src/screens/InvoiceDetailScreen.js.
 * Paiements, annulation, conversion proforma → facture, bon de livraison,
 * envoi du lien par SMS, aperçu / téléchargement / impression du rendu serveur,
 * période de séjour des chambres (hôtel).
 *
 * Reçu : impression thermique Bluetooth (ESC/POS du serveur) quand
 * l'imprimante Caisse est connectée, comme sur le mobile ; sinon renvoi vers
 * Paramètres › Imprimantes, ou impression de l'aperçu PNG par le navigateur.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AppButton, AppModal, AppToast, ConfirmModal, useToast } from '../../../components/ui';
import { CenterMessage, ModulePage, PageHeader, Spinner } from '../../../components/layout/ModulePage';
import { copyToClipboard } from '../../../utils/shareLinks';
import { formatGnf } from '../../../utils/money';
import { usePrinter } from '../../printer/PrinterContext';
import { loadPrinterPrefs, printInvoiceDoc } from '../../printer/thermalPrinter';
import { isValidGuineaE164, normalizeGuineaPhone } from '../../../utils/phone';
import {
  cancelInvoice,
  convertProformaToInvoice,
  createDeliveryNote,
  getInvoice,
  payInvoice,
  shareInvoiceBySms,
} from '../api';
import {
  DOC_STATUS_META,
  PAYMENT_METHODS,
  buildReceiptText,
  documentStatusLabel,
  documentTypeLabel,
  formatDocumentDate,
  paymentMethodMeta,
} from '../lib/documents';
import { formatAmountInWordsFr } from '../lib/amountInWords';
import { loadDocumentRender, printBlob, receiptPaperWidth, safeFileName, shareOrDownload } from '../lib/invoicePdf';
import { INPUT_CLASS, Pill, Section } from '../components/common';
import { formatStay } from '../lib/stay';

const VARIANT_LABELS = { corporate: 'Élite', elite: 'Élite', pro: 'Pro', classique: 'Classique', signature: 'Signature' };

function templateLabel(doc) {
  const v = doc?.template_variant || '';
  if (v) return VARIANT_LABELS[v] || v;
  return doc?.template_label || doc?.template_definition?.label || 'Modèle';
}

/** 402 ou code `sms_credits_insufficient` : solde SMS épuisé. */
function isSmsCreditsError(e) {
  return Boolean(e && (e.status === 402 || e.firstCode === 'sms_credits_insufficient'));
}

function InfoRow({ label, value, tone, strong }) {
  return (
    <div className="flex justify-between gap-4 py-2 text-sm border-b border-border last:border-b-0">
      <span className="text-muted">{label}</span>
      <span className={`text-right ${strong ? 'font-bold text-base' : 'font-medium'} text-navy`} style={tone ? { color: tone } : undefined}>
        {value}
      </span>
    </div>
  );
}

function ActionButton({ icon, label, onPress, primary, disabled }) {
  return (
    <button
      type="button"
      onClick={onPress}
      disabled={disabled}
      className={`flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold border transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
        primary ? 'bg-emerald border-emerald text-white hover:bg-emerald/90' : 'bg-white border-border text-navy hover:bg-light-gray'
      }`}
    >
      <span aria-hidden>{icon}</span>
      <span className="truncate">{label}</span>
    </button>
  );
}

function Metric({ label, value, tone }) {
  return (
    <div className="flex-1 min-w-0 rounded-xl bg-white/10 p-3">
      <p className="text-[11px] uppercase tracking-wide text-white/70">{label}</p>
      <p className="text-lg sm:text-xl font-bold truncate" style={tone ? { color: tone } : undefined} title={value}>
        {value}
      </p>
      <p className="text-[11px] text-white/50">GNF</p>
    </div>
  );
}

function amount(v) {
  return Math.round(Number(v) || 0).toLocaleString('fr-GN');
}

function InvoiceDetail({ invoiceId }) {
  const navigate = useNavigate();
  const { toast, showToast } = useToast();

  const [doc, setDoc] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [processing, setProcessing] = useState(false);
  const [sendingSms, setSendingSms] = useState(false);
  const [showPayForm, setShowPayForm] = useState(false);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('cash');
  const [confirm, setConfirm] = useState(null); // 'cancel' | 'convert'
  const [dialog, setDialog] = useState(null); // { title, message, actions }
  const { isReady: printerReady, print: printerPrint } = usePrinter();

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const json = await getInvoice(invoiceId);
      setDoc(json?.data ?? json);
    } catch (e) {
      setLoadError(e?.status === 404 ? 'Document introuvable.' : e?.message || 'Document introuvable.');
    } finally {
      setLoading(false);
    }
  }, [invoiceId]);

  useEffect(() => {
    load();
  }, [load]);

  const meta = DOC_STATUS_META[doc?.status] || DOC_STATUS_META.issued;
  const isProforma = doc?.document_type === 'proforma';
  const isDeliveryNote = doc?.document_type === 'delivery_note';
  const isReceipt = doc?.document_type === 'receipt';
  const canPay = doc && !isProforma && !isDeliveryNote && doc.status !== 'paid' && doc.status !== 'cancelled';
  const canCancel = doc && doc.status !== 'cancelled';
  const canConvert = doc && isProforma && doc.status !== 'cancelled';
  const canShareText = doc && (isReceipt || isProforma);
  // La facture crée déjà son bon de livraison ; le bouton reste un filet idempotent.
  const canGenerateDeliveryNote = doc && doc.document_type === 'invoice' && doc.status !== 'cancelled';

  const clientPhoneE164 = useMemo(() => {
    if (!doc?.customer_phone) return '';
    const n = normalizeGuineaPhone(doc.customer_phone);
    return isValidGuineaE164(n) ? n : '';
  }, [doc?.customer_phone]);
  const canShareInvoiceSms = doc && doc.document_type === 'invoice' && Boolean(clientPhoneE164) && Boolean(doc.public_url);
  const canSharePaymentSms = canShareInvoiceSms && Number(doc?.paid_amount ?? 0) > 0;

  const sendInvoiceSms = useCallback(
    async (messageType = 'invoice', targetDoc = doc) => {
      const n = normalizeGuineaPhone(targetDoc?.customer_phone || '');
      const targetPhone = isValidGuineaE164(n) ? n : '';
      if (!targetDoc || !targetPhone || sendingSms) return;
      setSendingSms(true);
      try {
        // Le serveur génère lui-même le PDF servi par le lien public.
        await shareInvoiceBySms(targetDoc.id, { message_type: messageType });
        const what =
          messageType === 'payment'
            ? 'Le SMS de paiement'
            : messageType === 'updated'
              ? 'Le SMS de mise à jour'
              : 'Le lien de facture';
        showToast({ message: `${what} a été envoyé au ${targetPhone}.`, type: 'success' });
      } catch (e) {
        if (isSmsCreditsError(e)) {
          setDialog({
            title: 'Solde SMS insuffisant',
            message:
              'Votre solde SMS est à 0. Rechargez vos SMS pour envoyer ce lien de facture.',
            actions: [{ label: 'Recharger', onPress: () => navigate('/sms/recharge') }],
          });
          return;
        }
        showToast({ message: e?.message || "Impossible d'envoyer le SMS. Réessayez.", type: 'error' });
      } finally {
        setSendingSms(false);
      }
    },
    [doc, sendingSms, showToast]
  );

  const withRender = useCallback(
    async (fn) => {
      if (!doc?.id || processing) return;
      setProcessing(true);
      try {
        await fn(await loadDocumentRender(doc));
      } catch (e) {
        showToast({ message: e?.message || 'Impossible de charger le document.', type: 'error' });
      } finally {
        setProcessing(false);
      }
    },
    [doc, processing, showToast]
  );

  const onSharePdf = () =>
    withRender(async ({ blob, ext }) => {
      const res = await shareOrDownload(blob, safeFileName(doc.number || doc.id, ext), doc.number || documentTypeLabel(doc));
      if (res === 'downloaded') showToast({ message: 'Document téléchargé.', type: 'success' });
    });

  const printWithBrowser = () => withRender(({ blob, kind }) => printBlob(blob, { kind, paperWidth: receiptPaperWidth() }));

  // Reçu → ESC/POS via Bluetooth, jamais le dialogue du navigateur quand
  // l'imprimante thermique est là (koumi-pay InvoiceDetailScreen.onPrint).
  const onPrint = async () => {
    if (!doc || processing) return;
    if (!isReceipt) {
      printWithBrowser();
      return;
    }
    if (printerReady) {
      setProcessing(true);
      try {
        const prefs = loadPrinterPrefs(doc.shop_id);
        const result = await printInvoiceDoc(doc, { print: printerPrint, paperWidth: prefs.paperWidth, charset: prefs.charset });
        if (!result?.ok) showToast({ message: result?.error || "Erreur lors de l'envoi à l'imprimante.", type: 'error' });
      } finally {
        setProcessing(false);
      }
      return;
    }
    setDialog({
      title: 'Imprimante thermique requise',
      message:
        'Ce reçu est conçu pour une imprimante thermique 58mm/80mm.\n\nConnectez votre imprimante dans les Paramètres pour imprimer correctement.',
      actions: [
        { label: 'Paramètres', onPress: () => navigate('/account/imprimantes') },
        { label: 'Imprimer via le navigateur', onPress: printWithBrowser },
      ],
    });
  };

  const onShareText = async () => {
    const text = buildReceiptText(doc, {
      amountInWords: formatAmountInWordsFr(doc.total_amount, { documentType: 'receipt' }),
    });
    try {
      if (navigator.share) {
        await navigator.share({ title: doc.number || 'Reçu', text });
        return;
      }
    } catch (e) {
      if (e?.name === 'AbortError') return;
    }
    const ok = await copyToClipboard(text);
    showToast({ message: ok ? 'Texte copié dans le presse-papiers.' : 'Copie impossible.', type: ok ? 'success' : 'error' });
  };

  const onCopyPublicLink = async () => {
    const ok = await copyToClipboard(doc.public_url);
    showToast({ message: ok ? 'Lien de la facture copié.' : 'Copie impossible.', type: ok ? 'success' : 'error' });
  };

  async function handlePay() {
    const value = parseFloat(payAmount);
    if (!value || value <= 0) {
      showToast({ message: 'Montant invalide : entrez un montant positif.', type: 'error' });
      return;
    }
    setProcessing(true);
    try {
      const json = await payInvoice(invoiceId, { amount: value, payment_method: payMethod || 'cash' });
      const next = json?.data ?? json;
      setDoc(next);
      setShowPayForm(false);
      setPayAmount('');
      const phone = normalizeGuineaPhone(next?.customer_phone || '');
      const canNotify = next?.document_type === 'invoice' && isValidGuineaE164(phone);
      setDialog({
        title: 'Paiement enregistré',
        message: 'Le document a été mis à jour.',
        actions: canNotify ? [{ label: 'Envoyer un SMS', onPress: () => sendInvoiceSms('payment', next) }] : [],
      });
    } catch (e) {
      showToast({ message: e?.message || 'Erreur paiement.', type: 'error' });
    } finally {
      setProcessing(false);
    }
  }

  async function handleCancel() {
    setProcessing(true);
    try {
      const json = await cancelInvoice(invoiceId);
      setDoc(json?.data ?? json);
      setConfirm(null);
      showToast({ message: 'Document annulé.', type: 'success' });
    } catch (e) {
      showToast({ message: e?.message || 'Erreur.', type: 'error' });
    } finally {
      setProcessing(false);
    }
  }

  async function handleConvert() {
    setProcessing(true);
    try {
      const json = await convertProformaToInvoice(invoiceId);
      const next = json?.data ?? json;
      // Même identifiant, nouveau type et numéro : l'aperçu suit `document_updated_at`.
      setDoc(next);
      setConfirm(null);
      setDialog({ title: 'Facture créée', message: `Le proforma a été transformé en facture ${next?.number || ''}.` });
    } catch (e) {
      setConfirm(null);
      showToast({ message: e?.message || 'Impossible de transformer ce proforma.', type: 'error' });
    } finally {
      setProcessing(false);
    }
  }

  async function onGenerateDeliveryNote() {
    if (!doc || processing) return;
    setProcessing(true);
    try {
      const resp = await createDeliveryNote(doc.id);
      const deliveryDoc = resp?.data ?? resp;
      setDialog({
        title: 'Bon de livraison prêt',
        message: 'Le document de livraison a été généré et lié à cette facture.',
        actions: deliveryDoc?.id ? [{ label: 'Ouvrir', onPress: () => navigate(`/facturation/${deliveryDoc.id}`) }] : [],
      });
    } catch (e) {
      showToast({ message: e?.message || 'Impossible de générer le bon de livraison.', type: 'error' });
    } finally {
      setProcessing(false);
    }
  }

  if (loading) {
    return (
      <>
        <PageHeader title="Document" backTo="/facturation" />
        <Spinner />
      </>
    );
  }
  if (!doc) {
    return (
      <>
        <PageHeader title="Document" backTo="/facturation" />
        <CenterMessage
          title="Erreur"
          message={loadError || 'Document introuvable.'}
          action={<AppButton label="Réessayer" variant="secondary" size="sm" onPress={load} />}
        />
      </>
    );
  }

  const taxRateLabel = (() => {
    const rate = Number(doc.tax_rate);
    if (rate > 0) return rate;
    const ht = Math.max(0, Number(doc.subtotal_amount) - Number(doc.discount_amount));
    return ht > 0 ? Math.round((Number(doc.tax_amount) / ht) * 100 * 100) / 100 : 0;
  })();
  const pm = doc.payment_method ? paymentMethodMeta(doc.payment_method) : null;
  const saleId = doc.sale_id || doc.source_sale_id || '';

  return (
    <>
      <PageHeader title={doc.number} subtitle={documentTypeLabel(doc)} backTo="/facturation" />

      <div className="grid lg:grid-cols-[1fr_360px] gap-4 items-start">
        <div className="flex flex-col gap-4 min-w-0">
          <div className="bg-navy text-white rounded-3xl p-5">
            <div className="flex justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] uppercase tracking-widest text-white/70 font-semibold">{documentTypeLabel(doc)}</p>
                <p className="text-2xl font-bold mt-1 break-all">{doc.number}</p>
                {doc.customer_name ? <p className="text-sm mt-1">{doc.customer_name}</p> : null}
                <p className="text-xs text-white/60 mt-0.5">{formatDocumentDate(doc.issue_date || doc.created_at)}</p>
              </div>
              <div>
                <Pill label={documentStatusLabel(doc)} color={meta.color} bg={meta.bg} />
              </div>
            </div>

            <div className="flex gap-2 mt-4">
              {isDeliveryNote ? (
                <Metric label="Montant" value={amount(doc.total_amount)} />
              ) : (
                <>
                  <Metric label="TTC" value={amount(doc.total_amount)} />
                  <Metric label="Payé" value={amount(doc.paid_amount)} tone="#4ade80" />
                  <Metric
                    label="Reste"
                    value={amount(doc.remaining_amount)}
                    tone={Number(doc.remaining_amount) > 0 ? '#F59E0B' : '#ffffff'}
                  />
                </>
              )}
            </div>

            <p className="text-xs text-white/70 mt-3">
              {isDeliveryNote && doc.source_invoice_number
                ? `Facture associée : ${doc.source_invoice_number}`
                : isProforma
                  ? 'Ce devis est un document commercial sans impact comptable ni trésorerie.'
                  : "L'aperçu PDF et l'impression reprennent exactement le modèle sélectionné."}
            </p>
            {!isReceipt ? <p className="text-xs text-white/50 mt-1">Modèle actif : {templateLabel(doc)}</p> : null}
            {saleId ? (
              <Link to={`/ventes/${saleId}`} className="inline-block mt-3 text-xs font-semibold text-emerald hover:underline">
                Voir la vente liée →
              </Link>
            ) : null}
          </div>

          {showPayForm ? (
            <Section title="Paiement" hint="Enregistrez un acompte ou soldez la facture. Les proformas ne reçoivent pas de paiement.">
              <input
                className={INPUT_CLASS}
                inputMode="decimal"
                placeholder={`Max : ${formatGnf(doc.remaining_amount)}`}
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
              />
              <p className="text-xs text-muted mt-3 mb-2">Moyen de paiement</p>
              <div className="grid grid-cols-2 gap-2">
                {PAYMENT_METHODS.map((m) => {
                  const active = payMethod === m.key;
                  return (
                    <button
                      key={m.key}
                      type="button"
                      onClick={() => setPayMethod(m.key)}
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
              <div className="flex gap-2 mt-4">
                <AppButton label="Fermer" variant="ghost" className="flex-1" onPress={() => setShowPayForm(false)} />
                <AppButton
                  label={processing ? 'Envoi…' : 'Valider le paiement'}
                  className="flex-1"
                  loading={processing}
                  onPress={handlePay}
                />
              </div>
            </Section>
          ) : null}

          {doc.lines?.length ? (
            <Section title="Contenu du document">
              <div className="overflow-x-auto -mx-4 px-4">
                <table className="w-full text-sm min-w-[420px]">
                  <thead className="text-muted text-xs">
                    <tr className="border-b border-border">
                      <th className="text-left font-semibold py-2">Désignation</th>
                      <th className="text-right font-semibold py-2 w-14">Qté</th>
                      <th className="text-right font-semibold py-2">PU</th>
                      <th className="text-right font-semibold py-2">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {doc.lines.map((line, i) => (
                      <tr key={line.id || i} className="border-b border-border last:border-b-0 align-top">
                        <td className="py-2 text-navy">
                          {line.description}
                          {line.occupation?.start_date ? (
                            <span className="block text-xs text-emerald">
                              Séjour : {formatStay(line.occupation.start_date, line.occupation.end_date)}
                              {line.occupation.status === 'cancelled' ? ' · libérée' : ''}
                            </span>
                          ) : null}
                        </td>
                        <td className="py-2 text-right text-navy">{Number(line.quantity || 0)}</td>
                        <td className="py-2 text-right text-navy whitespace-nowrap">{formatGnf(line.unit_price)}</td>
                        <td className="py-2 text-right font-semibold text-navy whitespace-nowrap">{formatGnf(line.total_price)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Section>
          ) : null}

          <Section title="Récapitulatif financier">
            <InfoRow label="Sous-total HT" value={formatGnf(doc.subtotal_amount)} />
            {Number(doc.discount_amount) > 0 ? <InfoRow label="Remise" value={`- ${formatGnf(doc.discount_amount)}`} /> : null}
            {Number(doc.tax_amount) > 0 ? <InfoRow label={`TVA (${taxRateLabel}%)`} value={formatGnf(doc.tax_amount)} /> : null}
            <InfoRow label="TOTAL TTC" value={formatGnf(doc.total_amount)} strong />
            {isReceipt ? (
              <div className="py-2 border-b border-border">
                <p className="text-xs font-semibold text-muted">Montant en toutes lettres</p>
                <p className="text-sm text-navy italic mt-0.5">
                  {formatAmountInWordsFr(doc.total_amount, { documentType: 'receipt' })}
                </p>
              </div>
            ) : null}
            <InfoRow label="Payé" value={formatGnf(doc.paid_amount)} tone="#16a34a" />
            <InfoRow
              label="Reste à payer"
              value={formatGnf(doc.remaining_amount)}
              tone={Number(doc.remaining_amount) > 0 ? '#dc2626' : '#16a34a'}
            />
            {doc.payment_method ? <InfoRow label="Moyen de paiement" value={pm?.label || doc.payment_method} /> : null}
          </Section>

          <Section title="Informations document">
            <InfoRow label="Type" value={documentTypeLabel(doc)} />
            <InfoRow label="Statut" value={documentStatusLabel(doc)} />
            {doc.customer_name ? <InfoRow label="Client" value={doc.customer_name} /> : null}
            {doc.customer_phone ? <InfoRow label="Téléphone" value={doc.customer_phone} /> : null}
            <InfoRow label="Date" value={formatDocumentDate(doc.issue_date || doc.created_at)} />
            {doc.observations ? (
              <div className="pt-3">
                <p className="text-xs font-semibold text-muted">Observations</p>
                <p className="text-sm text-navy whitespace-pre-line mt-1">{doc.observations}</p>
              </div>
            ) : null}
            {doc.footer_note ? (
              <div className="pt-3">
                <p className="text-xs font-semibold text-muted">Note de bas de document</p>
                <p className="text-sm text-navy whitespace-pre-line mt-1">{doc.footer_note}</p>
              </div>
            ) : null}
          </Section>
        </div>

        <div className="lg:sticky lg:top-4">
          <Section
            title="Actions document"
            hint="Ouvrez l'aperçu PDF pour vérifier le rendu, puis partagez-le ou imprimez-le selon le besoin."
          >
            <div className="grid grid-cols-2 lg:grid-cols-1 gap-2">
              <ActionButton icon="👁️" label="Aperçu PDF" onPress={() => navigate(`/facturation/${doc.id}/apercu`)} />
              <ActionButton icon="⬇️" label="Partager PDF" onPress={onSharePdf} disabled={processing} />
              <ActionButton icon="🖨️" label="Imprimer" onPress={onPrint} disabled={processing} />
              {canShareText ? <ActionButton icon="📋" label="Partager texte" onPress={onShareText} /> : null}
              {canConvert ? (
                <ActionButton icon="🔁" label="Transformer en facture" primary onPress={() => setConfirm('convert')} disabled={processing} />
              ) : null}
              {canPay ? (
                <ActionButton icon="💰" label="Enregistrer paiement" primary onPress={() => setShowPayForm((v) => !v)} />
              ) : null}
              {canGenerateDeliveryNote ? (
                <ActionButton icon="🚚" label="Bon de livraison" onPress={onGenerateDeliveryNote} disabled={processing} />
              ) : null}
              {canShareInvoiceSms ? (
                <>
                  <ActionButton icon="💬" label={sendingSms ? 'Envoi…' : 'Lien SMS'} onPress={() => sendInvoiceSms('invoice')} disabled={sendingSms} />
                  <ActionButton icon="🔔" label={sendingSms ? 'Envoi…' : 'SMS mise à jour'} onPress={() => sendInvoiceSms('updated')} disabled={sendingSms} />
                </>
              ) : null}
              {canSharePaymentSms ? (
                <ActionButton icon="✅" label={sendingSms ? 'Envoi…' : 'SMS paiement'} onPress={() => sendInvoiceSms('payment')} disabled={sendingSms} />
              ) : null}
              {doc.public_url ? <ActionButton icon="🔗" label="Copier le lien" onPress={onCopyPublicLink} /> : null}
              {canCancel ? <ActionButton icon="🚫" label="Annuler" onPress={() => setConfirm('cancel')} disabled={processing} /> : null}
            </div>
            {isReceipt && !printerReady ? (
              <p className="text-xs text-muted mt-3">
                Aucune imprimante thermique connectée.{' '}
                <Link to="/account/imprimantes" className="text-emerald font-medium hover:underline">Connecter une imprimante</Link>
              </p>
            ) : null}
          </Section>
        </div>
      </div>

      <ConfirmModal
        visible={confirm === 'cancel'}
        title="Annuler"
        message="Confirmer l'annulation de ce document ?"
        confirmText="Annuler le document"
        destructive
        busy={processing}
        onConfirm={handleCancel}
        onClose={() => setConfirm(null)}
      />
      <ConfirmModal
        visible={confirm === 'convert'}
        title="Transformer en facture"
        message="Ce proforma sera transformé en facture définitive avec un nouveau numéro. Cette action est irréversible."
        confirmText="Transformer"
        busy={processing}
        onConfirm={handleConvert}
        onClose={() => setConfirm(null)}
      />
      <AppModal visible={Boolean(dialog)} onClose={() => setDialog(null)} title={dialog?.title}>
        <p className="text-sm text-muted whitespace-pre-line">{dialog?.message}</p>
        <div className="flex gap-2 mt-5">
          <AppButton label="Fermer" variant="ghost" className="flex-1" onPress={() => setDialog(null)} />
          {(dialog?.actions || []).map((a) => (
            <AppButton
              key={a.label}
              label={a.label}
              className="flex-1"
              onPress={() => {
                setDialog(null);
                a.onPress();
              }}
            />
          ))}
        </div>
      </AppModal>
      <AppToast {...toast} />
    </>
  );
}

export function InvoiceDetailPage() {
  const { invoiceId } = useParams();
  return <ModulePage wide>{() => <InvoiceDetail key={invoiceId} invoiceId={invoiceId} />}</ModulePage>;
}
