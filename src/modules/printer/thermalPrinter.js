/**
 * thermalPrinter.js — impression thermique ESC/POS (portage web de
 * koumi-pay `src/utils/thermalPrinter.js`).
 *
 * SOURCE UNIQUE, comme sur le mobile : le backend génère les octets ESC/POS
 * (mode texte ≈ 1 Ko par reçu) ; le web les envoie tels quels à l'imprimante
 * Bluetooth (Web Bluetooth, voir PrinterContext.jsx), sans reconstruire de
 * ticket.
 *
 *   - vente : les octets arrivent dans la réponse de création du reçu
 *     (`document.escpos_b64`, demandé par `include_escpos: true`) ;
 *   - réimpression : GET /invoices/<pk>/receipt/print-escpos/?paper_width&charset&mode
 *   - bon de cuisine : POST /sales/ { kitchen } → `kitchen_ticket.escpos_b64`,
 *     ou GET /sales/<pk>/kitchen-ticket/print-escpos/ et
 *     GET /restaurant/seller/food-orders/<pk>/kitchen-ticket/print-escpos/ (204 = rien)
 *
 * Préférences : mêmes clés que le mobile, dans localStorage (par navigateur).
 */
import { fetchAuthBlob } from '../facturation/lib/binary';

// ── Métadonnées papier & préférences ─────────────────────────────────────────

export const PAPER = {
  '58mm': { cols: 32, label: '58 mm (standard)' },
  '80mm': { cols: 48, label: '80 mm (large)' },
};

export const CHARSETS = {
  cp437: 'Accents (PC437)',
  ascii: 'ASCII sans accents',
};

export const PRINTER_ROLES = {
  caisse: { label: 'Caisse (reçus)', short: 'Caisse', icon: '🧾' },
  cuisine: { label: 'Cuisine', short: 'Cuisine', icon: '🧑‍🍳' },
};

export const PRINTER_PREF_KEYS = {
  autoPrint: 'koumi:printer:autoPrint',
  paperWidth: 'koumi:printer:paperWidth',
  autoPrintCuisine: 'koumi:printer:autoPrint:cuisine',
  paperWidthCuisine: 'koumi:printer:paperWidth:cuisine',
  kitchenCategories: 'koumi:printer:kitchenCategories', // + ':<shopId>'
  charset: 'koumi:printer:charset',
};

function readPref(key) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writePref(key, value) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // stockage plein ou interdit : le réglage ne survivra pas au rechargement
  }
}

/** Clés de préférence d'une imprimante selon son rôle. */
export function printerPrefKeys(role = 'caisse') {
  return role === 'cuisine'
    ? { autoPrint: PRINTER_PREF_KEYS.autoPrintCuisine, paperWidth: PRINTER_PREF_KEYS.paperWidthCuisine }
    : { autoPrint: PRINTER_PREF_KEYS.autoPrint, paperWidth: PRINTER_PREF_KEYS.paperWidth };
}

export function normalizePaperWidth(value) {
  return String(value || '').replace('mm', '').trim() === '80' ? '80mm' : '58mm';
}

export function normalizeCharset(value) {
  return value === 'ascii' ? 'ascii' : 'cp437';
}

function kitchenCategoriesKey(shopId) {
  return `${PRINTER_PREF_KEYS.kitchenCategories}:${shopId || 'default'}`;
}

/** Catégories cochées pour l'imprimante Cuisine (identifiants), par boutique. */
export function loadKitchenCategories(shopId) {
  try {
    const parsed = JSON.parse(readPref(kitchenCategoriesKey(shopId)) || '[]');
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export function saveKitchenCategories(shopId, ids) {
  const clean = [...new Set((ids || []).map(String).filter(Boolean))];
  writePref(kitchenCategoriesKey(shopId), JSON.stringify(clean));
  return clean;
}

// ── Bons de cuisine déjà imprimés ────────────────────────────────────────────
// Le bon d'une commande en ligne part quand elle passe en préparation (c'est le
// back-office qui l'y met) : on l'imprime quand on le constate, une seule fois.
const KITCHEN_PRINTED_KEY = 'koumi:printer:kitchenPrinted';
const KITCHEN_PRINTED_MAX = 50;

function readPrintedKitchenTickets() {
  try {
    const parsed = JSON.parse(readPref(KITCHEN_PRINTED_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export function wasKitchenTicketPrinted(orderId) {
  if (!orderId) return true;
  return readPrintedKitchenTickets().includes(String(orderId));
}

/** À appeler **avant** d'imprimer : deux rendus rapprochés ne doivent pas lancer deux impressions. */
export function rememberKitchenTicketPrinted(orderId) {
  if (!orderId) return;
  const id = String(orderId);
  const ids = readPrintedKitchenTickets();
  if (ids.includes(id)) return;
  writePref(KITCHEN_PRINTED_KEY, JSON.stringify([id, ...ids].slice(0, KITCHEN_PRINTED_MAX)));
}

/**
 * Préférences d'impression (jamais de réseau). `cuisine.autoPrint` est activé
 * par défaut ; l'auto-print Caisse est désactivé tant que le vendeur ne l'a pas activé.
 */
export function loadPrinterPrefs(shopId) {
  const autoCuisineRaw = readPref(PRINTER_PREF_KEYS.autoPrintCuisine);
  return {
    autoPrint: readPref(PRINTER_PREF_KEYS.autoPrint) === 'true',
    paperWidth: normalizePaperWidth(readPref(PRINTER_PREF_KEYS.paperWidth)),
    charset: normalizeCharset(readPref(PRINTER_PREF_KEYS.charset)),
    cuisine: {
      autoPrint: autoCuisineRaw === null ? true : autoCuisineRaw === 'true',
      paperWidth: normalizePaperWidth(readPref(PRINTER_PREF_KEYS.paperWidthCuisine)),
      categories: loadKitchenCategories(shopId),
    },
  };
}

// ── Octets ESC/POS ───────────────────────────────────────────────────────────

/** Décode les octets ESC/POS renvoyés en base64 par le backend (`escpos_b64`). */
export function decodeEscposBase64(b64) {
  if (typeof b64 !== 'string' || !b64) return null;
  try {
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes.length ? bytes : null;
  } catch {
    return null;
  }
}

async function fetchBytes(path) {
  const blob = await fetchAuthBlob(path, { accept: 'application/octet-stream' });
  return new Uint8Array(await blob.arrayBuffer());
}

/** Octets ESC/POS d'un reçu (réimpression). */
export function fetchReceiptEscpos(invoiceId, { paperWidth = '58mm', charset = 'cp437', mode = 'text' } = {}) {
  const pw = normalizePaperWidth(paperWidth).replace('mm', '');
  const qs = `paper_width=${pw}&charset=${normalizeCharset(charset)}&mode=${mode === 'raster' ? 'raster' : 'text'}`;
  return fetchBytes(`/invoices/${invoiceId}/receipt/print-escpos/?${qs}`);
}

/**
 * Envoie un reçu à l'imprimante : `bytes` s'ils sont déjà là (chemin rapide),
 * sinon téléchargement depuis le backend.
 * @returns {Promise<{ ok: boolean, error?: string }>}
 */
export async function printReceiptViaBackend(
  invoiceId,
  { print, paperWidth = '58mm', charset = null, bytes = null, mode = 'text' } = {},
) {
  if (typeof print !== 'function') return { ok: false, error: 'Aucune imprimante thermique connectée.' };
  let data = bytes instanceof Uint8Array && bytes.length > 0 ? bytes : null;
  if (!data) {
    if (!invoiceId) return { ok: false, error: 'Identifiant de reçu manquant.' };
    const effectiveCharset = charset ?? loadPrinterPrefs().charset;
    try {
      data = await fetchReceiptEscpos(invoiceId, { paperWidth, charset: effectiveCharset, mode });
    } catch (err) {
      return { ok: false, error: `Impossible de télécharger le reçu : ${err?.message || err}` };
    }
  }
  return print(data);
}

/** Impression d'un document reçu (shape API) : octets inline s'ils sont présents. */
export function printInvoiceDoc(doc, { print, paperWidth = '58mm', charset = null } = {}) {
  if (!doc?.id) return Promise.resolve({ ok: false, error: 'Identifiant de document manquant.' });
  return printReceiptViaBackend(doc.id, { print, paperWidth, charset, bytes: decodeEscposBase64(doc.escpos_b64) });
}

// ── Bon de cuisine ───────────────────────────────────────────────────────────

/** Corps `kitchen` de POST /sales/ ; `null` si aucune catégorie n'est cochée. */
export function buildKitchenRequest({ categories, paperWidth = '58mm', charset = 'cp437' } = {}) {
  const ids = (categories || []).map(String).filter(Boolean);
  if (!ids.length) return null;
  return {
    categories: ids,
    paper_width: normalizePaperWidth(paperWidth).replace('mm', ''),
    charset: normalizeCharset(charset),
  };
}

function kitchenQuery({ categories, paperWidth, charset }) {
  const ids = (categories || []).map(String).filter(Boolean);
  const pw = normalizePaperWidth(paperWidth).replace('mm', '');
  return `categories=${encodeURIComponent(ids.join(','))}&paper_width=${pw}&charset=${normalizeCharset(charset)}`;
}

/** Bon de cuisine d'une vente ou d'une commande en ligne (vide si HTTP 204). */
export function fetchKitchenTicketEscpos({ saleId, foodOrderId, categories, paperWidth = '58mm', charset = 'cp437' }) {
  const qs = kitchenQuery({ categories, paperWidth, charset });
  return fetchBytes(
    foodOrderId
      ? `/restaurant/seller/food-orders/${foodOrderId}/kitchen-ticket/print-escpos/?${qs}`
      : `/sales/${saleId}/kitchen-ticket/print-escpos/?${qs}`,
  );
}

export async function printKitchenTicket({
  print, saleId, foodOrderId, categories = [], paperWidth = '58mm', charset = null, bytes = null,
} = {}) {
  if (typeof print !== 'function') return { ok: false, error: 'Aucune imprimante cuisine connectée.' };
  let data = bytes instanceof Uint8Array && bytes.length > 0 ? bytes : null;
  if (!data) {
    if (!saleId && !foodOrderId) return { ok: false, error: 'Identifiant de commande manquant.' };
    // Vente sur place : rien sans catégorie cochée. Commande en ligne : tout part en cuisine.
    if (saleId && !categories.length) return { ok: false, skipped: true, reason: 'nothing_to_print' };
    const effectiveCharset = charset ?? loadPrinterPrefs().charset;
    try {
      data = await fetchKitchenTicketEscpos({ saleId, foodOrderId, categories, paperWidth, charset: effectiveCharset });
    } catch (err) {
      return { ok: false, error: `Impossible de télécharger le bon de cuisine : ${err?.message || err}` };
    }
    if (!data.length) return { ok: false, skipped: true, reason: 'nothing_to_print' };
  }
  return print(data);
}

/** Impression automatique du bon de cuisine (réglage + reconnexion silencieuse). */
export async function triggerAutoKitchenPrint({
  autoPrint, isReady, print, ensureConnected, saleId, foodOrderId, categories = [],
  paperWidth = '58mm', charset = 'cp437', bytes = null,
} = {}) {
  if (!autoPrint) return { ok: false, skipped: true, reason: 'disabled' };
  const hasContent = (bytes instanceof Uint8Array && bytes.length > 0) || Boolean(foodOrderId) || categories.length > 0;
  if (!hasContent) return { ok: false, skipped: true, reason: 'nothing_to_print' };
  let ready = Boolean(isReady) && typeof print === 'function';
  if (!ready && typeof ensureConnected === 'function') {
    const res = await ensureConnected();
    ready = Boolean(res?.ok) && typeof print === 'function';
  }
  if (!ready) return { ok: false, skipped: true, reason: 'not_connected' };
  try {
    return await printKitchenTicket({ print, saleId, foodOrderId, categories, paperWidth, charset, bytes });
  } catch (e) {
    return { ok: false, error: String(e?.message || 'Erreur impression cuisine') };
  }
}

/** Impression automatique du reçu après une vente. */
export async function triggerAutoReceiptPrint(sale, receiptDoc, {
  docKind, autoPrint, isReady, print, paperWidth = '58mm', charset = 'cp437', ensureConnected,
} = {}) {
  if (docKind !== 'receipt') return { ok: false, skipped: true, reason: 'not_receipt' };
  if (!autoPrint) return { ok: false, skipped: true, reason: 'disabled' };
  const invoiceId = receiptDoc?.id ?? sale?.receipt_id ?? null;
  if (!invoiceId) return { ok: false, skipped: true, reason: 'no_invoice_id' };
  let ready = Boolean(isReady) && typeof print === 'function';
  if (!ready && typeof ensureConnected === 'function') {
    const res = await ensureConnected();
    ready = Boolean(res?.ok) && typeof print === 'function';
  }
  if (!ready) return { ok: false, skipped: true, reason: 'not_connected' };
  try {
    return await printReceiptViaBackend(invoiceId, {
      print, paperWidth, charset, bytes: decodeEscposBase64(receiptDoc?.escpos_b64),
    });
  } catch (e) {
    return { ok: false, error: String(e?.message || 'Erreur impression') };
  }
}

// ── Ticket de test (vérification de l'imprimante, sans backend) ──────────────

const ESC_INIT = [0x1b, 0x40];
const CANCEL_KANJI = [0x1c, 0x2e];
const CODEPAGE_437 = [0x1b, 0x74, 0x00];
const CENTER = [0x1b, 0x61, 0x01];
const LEFT = [0x1b, 0x61, 0x00];
const BOLD_ON = [0x1b, 0x45, 0x01];
const BOLD_OFF = [0x1b, 0x45, 0x00];
const DOUBLE_ON = [0x1d, 0x21, 0x11];
const DOUBLE_OFF = [0x1d, 0x21, 0x00];
const CUT = [0x1d, 0x56, 0x42, 0x05];
const LF = 0x0a;

const CP437 = {
  'é': 0x82, 'è': 0x8a, 'ê': 0x88, 'ë': 0x89, 'à': 0x85, 'â': 0x83, 'ç': 0x87,
  'ù': 0x97, 'û': 0x96, 'ü': 0x81, 'î': 0x8c, 'ï': 0x8b, 'ô': 0x93, 'É': 0x90,
};
const ASCII_FALLBACK = {
  'é': 'e', 'è': 'e', 'ê': 'e', 'ë': 'e', 'à': 'a', 'â': 'a', 'ç': 'c',
  'ù': 'u', 'û': 'u', 'ü': 'u', 'î': 'i', 'ï': 'i', 'ô': 'o', 'É': 'E',
};

function strBytes(s, charset = 'cp437') {
  const out = [];
  for (const ch of s) {
    const code = ch.charCodeAt(0);
    if (code < 0x80) out.push(code);
    else if (charset === 'cp437' && CP437[ch] != null) out.push(CP437[ch]);
    else {
      const repl = ASCII_FALLBACK[ch] ?? '?';
      for (let i = 0; i < repl.length; i++) out.push(repl.charCodeAt(i));
    }
  }
  return out;
}

/** Ticket de TEST ESC/POS (même initialisation PC437 que les vrais reçus). */
export function buildTestPrintBytes(paperWidth = '58mm', { charset = 'cp437', role = 'caisse' } = {}) {
  const cols = PAPER[paperWidth]?.cols ?? 32;
  const sep = '-'.repeat(cols);
  const date = new Date().toLocaleDateString('fr-FR');
  const cs = normalizeCharset(charset);
  const S = (s) => strBytes(s, cs);
  const roleLabel = role === 'cuisine' ? 'IMPRIMANTE CUISINE' : 'IMPRIMANTE CAISSE';
  return new Uint8Array([
    ...ESC_INIT, ...CANCEL_KANJI, ...CODEPAGE_437,
    ...CENTER, ...BOLD_ON, ...DOUBLE_ON, ...S('KOUMI PAY'), LF, ...DOUBLE_OFF, ...BOLD_OFF,
    ...S(roleLabel), LF,
    ...S('Conakry, Guinée'), LF,
    ...S('+224 600 000 000'), LF,
    ...S(sep), LF,
    ...LEFT,
    ...S('Recu N: TEST-001'), LF,
    ...S(`Date  : ${date}`), LF,
    ...S('Client: Client Test'), LF,
    ...S(sep), LF,
    ...S('Article 1 - Produit test'), LF,
    ...S('  2.00 x 15 000  = 30 000 GNF'), LF,
    ...S('Article 2 - Service'), LF,
    ...S('  1.00 x 10 000  = 10 000 GNF'), LF,
    ...S(sep), LF,
    ...BOLD_ON,
    ...S('='.repeat(cols)), LF,
    ...S('Montant TOTAL'.padEnd(cols - 10) + '40 000 GNF'), LF,
    ...S('='.repeat(cols)), LF,
    ...BOLD_OFF,
    ...S('Déjà payé'.padEnd(cols - 10) + '40 000 GNF'), LF,
    ...S('Reste à payer'.padEnd(cols - 5) + '0 GNF'), LF,
    ...S(sep), LF,
    ...CENTER,
    ...S('Merci pour votre confiance'), LF,
    ...S('Propulsé par Koumi Pay'), LF,
    ...S('www.koumipay.com'), LF,
    ...S(sep), LF,
    ...S(cs === 'cp437' ? 'Test accents : é è à ç ù' : 'Mode ASCII : sans accents'), LF,
    LF, LF, LF,
    ...CUT,
  ]);
}
