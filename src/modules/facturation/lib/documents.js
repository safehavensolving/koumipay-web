/**
 * Libellés, statuts et utilitaires des documents — portage de
 * koumi-pay/src/utils/documentExport.js, salesDocuments.js et du
 * `PAYMENT_METHODS` de NouvelleDepenseScreen (sans dépendance RN).
 */

export const PAYMENT_METHODS = [
  { key: 'cash', label: 'Espèces', icon: '💵', color: '#16A34A' },
  { key: 'mobile_money', label: 'Paiement électronique', icon: '📱', color: '#7C3AED' },
  { key: 'bank_transfer', label: 'Virement bancaire', icon: '🏦', color: '#1D4ED8' },
  { key: 'other', label: 'Autre', icon: '•••', color: '#475569' },
];

export function paymentMethodMeta(key) {
  return PAYMENT_METHODS.find((m) => m.key === key) || null;
}

export function formatDocumentDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleDateString('fr-FR');
}

export function documentTypeLabel(doc) {
  return (
    doc?.document_type_label ||
    (doc?.document_type === 'receipt'
      ? 'Reçu'
      : doc?.document_type === 'invoice'
        ? 'Facture'
        : doc?.document_type === 'proforma'
          ? 'Proforma'
          : doc?.document_type === 'delivery_note'
            ? 'Bon de livraison'
            : 'Document')
  );
}

export function documentStatusLabel(doc) {
  if (doc?.status === 'paid') return 'Payé';
  if (doc?.status === 'draft') return 'Devis';
  if (doc?.status === 'cancelled') return 'Annulé';
  if (doc?.status === 'partially_paid') {
    const paid = Number(doc?.paid_amount ?? 0);
    const deposit = Number(doc?.deposit_amount ?? 0);
    if (deposit > 0 && paid > deposit) return 'Acompte · Encaissé';
    if (deposit > 0) return 'Acompte';
    return 'Encaissé';
  }
  return 'Émis';
}

/** Couleurs du badge de statut (Facturation / fiche document). */
export const DOC_STATUS_META = {
  paid: { color: '#16A34A', bg: '#DCFCE7' },
  partially_paid: { color: '#D97706', bg: '#FEF3C7' },
  issued: { color: '#DC2626', bg: '#FEE2E2' },
  draft: { color: '#7C3AED', bg: '#EDE9FE' },
  cancelled: { color: '#94A3B8', bg: '#F1F5F9' },
};

export const DOC_TYPE_ICON = {
  invoice: '📄',
  receipt: '🧾',
  proforma: '📝',
  delivery_note: '🚚',
};

export function docTypeIcon(doc) {
  if (doc?.status === 'cancelled') return '🚫';
  return DOC_TYPE_ICON[doc?.document_type] || '📄';
}

/** Montant abrégé des cartes de stats : « 162,3 M », « 450 K », « 1,2 Md ». */
export function formatGnfCompact(amount) {
  const n = Math.round(Number(amount) || 0);
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  const trim = (v) => String(v).replace('.', ',').replace(/,0$/, '');
  if (abs >= 1_000_000_000) return `${sign}${trim((abs / 1_000_000_000).toFixed(1))} Md`;
  if (abs >= 1_000_000) return `${sign}${trim((abs / 1_000_000).toFixed(1))} M`;
  if (abs >= 100_000) return `${sign}${trim(Math.round(abs / 1_000))} K`;
  return `${sign}${abs.toLocaleString('fr-GN')}`;
}

// ── Rattachement documents ↔ ventes ───────────────────────────────────────────
export function resolveSaleIdFromDocument(doc) {
  return String(
    doc?.sale_id ||
      doc?.source_sale_id ||
      doc?.related_sale_id ||
      doc?.origin_sale_id ||
      doc?.sale_uuid ||
      doc?.source_sale_uuid ||
      doc?.sale_reference_id ||
      doc?.parent_sale_id ||
      doc?.sale?.id ||
      doc?.sale?.uuid ||
      ''
  ).trim();
}

export function indexDocumentsBySale(documents = []) {
  return documents.reduce((acc, doc) => {
    const saleId = resolveSaleIdFromDocument(doc);
    if (!saleId) return acc;
    if (!acc[saleId]) acc[saleId] = [];
    acc[saleId].push(doc);
    return acc;
  }, {});
}

/** Dédoublonne par identifiant (un document peut revenir dans deux listes). */
export function uniqueById(list) {
  const seen = new Set();
  return list.filter((d) => {
    const k = String(d?.id ?? d?.number ?? '');
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

// ── Export CSV (mêmes colonnes que le mobile) ─────────────────────────────────
function toAmount(value) {
  const parsed = Number(value || 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function exportDocumentsCsv(documents, filename = 'facturation-export.csv') {
  const header = ['Numero', 'Type', 'Statut', 'Client', 'Date', 'Total_GNF', 'Paye_GNF', 'Reste_GNF'];
  const rows = documents.map((doc) => [
    String(doc?.number ?? '').trim(),
    documentTypeLabel(doc),
    documentStatusLabel(doc),
    String(doc?.customer_name ?? '').trim(),
    formatDocumentDate(doc?.issue_date || doc?.created_at),
    String(toAmount(doc?.total_amount)),
    String(toAmount(doc?.paid_amount)),
    String(toAmount(doc?.remaining_amount)),
  ]);
  const csv = [header, ...rows]
    .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
    .join('\n');
  // BOM : Excel ouvre ainsi correctement les accents.
  const blob = new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Texte brut d'un reçu / proforma pour « Partager texte » (copie de buildReceiptText, sans branding local). */
export function buildReceiptText(doc, { brandName, amountInWords } = {}) {
  const sep = '---------------------------------';
  const lines = [
    brandName || doc?.shop_name || 'KOUMI',
    `${documentTypeLabel(doc)} : ${doc?.number || '—'}`,
    `Date : ${formatDocumentDate(doc?.issue_date || doc?.created_at)}`,
  ];
  if (String(doc?.customer_name || '').trim()) lines.push(`Client : ${String(doc.customer_name).trim()}`);
  if (String(doc?.customer_phone || '').trim()) lines.push(`Téléphone : ${String(doc.customer_phone).trim()}`);
  lines.push(sep);
  for (const line of doc?.lines || []) {
    const qty = Number(line?.quantity || 0);
    const description = String(line?.description || 'Article').trim();
    const total = toAmount(line?.total_price || qty * toAmount(line?.unit_price));
    lines.push(`${description} x${qty} = ${Math.round(total).toLocaleString('fr-GN')} GNF`);
  }
  lines.push(sep);
  lines.push(`Total : ${Math.round(toAmount(doc?.total_amount)).toLocaleString('fr-GN')} GNF`);
  if (doc?.document_type === 'receipt' && amountInWords) lines.push(amountInWords);
  lines.push(`Payé : ${Math.round(toAmount(doc?.paid_amount)).toLocaleString('fr-GN')} GNF`);
  lines.push(`Reste : ${Math.round(toAmount(doc?.remaining_amount)).toLocaleString('fr-GN')} GNF`);
  lines.push(String(doc?.footer_note || '').trim() || 'Merci');
  return lines.join('\n');
}
