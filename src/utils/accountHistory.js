/**
 * Comptes déjà connectés dans ce navigateur — jumeau de
 * koumi-pay/src/utils/accountHistory.js. Seuls le numéro et un libellé sont
 * gardés, **jamais de mot de passe**.
 */
const ACCOUNT_HISTORY_KEY = 'koumi_partner_account_history_v1';
const PENDING_PREFILL_KEY = 'koumi_pending_prefill_phone';
const MAX_ACCOUNTS = 5;

const safeString = (value) => String(value ?? '').trim();

export function maskAccountPhone(phone) {
  const value = safeString(phone);
  return value.length < 6 ? value : `${value.slice(0, 4)} ·· ${value.slice(-3)}`;
}

export function getRecentAccounts() {
  try {
    const parsed = JSON.parse(localStorage.getItem(ACCOUNT_HISTORY_KEY) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** Mémorise/actualise un compte après une connexion réussie. */
export function rememberAccount({ phone, displayName, shopName }) {
  const normalizedPhone = safeString(phone);
  if (!normalizedPhone) return;
  const entries = getRecentAccounts().filter((e) => e.phone !== normalizedPhone);
  entries.unshift({
    phone: normalizedPhone,
    displayName: safeString(displayName),
    shopName: safeString(shopName),
    lastUsedAt: Date.now(),
  });
  try {
    localStorage.setItem(ACCOUNT_HISTORY_KEY, JSON.stringify(entries.slice(0, MAX_ACCOUNTS)));
  } catch {
    // Stockage indisponible : pas de mémorisation cette fois, rien de bloquant.
  }
}

/** « Changer de compte » → l'écran de connexion reprend ce numéro, une fois. */
export function setPendingPrefillPhone(phone) {
  try {
    if (phone) sessionStorage.setItem(PENDING_PREFILL_KEY, phone);
    else sessionStorage.removeItem(PENDING_PREFILL_KEY);
  } catch {
    // ignore
  }
}

export function consumePendingPrefillPhone() {
  try {
    const phone = sessionStorage.getItem(PENDING_PREFILL_KEY);
    sessionStorage.removeItem(PENDING_PREFILL_KEY);
    return phone || '';
  } catch {
    return '';
  }
}
