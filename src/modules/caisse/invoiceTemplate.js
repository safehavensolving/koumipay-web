/**
 * Modèle de facture à figer sur le document créé avec la vente — même
 * résolution que le mobile (utils/documentTemplates.js `resolveDocumentTemplate`
 * + utils/documentBranding.js `getGeneralObservation`), à partir des
 * `receipt_preferences` de l'entreprise (source serveur, comme `loadReceiptPrefs`).
 */
import { getShop } from '../../api/partnerDomain';

const OFFICIAL_INVOICE_TEMPLATE_ID = 'elite';
const INVOICE_IDS = new Set(['elite', 'pro', 'classique', 'signature']);
const GENERAL_OBSERVATION_KEY = 'invoiceGeneralObservation';
const LEGACY_OBSERVATION_TEMPLATE_ORDER = ['elite', 'pro', 'classique', 'signature', 'horizon', 'nova', 'executive'];

const INVOICE_TEMPLATES = {
  elite: { variant: 'elite', label: 'Élite', accent: '#1D4ED8', accentSecondary: '#EFF6FF' },
  pro: { variant: 'pro', label: 'Pro', accent: '#1E3A5F', accentSecondary: '#F0F4F8' },
  classique: { variant: 'classique', label: 'Classique', accent: '#1a4a6b', accentSecondary: '#f5f7fa' },
  signature: { variant: 'signature', label: 'Signature', accent: '#1a1a2e', accentSecondary: '#f5f0e8' },
};

function safeString(value) {
  return String(value ?? '').trim();
}

function legacyGeneralObservation(raw = {}) {
  const customizations = raw?.templateCustomizations || {};
  const activeId = safeString(raw?.templateSelections?.invoice);
  if (activeId) {
    const fromActive = safeString(customizations[activeId]?.observation);
    if (fromActive) return fromActive;
  }
  const known = LEGACY_OBSERVATION_TEMPLATE_ORDER.filter((id) => id !== activeId);
  const extra = Object.keys(customizations)
    .filter((id) => id !== activeId && !LEGACY_OBSERVATION_TEMPLATE_ORDER.includes(id))
    .sort();
  for (const id of [...known, ...extra]) {
    const value = safeString(customizations[id]?.observation);
    if (value) return value;
  }
  return '';
}

function getGeneralObservation(prefs = {}) {
  const p = prefs || {};
  if (Object.hasOwn(p, GENERAL_OBSERVATION_KEY)) {
    return safeString(p[GENERAL_OBSERVATION_KEY]);
  }
  return legacyGeneralObservation(p);
}

/** Champs `template_*` du document facture, comme `onSave()` du mobile. */
export async function loadInvoiceTemplateFields(shopId, invoiceObservation) {
  let prefs = {};
  try {
    const json = await getShop(shopId);
    const shop = json?.data ?? json;
    prefs = shop?.receipt_preferences || {};
  } catch {
    prefs = {};
  }
  const chosen = prefs?.templateSelections?.invoice;
  const templateId = INVOICE_IDS.has(chosen) ? chosen : OFFICIAL_INVOICE_TEMPLATE_ID;
  const template = INVOICE_TEMPLATES[templateId];
  const custom = prefs?.templateCustomizations?.[templateId] || {};
  return {
    template_variant: template.variant,
    template_label: template.label,
    template_accent: custom.accent || template.accent,
    template_accent_secondary: custom.accentSecondary || template.accentSecondary,
    template_observation: getGeneralObservation(prefs),
    invoice_observation: invoiceObservation,
  };
}
