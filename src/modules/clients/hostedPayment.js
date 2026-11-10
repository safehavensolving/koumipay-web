/**
 * Paiement par la page sécurisée ChapChap Pay — version web de
 * `koumi-pay/src/utils/hostedPayment.js`.
 *
 * Sur mobile, la page s'ouvre dans un navigateur intégré qui revient sur
 * `koumi-partner://payment-return`. Le serveur n'accepte comme lien de retour
 * que les schémas des applications ou une page de son propre domaine
 * (`is_allowed_app_return_url`, koumi-backend `apps/payments/online.py`) : le
 * site ne peut donc pas se faire rappeler. La page ChapChap s'ouvre dans un
 * nouvel onglet, finit sur la page de retour du serveur, et cet onglet-ci
 * interroge le statut (au retour sur l'onglet, à intervalle, ou sur le bouton
 * « J'ai payé — vérifier »).
 *
 * **Le statut ne vient jamais du navigateur** : seul le serveur sait si
 * l'argent est arrivé (`GET /payments/online/<ref>/?refresh=1`).
 */
import { getOnlinePayment } from './api';

/** Issues possibles, du point de vue du vendeur. */
export const PAYMENT_OUTCOME = {
  PAID: 'paid',
  REFUNDED: 'refunded',
  CANCELED: 'canceled',
  FAILED: 'failed',
  PENDING: 'pending',
};

export function outcomeOf(payment) {
  if (!payment) return PAYMENT_OUTCOME.PENDING;
  if (payment.is_paid) {
    if (payment.refunded) return PAYMENT_OUTCOME.REFUNDED;
    return payment.is_fulfilled ? PAYMENT_OUTCOME.PAID : PAYMENT_OUTCOME.PENDING;
  }
  if (payment.status === 'canceled') return PAYMENT_OUTCOME.CANCELED;
  if (['failed', 'error', 'expired'].includes(payment.status)) return PAYMENT_OUTCOME.FAILED;
  return PAYMENT_OUTCOME.PENDING;
}

/** Un coup d'œil au serveur : { outcome, payment }. */
export async function checkOnlinePayment(reference) {
  let payment = null;
  try {
    const json = await getOnlinePayment(reference);
    payment = json?.data || null;
  } catch {
    // Réseau capricieux : on reste « en attente », l'appelant réessaiera.
  }
  return { outcome: outcomeOf(payment), payment };
}

/**
 * À appeler **dans le gestionnaire du clic**, avant tout `await` : un
 * `window.open` lancé après une requête est bloqué par les navigateurs.
 */
export function openBlankPaymentWindow() {
  try {
    const win = window.open('', '_blank');
    if (win) {
      try {
        win.document.title = 'Paiement sécurisé…';
        win.document.body.innerHTML =
          '<p style="font-family:sans-serif;padding:24px;color:#0d1b2a">Ouverture de la page de paiement sécurisée ChapChap Pay…</p>';
      } catch {
        // Document inaccessible : sans importance.
      }
    }
    return win;
  } catch {
    return null;
  }
}

/** Envoie l'onglet préparé vers la page ChapChap ; `false` si bloqué/fermé. */
export function sendWindowToPayment(win, url) {
  if (!url) return false;
  if (win && !win.closed) {
    try {
      win.location.href = url;
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function closeWindow(win) {
  try {
    if (win && !win.closed) win.close();
  } catch {
    // ignore
  }
}

/** Message à afficher pour une issue autre qu'un succès. */
export function hostedPaymentProblem(outcome, formattedAmount) {
  switch (outcome) {
    case PAYMENT_OUTCOME.REFUNDED:
      return {
        title: 'Paiement à rembourser',
        message:
          `Votre paiement de ${formattedAmount} n'a pas pu être affecté (déjà réglé ` +
          "autrement). L'équipe KOUMI a été prévenue et vous remboursera.",
        tone: 'warning',
      };
    case PAYMENT_OUTCOME.CANCELED:
      return {
        title: 'Paiement non finalisé',
        message:
          "Le paiement n'a pas été confirmé. Si vous l'avez validé sur votre téléphone, " +
          'il sera pris en compte dès sa confirmation et vous serez notifié.',
        tone: 'info',
      };
    case PAYMENT_OUTCOME.PENDING:
      return {
        title: 'Paiement en cours de confirmation',
        message:
          "L'opérateur n'a pas encore confirmé votre paiement. Vous serez notifié dès " +
          "qu'il le sera — inutile de payer une seconde fois.",
        tone: 'info',
      };
    default:
      return {
        title: 'Paiement non abouti',
        message: "Le paiement n'a pas été confirmé. Aucun montant n'a été débité.",
        tone: 'danger',
      };
  }
}
