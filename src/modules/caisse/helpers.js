/**
 * Petites briques de la caisse, reprises telles quelles du mobile
 * (koumi-pay/src/screens/VenteRapideScreen.js, NouvelleDepenseScreen.js,
 * utils/decimalApi.js, utils/documentExport.js, components/AmountInput.js,
 * components/hotel/StayPeriodPicker.js, features/domains/domainConfig.js).
 */
import { normalizeSector } from '../../utils/sector';

export const SALE_TYPES = [
  { value: 'normal', label: 'Normale', icon: '✅', hint: 'Paiement immédiat' },
  { value: 'credit', label: 'Crédit', icon: '⏳', hint: 'Reste à payer' },
  { value: 'proforma', label: 'Proforma', icon: '📋', hint: 'Devis, sans impact' },
];

export const DOC_CHOICES = [
  { value: 'receipt', label: 'Reçu', icon: '🧾' },
  { value: 'invoice', label: 'Facture', icon: '📄' },
  { value: null, label: 'Aucun', icon: '⊘' },
];

export const PAYMENT_METHODS = [
  { key: 'cash', label: 'Espèces', icon: '💵', color: '#16A34A' },
  { key: 'mobile_money', label: 'Paiement électronique', icon: '📱', color: '#7C3AED' },
  { key: 'bank_transfer', label: 'Virement bancaire', icon: '🏦', color: '#1D4ED8' },
  { key: 'other', label: 'Autre', icon: '⋯', color: '#475569' },
];

export const SERVICE_COLOR = '#7C3AED';

export function isHotelSector(raw) {
  return normalizeSector(raw) === 'hotel';
}

export function createBlankLine(entryType = 'stock') {
  return {
    id: String(Date.now() + Math.random()),
    entryType,
    productId: null,
    shopId: null,
    label: '',
    qty: '1',
    unitPrice: '',
    unitCost: '',
    barcode: '',
    serviceMode: 'catalog',
    // Hôtel (Master 1 §4.1) : période de séjour de la chambre.
    stayStart: null,
    stayEnd: null,
  };
}

export function parseAmount(value) {
  return Math.max(0, parseFloat(String(value || '').replace(',', '.')) || 0);
}

/** Formate un nombre pour les champs `DecimalField` de l'API Koumi. */
export function toDecimalString(value) {
  const n = Number(String(value).replace(',', '.'));
  if (!Number.isFinite(n)) {
    return '0.00';
  }
  return n.toFixed(2);
}

// ── Saisie de montant (AmountInput mobile) ───────────────────────────────────
export function formatAmountDisplay(raw) {
  const str = String(raw ?? '').replace(/\s/g, '');
  if (!str) return '';
  const asNumber = parseFloat(str.replace(',', '.'));
  const digits = !Number.isNaN(asNumber) ? String(Math.round(asNumber)) : str.replace(/[^0-9]/g, '');
  if (!digits || digits === '0') return '';
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

export function parseAmountInput(formatted) {
  return String(formatted ?? '').replace(/[\s  ]/g, '').replace(/[^0-9.,]/g, '');
}

// ── Documents (utils/documentExport.js) ──────────────────────────────────────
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

export const DOC_TYPE_ICON = { invoice: '📄', proforma: '📋', delivery_note: '🚚', receipt: '🧾' };

// ── Séjour hôtel (StayPeriodPicker mobile) ───────────────────────────────────
export function isoDate(date) {
  const d = date instanceof Date ? date : new Date(date);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function nightsBetween(start, end) {
  if (!start || !end) return 0;
  const a = new Date(`${start}T00:00:00`);
  const b = new Date(`${end}T00:00:00`);
  return Math.max(1, Math.round((b - a) / 86400000) + 1);
}

export function formatStay(start, end) {
  if (!start) return '';
  const fmt = (iso) => {
    const [y, m, d] = iso.split('-');
    return `${d}/${m}/${y}`;
  };
  return end && end !== start ? `${fmt(start)} → ${fmt(end)}` : fmt(start);
}

export function eachDay(start, end, fn) {
  const cur = new Date(`${start}T00:00:00`);
  const last = new Date(`${end}T00:00:00`);
  while (cur <= last) {
    fn(isoDate(cur));
    cur.setDate(cur.getDate() + 1);
  }
}

export function fmtDateLong(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
