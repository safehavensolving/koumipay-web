/**
 * Lecture authentifiée d'un rendu binaire du serveur (PDF A4, PNG de reçu,
 * miniatures de modèles). Un <iframe>/<img> ne sait pas envoyer le jeton
 * Bearer : on télécharge en `fetch` avec l'en-tête puis on sert un `blob:`.
 *
 * Le jeton est lu là où AuthContext l'enregistre (tokenStorage). Sur un 401
 * (jeton expiré), un appel JSON léger via `apiRequestWithAuth` déclenche le
 * refresh partagé, puis on réessaie une fois.
 */
import { apiRequestWithAuth, getApiBaseUrl } from '../../../api/client';
import * as tokenStorage from '../../../auth/tokenStorage';

async function currentAccessToken() {
  try {
    const { access } = await tokenStorage.loadTokens();
    return access || null;
  } catch {
    return null;
  }
}

function serverMessage(status, text) {
  try {
    const json = JSON.parse(text);
    const first = json?.errors?.[0];
    const msg = first?.message || first?.detail || json?.message || json?.detail;
    if (msg) return String(msg);
  } catch {
    // réponse non JSON (HTML d'erreur Django…) : jamais affichée telle quelle
  }
  return status === 404 ? 'Document introuvable.' : 'Impossible de charger ce document. Veuillez réessayer.';
}

/**
 * @param {string} path chemin API sans le préfixe `/api/v1` (ex. `/invoices/<id>/pdf/download/`)
 * @param {{ accept?: string, signal?: AbortSignal }} [opts]
 * @returns {Promise<Blob>}
 */
export async function fetchAuthBlob(path, { accept = '*/*', signal } = {}) {
  const url = `${getApiBaseUrl()}/api/v1${path.startsWith('/') ? path : `/${path}`}`;
  const run = async () => {
    const token = await currentAccessToken();
    const headers = { Accept: accept };
    if (token) headers.Authorization = `Bearer ${token}`;
    return fetch(url, { headers, signal });
  };

  let res = await run();
  if (res.status === 401) {
    // Force le refresh du jeton via le client partagé, puis un seul nouvel essai.
    await apiRequestWithAuth('/seller/profile/').catch(() => {});
    res = await run();
  }
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    const err = new Error(serverMessage(res.status, text));
    err.status = res.status;
    throw err;
  }
  return res.blob();
}

/** Télécharge un blob sous un nom de fichier. */
export function saveBlobAs(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Nom de fichier sûr à partir d'un numéro de document (« FAC/11/0001 » → « FAC-11-0001 »). */
export function safeFileName(base, ext) {
  const clean = String(base || 'document').replace(/[\\/:*?"<>|\s]+/g, '-').replace(/-+/g, '-');
  return `${clean}.${ext}`;
}
