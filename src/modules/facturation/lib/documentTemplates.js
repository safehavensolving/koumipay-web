/** Copie de koumi-pay/src/utils/documentTemplates.js — 4 modèles A4 (elite, pro, classique, signature) + 2 reçus. */
import { darkenHex, lightenHex, mixHex, readableTextOn } from './colorUtils';

// ─── Identifiants officiels ───────────────────────────────────────────────────
export const OFFICIAL_INVOICE_TEMPLATE_ID = 'elite';

const RECEIPT_IDS   = new Set(['receipt-avec-logo', 'receipt-sans-logo']);
const INVOICE_IDS   = new Set(['elite', 'pro', 'classique', 'signature']);
// Modèles retirés de la bibliothèque (septembre 2026) : Horizon, Nova, Executive.
// Ils ne sont plus proposés ni sélectionnables ; une boutique qui en avait un
// d'actif repasse sur Élite. Le backend conserve leurs moteurs de rendu pour
// que les factures déjà émises avec ces modèles s'affichent toujours à l'identique.
export const RETIRED_INVOICE_TEMPLATE_IDS = new Set(['horizon', 'nova', 'executive']);

/**
 * Normalise n'importe quel ancien identifiant de template facture.
 * - 'pro' / 'classique' / 'signature' → conservés tels quels
 * - 'elite' / 'corporate' / modèles retirés / tout inconnu → 'elite'
 * - Les reçus sont exclus de cette normalisation.
 */
export function normalizeInvoiceTemplateId(id) {
  if (RECEIPT_IDS.has(id)) return id;
  if (INVOICE_IDS.has(id)) return id;
  // Anciens IDs (corporate, prestige, invoice-dark-header, …) → elite
  return OFFICIAL_INVOICE_TEMPLATE_ID;
}

const DOCUMENT_TEMPLATE_CATALOG = [
  // ── Facture 1 — Élite (letterhead classique) ──────────────────────────────
  {
    id: 'elite',
    documentType: 'invoice',
    label: 'Élite',
    tagline: 'Letterhead classique',
    category: 'classique',
    layout: 'classic',
    variant: 'elite',
    accent: '#1D4ED8',
    accentSecondary: '#EFF6FF',
    description: 'En-tête logo vertical, barre accent, tableau coloré, bloc totaux signé.',
  },
  // ── Facture 2 — Pro (style cabinet comptable) ─────────────────────────────
  {
    id: 'pro',
    documentType: 'invoice',
    label: 'Pro',
    tagline: 'Style cabinet comptable',
    category: 'epure',
    layout: 'pro',
    variant: 'pro',
    accent: '#1E3A5F',
    accentSecondary: '#F0F4F8',
    description: 'Mise en page sobre et aérée, tableaux fins, zone Observation personnalisable.',
  },
  // ── Facture 3 — Classique (minimaliste professionnel) ────────────────────
  {
    id: 'classique',
    documentType: 'invoice',
    label: 'Classique',
    tagline: 'Minimaliste professionnel',
    category: 'epure',
    layout: 'classique',
    variant: 'classique',
    accent: '#1a4a6b',
    accentSecondary: '#f5f7fa',
    description: 'Logo gauche, infos entreprise droite, tableau lignes fines, totaux alignés droite.',
  },
  // ── Facture 4 — Signature (premium contemporain) ─────────────────────────
  {
    id: 'signature',
    documentType: 'invoice',
    label: 'Signature',
    tagline: 'Design premium et contemporain',
    category: 'dynamique',
    layout: 'signature',
    variant: 'signature',
    accent: '#1a1a2e',
    accentSecondary: '#f5f0e8',
    description: 'En-tête asymétrique, bloc facture coloré, tableau contrasté, totaux structurés.',
  },
  // ── Reçus thermiques ──────────────────────────────────────────────────────
  {
    id: 'receipt-avec-logo',
    documentType: 'receipt',
    label: 'Reçu avec Logo',
    category: 'classique',
    layout: 'thermal',
    variant: 'receipt-avec-logo',
    accent: '#111827',
    accentSecondary: '#FFFFFF',
    description: 'Reçu thermique avec logo centré, détail articles, totaux TVA et suivi du paiement.',
  },
  {
    id: 'receipt-sans-logo',
    documentType: 'receipt',
    label: 'Reçu sans Logo',
    category: 'classique',
    layout: 'thermal',
    variant: 'receipt-sans-logo',
    accent: '#111827',
    accentSecondary: '#FFFFFF',
    description: 'Ticket de caisse compact, texte uniquement, séparateurs tirets, footer MERCI / BONNE JOURNEE.',
  },
];

// Seuls les types exposés dans l'interface bibliothèque de modèles
export const DOCUMENT_TEMPLATE_TYPE_CHOICES = [
  { value: 'invoice', label: 'Factures', icon: 'file-document-outline' },
  { value: 'receipt', label: 'Reçus', icon: 'receipt' },
];

export function getTemplateCategoryLabel(category) {
  switch (String(category || '').trim().toLowerCase()) {
    case 'classique':  return 'Classique';
    case 'dynamique':  return 'Dynamique';
    case 'epure':      return 'Épuré';
    case 'thermal':    return 'Thermique';
    default:           return 'Tous';
  }
}

export function getTemplatesForDocumentType(documentType) {
  if (documentType === 'invoice' || documentType === 'proforma' || documentType === 'delivery_note') {
    return DOCUMENT_TEMPLATE_CATALOG.filter((t) => t.documentType === 'invoice');
  }
  return DOCUMENT_TEMPLATE_CATALOG.filter((t) => t.documentType === documentType);
}

export function getTemplateCategoriesForDocumentType(documentType) {
  const templates = getTemplatesForDocumentType(documentType);
  const categories = Array.from(new Set(templates.map((t) => t.category)));
  return ['all', ...categories];
}

export function getDocumentTemplateById(templateId) {
  // Normalise les anciens IDs pour éviter de retourner null
  const normalized = normalizeInvoiceTemplateId(templateId);
  return DOCUMENT_TEMPLATE_CATALOG.find((t) => t.id === normalized) || null;
}

export function getDefaultTemplateId(documentType) {
  if (documentType === 'receipt') return 'receipt-sans-logo';
  return OFFICIAL_INVOICE_TEMPLATE_ID;
}

export function resolveTemplateIdForDocumentType(documentType, prefs = {}) {
  if (documentType === 'receipt') {
    const selections = prefs?.templateSelections || {};
    const chosen = selections[documentType];
    if (RECEIPT_IDS.has(chosen)) return chosen;
    return getDefaultTemplateId('receipt');
  }
  // Factures, proformas, BL → elite ou pro selon la sélection de l'utilisateur
  const selections = prefs?.templateSelections || {};
  const chosen = selections['invoice'];
  if (INVOICE_IDS.has(chosen)) return chosen;
  return OFFICIAL_INVOICE_TEMPLATE_ID;
}

export function buildPaletteFromColors(accent, accentSecondary) {
  const main = accent || '#16A34A';
  const second = accentSecondary || lightenHex(main, 0.72);
  return {
    accent: main,
    accentSecondary: second,
    accentSoft: mixHex(second, '#FFFFFF', 0.35),
    accentAlt: darkenHex(main, 0.34),
    accentTextOnMain: readableTextOn(main),
    accentTextOnSecondary: readableTextOn(second),
  };
}

export function resolveTemplateColors(templateId, prefs = {}) {
  const resolvedId = normalizeInvoiceTemplateId(templateId);
  const template   = DOCUMENT_TEMPLATE_CATALOG.find((t) => t.id === resolvedId) || null;
  if (template?.documentType === 'receipt') {
    return buildPaletteFromColors(template.accent, template.accentSecondary);
  }
  const custom = prefs?.templateCustomizations?.[resolvedId] || {};
  const defaultAccent = template?.accent || '#1D4ED8';
  const defaultSoft   = template?.accentSecondary || '#EFF6FF';
  return buildPaletteFromColors(
    custom.accent || defaultAccent,
    custom.accentSecondary || defaultSoft,
  );
}

export function resolveDocumentTemplate(documentType, prefs = {}) {
  const templateId = resolveTemplateIdForDocumentType(documentType, prefs);
  const template = getDocumentTemplateById(templateId);
  const custom = prefs?.templateCustomizations?.[templateId] || {};
  const palette = buildPaletteFromColors(
    custom.accent || template?.accent,
    custom.accentSecondary || template?.accentSecondary,
  );
  return { ...template, palette, _effectiveCustomization: custom };
}

export { DOCUMENT_TEMPLATE_CATALOG };
