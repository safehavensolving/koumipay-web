/**
 * Préférences de documents (modèle, couleurs, logo, observation générale…) —
 * portage de koumi-pay/src/utils/documentBranding.js (load / save / normalize).
 *
 * Source de vérité : `shop.receipt_preferences` côté serveur. localStorage ne
 * sert que de filet hors-ligne, sous la même clé que le mobile
 * (`koumi_receipt_preferences_v1:<shopId>`). `loadReceiptPrefs` coûte un aller-retour
 * réseau (`getShop`) : à éviter dans les chemins chauds.
 */
import { getShop, patchShop } from '../api';
import { resolveApiAssetUrl } from '../../../api/client';
import { getDefaultTemplateId, normalizeInvoiceTemplateId } from './documentTemplates';

export const RECEIPT_PREFS_KEY = 'koumi_receipt_preferences_v1';

export const PAYMENT_DUE_OPTIONS = [
  { value: 'reception', label: 'À réception' },
  { value: '15', label: '15 jours' },
  { value: '30', label: '30 jours' },
  { value: '45', label: '45 jours' },
];

export const DEFAULT_RECEIPT_PREFS = {
  templateStyle: 'compact',
  templateSelections: {
    invoice: getDefaultTemplateId('invoice'),
    receipt: getDefaultTemplateId('receipt'),
    proforma: getDefaultTemplateId('proforma'),
    delivery_note: getDefaultTemplateId('delivery_note'),
  },
  templateCustomizations: {},
  showLogo: true,
  logoUri: '',
  showSignatureStamp: true,
  signatureUri: '',
  businessDisplayName: '',
  fallbackShopName: '',
  sellerAddress: '',
  sellerEmail: '',
  autoGenerateReceipt: true,
  autoPrintReceipt: false,
  paymentDueDays: 'reception',
  // Observation générale — paramètre GLOBAL de la boutique, jamais dans templateCustomizations.
  invoiceGeneralObservation: '',
};

/** Clé canonique du paramètre global — miroir du backend. */
export const GENERAL_OBSERVATION_KEY = 'invoiceGeneralObservation';

const LEGACY_OBSERVATION_TEMPLATE_ORDER = ['elite', 'pro', 'classique', 'signature', 'horizon', 'nova', 'executive'];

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

/** Observation générale effective — valeur unique partagée par tous les modèles. */
export function getGeneralObservation(prefs = {}) {
  const p = prefs || {};
  if (Object.hasOwn(p, GENERAL_OBSERVATION_KEY)) {
    return safeString(p[GENERAL_OBSERVATION_KEY]);
  }
  return legacyGeneralObservation(p);
}

export function normalizeReceiptPrefs(raw = {}) {
  const rawSelections = raw?.templateSelections || {};
  // Horizon / Nova / Executive (retirés) et anciens identifiants → Élite.
  const templateSelections = {
    ...DEFAULT_RECEIPT_PREFS.templateSelections,
    ...rawSelections,
    invoice: normalizeInvoiceTemplateId(rawSelections.invoice || DEFAULT_RECEIPT_PREFS.templateSelections.invoice),
    proforma: normalizeInvoiceTemplateId(rawSelections.proforma || DEFAULT_RECEIPT_PREFS.templateSelections.proforma),
    delivery_note: normalizeInvoiceTemplateId(
      rawSelections.delivery_note || DEFAULT_RECEIPT_PREFS.templateSelections.delivery_note
    ),
  };
  const generalObservation = getGeneralObservation(raw || {});
  const rawCustomizations = raw?.templateCustomizations || {};
  const templateCustomizations = {};
  for (const [templateId, custom] of Object.entries(rawCustomizations)) {
    const cleaned = { ...(custom || {}) };
    delete cleaned.observation;
    templateCustomizations[templateId] = cleaned;
  }
  return {
    ...DEFAULT_RECEIPT_PREFS,
    ...(raw || {}),
    templateSelections,
    templateCustomizations,
    [GENERAL_OBSERVATION_KEY]: generalObservation,
  };
}

function storageKey(shopId) {
  const id = safeString(shopId);
  return id ? `${RECEIPT_PREFS_KEY}:${id}` : RECEIPT_PREFS_KEY;
}

function readLocal(shopId) {
  try {
    const raw = window.localStorage.getItem(storageKey(shopId));
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function writeLocal(shopId, prefs) {
  try {
    window.localStorage.setItem(storageKey(shopId), JSON.stringify(prefs));
  } catch {
    // stockage indisponible — le serveur reste la source de vérité
  }
}

/** Charge les préférences depuis la boutique (serveur), cache local en repli. */
export async function loadReceiptPrefs(shopId = '') {
  const localRaw = readLocal(shopId);
  if (!safeString(shopId)) return normalizeReceiptPrefs(localRaw);
  try {
    const json = await getShop(shopId);
    const shop = json?.data ?? json;
    const merged = normalizeReceiptPrefs({
      ...localRaw,
      ...(shop?.receipt_preferences || {}),
      // Sur le web il n'y a jamais d'URI locale en attente : l'URL serveur fait foi.
      logoUri: resolveApiAssetUrl(shop?.logo) || '',
      signatureUri: resolveApiAssetUrl(shop?.signature) || '',
    });
    writeLocal(shopId, merged);
    return merged;
  } catch {
    return normalizeReceiptPrefs(localRaw);
  }
}

/**
 * Sauvegarde locale immédiate + synchronisation de `receipt_preferences`.
 * Les images (logo / signature) ont leur propre envoi (`patchShop` multipart) :
 * `receipt_preferences` ne contient jamais leurs URI.
 * @returns {Promise<object>} préférences normalisées ; la promesse rejette si le serveur refuse.
 */
export async function saveReceiptPrefs(shopId = '', prefs = {}) {
  const nextPrefs = normalizeReceiptPrefs(prefs);
  writeLocal(shopId, nextPrefs);
  if (safeString(shopId)) {
    const syncable = { ...nextPrefs };
    delete syncable.logoUri;
    delete syncable.signatureUri;
    await patchShop(shopId, { receipt_preferences: syncable });
  }
  return nextPrefs;
}
