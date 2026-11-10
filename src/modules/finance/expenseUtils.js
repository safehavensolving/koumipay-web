/**
 * Règles et libellés communs aux écrans Dépenses — copies du mobile
 * (utils/expenseStatus.js, PAYMENT_METHODS de NouvelleDepenseScreen,
 * utils/decimalApi.js). Ne rien recalculer autrement que le mobile.
 */

function toAmount(value) {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** Copie exacte de koumi-pay/src/utils/expenseStatus.js. */
export function normalizeExpensePayment(expense) {
  const total = Math.max(0, toAmount(expense?.total_amount));
  const rawPaid = Math.max(0, toAmount(expense?.amount_paid));
  const rawRemaining = Math.max(0, toAmount(expense?.remaining_amount));
  const rawStatus = String(expense?.payment_status || '').toLowerCase();

  if (rawStatus === 'paid') {
    return { total, paid: total, remaining: 0, state: 'paid' };
  }
  if (rawStatus === 'partial') {
    const paid = rawPaid > 0 ? rawPaid : Math.max(0, total - rawRemaining);
    return {
      total,
      paid,
      remaining: Math.max(0, total - paid),
      state: paid > 0 && paid < total ? 'partial' : paid >= total && total > 0 ? 'paid' : 'unpaid',
    };
  }
  if (rawRemaining <= 0 && total > 0) {
    return { total, paid: total, remaining: 0, state: 'paid' };
  }
  if (rawPaid > 0) {
    return {
      total,
      paid: rawPaid,
      remaining: Math.max(0, total - rawPaid),
      state: rawPaid >= total && total > 0 ? 'paid' : 'partial',
    };
  }
  return { total, paid: 0, remaining: total > 0 ? total : rawRemaining, state: 'unpaid' };
}

/** Formate un nombre pour les champs `DecimalField` de l'API Koumi. */
export function toDecimalString(value) {
  const n = Number(String(value).replace(',', '.'));
  if (!Number.isFinite(n)) return '0.00';
  return n.toFixed(2);
}

export function sanitizeDecimal(value) {
  return String(value || '').replace(',', '.').replace(/[^0-9.]/g, '');
}

export const PAYMENT_METHODS = [
  { key: 'cash', label: 'Espèces', icon: '💵', color: '#16A34A' },
  { key: 'mobile_money', label: 'Paiement électronique', icon: '📲', color: '#7C3AED' },
  { key: 'bank_transfer', label: 'Virement bancaire', icon: '🏦', color: '#1D4ED8' },
  { key: 'other', label: 'Autre', icon: '⋯', color: '#475569' },
];

export const PAYMENT_META = {
  paid: { label: 'Payée', color: '#16A34A', bg: '#DCFCE7', icon: '✓' },
  partial: { label: 'Décaissé', color: '#D97706', bg: '#FEF3C7', icon: '◷' },
  unpaid: { label: 'Non payée', color: '#DC2626', bg: '#FEE2E2', icon: '!' },
};

export const DELIVERY_META = {
  delivered: { label: 'Livrée', color: '#0F766E', bg: '#CCFBF1', icon: '🚚' },
  not_delivered: { label: 'Non livrée', color: '#D97706', bg: '#FEF3C7', icon: '🚚' },
  not_applicable: { label: 'Sans livraison', color: '#64748B', bg: '#F1F5F9', icon: '—' },
};

/**
 * Les catégories stockent un nom d'icône MaterialCommunityIcons (mobile).
 * Pas de bibliothèque d'icônes sur le web : équivalent emoji, `🏷️` par défaut.
 */
const ICON_EMOJI = {
  'tag-outline': '🏷️',
  'cash-minus': '💸',
  'cash-multiple': '💵',
  'truck-outline': '🚚',
  'home-outline': '🏠',
  'lightning-bolt-outline': '⚡',
  'account-group-outline': '👥',
  'account-outline': '👤',
  'store-outline': '🏪',
  'briefcase-outline': '💼',
  wrench: '🔧',
  food: '🍽️',
  hammer: '🔨',
  'package-variant-closed': '📦',
  'receipt-text-outline': '🧾',
};

export function iconEmoji(name) {
  return ICON_EMOJI[name] || '🏷️';
}

/** Palettes des sélecteurs de catégorie (identiques au mobile). */
export const PRESET_COLORS = [
  '#475569', '#16A34A', '#1D4ED8', '#7C3AED', '#0369A1',
  '#DC2626', '#EA580C', '#CA8A04', '#DB2777', '#0D9488',
];
/** Icônes de ExpenseCategoriesScreen. */
export const EXPENSE_CATEGORY_ICONS = [
  'tag-outline', 'cash-minus', 'truck-outline', 'home-outline',
  'lightning-bolt-outline', 'account-group-outline', 'wrench', 'food',
  'package-variant-closed', 'receipt-text-outline',
];
/** Icônes des catégories créées depuis Nouvelle dépense (CAT_ICONS mobile). */
export const NEW_EXPENSE_CATEGORY_ICONS = [
  'tag-outline', 'account-outline', 'truck-outline', 'store-outline',
  'briefcase-outline', 'wrench', 'food', 'hammer',
  'package-variant-closed', 'cash-multiple',
];

/** Couleur hex + opacité (équivalent du `color + '22'` mobile). */
export function tint(hex, alphaHex) {
  const h = /^#[0-9a-f]{6}$/i.test(hex || '') ? hex : '#475569';
  return `${h}${alphaHex}`;
}

/* ── Dates ── */
const pad = (n) => String(n).padStart(2, '0');

/** AAAA-MM-JJ en date locale. */
export function isoDay(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Lit une date `AAAA-MM-JJ` comme un jour local (pas minuit UTC) ; sinon `new Date`. */
export function parseDay(value) {
  if (!value) return null;
  if (value instanceof Date) return value;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value));
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function fmtDate(value, opts = { day: '2-digit', month: 'short', year: 'numeric' }) {
  const d = parseDay(value);
  if (!d) return value ? String(value) : '—';
  return d.toLocaleDateString('fr-FR', opts);
}

export function fmtShort(value) {
  return fmtDate(value, { day: '2-digit', month: 'short' });
}

export function fmtDateTime(value) {
  const d = parseDay(value);
  if (!d) return value ? String(value) : '—';
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(String(value));
  return d.toLocaleString('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    ...(dateOnly ? {} : { hour: '2-digit', minute: '2-digit' }),
  });
}

export function startOfDay(d) {
  const r = new Date(d);
  r.setHours(0, 0, 0, 0);
  return r;
}

export function endOfDay(d) {
  const r = new Date(d);
  r.setHours(23, 59, 59, 999);
  return r;
}

/** Fiche vente : le module Ventes (Historique) la portera — URL à confirmer à l'intégration. */
// Fiche d'une vente : page portée par le module caisse.
export const saleDetailPath = (saleId) => `/ventes/${saleId}`;
export const expenseDetailPath = (expenseId) => `/expenses/${expenseId}`;
