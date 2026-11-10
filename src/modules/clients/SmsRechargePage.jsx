/**
 * Recharger mes SMS (KOUMI PAI `SmsRechargeScreen`, Master 1 §3.1) — packs
 * servis par le serveur, « Monnaie électronique » (page ChapChap Pay) ou
 * Wallet KOUMI (débit immédiat).
 *
 * ChapChap sur le web : la page de paiement s'ouvre dans un nouvel onglet
 * (préparé pendant le clic pour ne pas être bloqué). Le serveur n'accepte pas
 * le site comme lien de retour, donc cet onglet-ci interroge le statut — à
 * intervalle, au retour sur l'onglet et sur « J'ai payé — vérifier » — puis
 * appelle `confirm/`, qui relit la recharge (créditée à la confirmation
 * seulement). Le paiement en cours est gardé en localStorage : un
 * rechargement de page ne le perd pas.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { AppButton, AppCard, ConfirmModal } from '../../components/ui';
import { ModulePage, PageHeader, Spinner } from '../../components/layout/ModulePage';
import { formatGnf } from '../../utils/money';
import { SMS_PAYMENT_METHODS, confirmSmsPurchase, purchaseSmsPack } from './api';
import { PaymentChannels } from './components';
import { useAlert } from './useAlert';
import { unwrap } from './helpers';
import {
  PAYMENT_OUTCOME,
  checkOnlinePayment,
  closeWindow,
  hostedPaymentProblem,
  openBlankPaymentWindow,
  sendWindowToPayment,
} from './hostedPayment';
import { useSmsAccount } from './useSmsAccount';

const PENDING_KEY = 'koumi:sms:pendingPurchase';
const POLL_INTERVAL_MS = 4000;
// Au-delà, on arrête l'interrogation automatique (le bouton reste là).
const POLL_WINDOW_MS = 15 * 60 * 1000;
// Liens ChapChap valables 72 h : au-delà, plus rien ne peut changer.
const PENDING_MAX_AGE_MS = 73 * 3600 * 1000;

function readPending() {
  try {
    const raw = localStorage.getItem(PENDING_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw);
    if (!p?.reference || !p?.id || Date.now() - Number(p.createdAt || 0) > PENDING_MAX_AGE_MS) {
      localStorage.removeItem(PENDING_KEY);
      return null;
    }
    return p;
  } catch {
    return null;
  }
}

function writePending(p) {
  try {
    if (p) localStorage.setItem(PENDING_KEY, JSON.stringify(p));
    else localStorage.removeItem(PENDING_KEY);
  } catch {
    // Stockage indisponible : le paiement reste suivi tant que la page est ouverte.
  }
}

function RadioDot({ active }) {
  return (
    <span
      className={`size-5 rounded-full border-2 flex items-center justify-center flex-shrink-0 ${
        active ? 'border-emerald' : 'border-border'
      }`}
    >
      {active ? <span className="size-2.5 rounded-full bg-emerald" /> : null}
    </span>
  );
}

function SmsRecharge() {
  const navigate = useNavigate();
  const dialog = useAlert();
  const showDialog = dialog.show;
  const { account, loading, refresh } = useSmsAccount();
  const [packKey, setPackKey] = useState('');
  const [method, setMethod] = useState('');
  const [busy, setBusy] = useState(false);
  const [pending, setPendingState] = useState(() => readPending());
  const [checking, setChecking] = useState(false);
  const [popupBlocked, setPopupBlocked] = useState(false);
  const [confirmAbandon, setConfirmAbandon] = useState(false);
  const checkingRef = useRef(false);

  const setPending = useCallback((p) => {
    writePending(p);
    setPendingState(p);
  }, []);

  const packs = account?.packs || [];
  const selectedPack = packs.find((p) => p.key === packKey) || null;
  const balance = Number(account?.balance ?? 0);
  const afterBalance = selectedPack ? balance + Number(selectedPack.credits) : balance;
  const canPay = Boolean(selectedPack && method) && !busy && !pending;

  const showSuccess = useCallback(
    async (data) => {
      await refresh();
      showDialog('SMS rechargés', `+${data.credits} SMS crédités. Nouveau solde : ${data.balance} SMS.`, [
        { label: 'OK', onPress: () => navigate('/customers') },
      ]);
    },
    [navigate, refresh, showDialog]
  );

  /** Relit la recharge côté serveur (`confirm/`) et conclut. */
  const confirmPurchase = useCallback(
    async (purchaseId) => {
      const data = unwrap(await confirmSmsPurchase(purchaseId));
      if (data?.status === 'completed') {
        await showSuccess(data);
        return true;
      }
      showDialog(
        'Paiement en attente',
        data?.gateway_message || 'Validez le paiement sur votre téléphone puis revenez confirmer.'
      );
      return false;
    },
    [showDialog, showSuccess]
  );

  /** Interroge le serveur sur le paiement ChapChap en cours. */
  const verifyPending = useCallback(
    async ({ manual = false } = {}) => {
      const current = pending;
      if (!current || checkingRef.current) return;
      checkingRef.current = true;
      if (manual) setChecking(true);
      try {
        const { outcome } = await checkOnlinePayment(current.reference);
        if (outcome === PAYMENT_OUTCOME.PAID) {
          setPending(null);
          await confirmPurchase(current.id);
          return;
        }
        if (outcome === PAYMENT_OUTCOME.PENDING) {
          if (manual) {
            const problem = hostedPaymentProblem(outcome, formatGnf(Number(current.amount)));
            showDialog(problem.title, problem.message);
          }
          return;
        }
        setPending(null);
        await refresh();
        const problem = hostedPaymentProblem(outcome, formatGnf(Number(current.amount)));
        showDialog(problem.title, problem.message);
      } catch (e) {
        if (manual) showDialog('Vérification impossible', e instanceof ApiError ? e.message : 'Erreur réseau. Réessayez.');
      } finally {
        checkingRef.current = false;
        setChecking(false);
      }
    },
    [confirmPurchase, pending, refresh, setPending, showDialog]
  );

  // Interrogation automatique tant qu'un paiement est en cours.
  const verifyRef = useRef(verifyPending);
  useEffect(() => {
    verifyRef.current = verifyPending;
  }, [verifyPending]);

  useEffect(() => {
    if (!pending) return undefined;
    const startedAt = Date.now();
    const tick = () => {
      if (document.visibilityState === 'visible') verifyRef.current();
    };
    const timer = window.setInterval(() => {
      if (Date.now() - startedAt > POLL_WINDOW_MS) {
        window.clearInterval(timer);
        return;
      }
      tick();
    }, POLL_INTERVAL_MS);
    window.addEventListener('focus', tick);
    document.addEventListener('visibilitychange', tick);
    tick();
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', tick);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [pending]);

  async function onRecharge() {
    if (!canPay) return;
    // L'onglet doit s'ouvrir pendant le clic, avant toute requête.
    const win = method === 'chapchap' ? openBlankPaymentWindow() : null;
    setBusy(true);
    setPopupBlocked(false);
    try {
      let data = unwrap(await purchaseSmsPack({ pack: packKey, paymentMethod: method }));
      if (data?.status === 'pending' && data?.online_payment) {
        const op = data.online_payment;
        const entry = {
          id: data.id,
          reference: op.reference,
          amount: data.amount,
          credits: data.credits,
          paymentUrl: op.payment_url || '',
          createdAt: Date.now(),
        };
        if (!op.is_paid) {
          if (!op.payment_url) {
            closeWindow(win);
            const problem = hostedPaymentProblem(PAYMENT_OUTCOME.FAILED, formatGnf(Number(data.amount)));
            showDialog(problem.title, problem.message);
            return;
          }
          if (!sendWindowToPayment(win, op.payment_url)) {
            closeWindow(win);
            setPopupBlocked(true);
          }
        } else {
          closeWindow(win);
        }
        setPending(entry);
        return;
      }
      closeWindow(win);
      if (data?.status === 'pending') {
        data = unwrap(await confirmSmsPurchase(data.id));
      }
      if (data?.status === 'completed') {
        await showSuccess(data);
      } else {
        showDialog(
          'Paiement en attente',
          data?.gateway_message || 'Validez le paiement sur votre téléphone puis revenez confirmer.'
        );
      }
    } catch (e) {
      closeWindow(win);
      showDialog('Recharge impossible', e instanceof ApiError ? e.message : 'Erreur réseau. Réessayez.');
    } finally {
      setBusy(false);
    }
  }

  if (loading && !account) return <Spinner />;

  return (
    <div className="max-w-xl mx-auto">
      <PageHeader title="Recharger mes SMS" subtitle="Relances et notifications clients" backTo="/customers" />

      <div className="flex flex-col gap-4">
        <div className="bg-navy rounded-2xl p-5 text-white">
          <p className="text-xs text-white/70">Solde actuel</p>
          <p className="text-3xl font-bold mt-1">{balance} SMS</p>
          <p className="text-xs font-medium text-[#A7F3D0] mt-1">
            {selectedPack ? `Après recharge : ${afterBalance} SMS` : '1 SMS = 1 crédit'}
          </p>
        </div>

        {pending ? (
          <AppCard padding={18} className="border-emerald">
            <p className="text-base font-bold text-navy">Paiement en cours</p>
            <p className="text-sm text-muted mt-1">
              {formatGnf(Number(pending.amount))} · {pending.credits} SMS. Finalisez le paiement sur la page sécurisée
              ChapChap Pay ouverte dans un nouvel onglet, puis revenez ici : la recharge est vérifiée automatiquement.
            </p>
            {popupBlocked ? (
              <p className="text-xs text-warning-text-soft bg-warning-bg-soft border border-warning-border rounded-xl p-2.5 mt-3">
                Votre navigateur a bloqué l'ouverture de l'onglet. Utilisez le bouton « Ouvrir la page de paiement ».
              </p>
            ) : null}
            <div className="flex flex-col gap-2 mt-4">
              {pending.paymentUrl ? (
                <a
                  href={pending.paymentUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-emerald bg-white text-emerald py-3 px-5 text-sm font-medium hover:bg-emerald/5"
                >
                  🔒 Ouvrir la page de paiement
                </a>
              ) : null}
              <AppButton
                label="J'ai payé — vérifier"
                icon={<span>✓</span>}
                loading={checking}
                onPress={() => verifyPending({ manual: true })}
              />
              <button
                type="button"
                onClick={() => setConfirmAbandon(true)}
                className="text-sm font-medium text-muted py-1 cursor-pointer"
              >
                Abandonner ce paiement
              </button>
            </div>
          </AppCard>
        ) : null}

        <div>
          <h2 className="text-sm font-bold text-navy mb-2">Choisir un pack</h2>
          <div className="flex flex-col gap-2.5">
            {packs.map((pack) => {
              const active = packKey === pack.key;
              const savings = Number(pack.savings || 0);
              return (
                <button
                  key={pack.key}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setPackKey(pack.key)}
                  className={`flex items-center gap-3 rounded-2xl border p-4 text-left cursor-pointer ${
                    active ? 'border-emerald bg-[#F0FDF4]' : 'border-border bg-white hover:bg-light-gray'
                  }`}
                >
                  <RadioDot active={active} />
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-semibold text-navy">{pack.label}</span>
                    <span className="block text-xs text-muted">
                      {formatGnf(Number(pack.unit_price))} / SMS
                      {savings > 0 ? ` · Économie ${formatGnf(savings)}` : ''}
                    </span>
                  </span>
                  <span className="text-[15px] font-bold text-navy flex-shrink-0">{formatGnf(Number(pack.price))}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <h2 className="text-sm font-bold text-navy mb-2">Mode de paiement</h2>
          <div className="flex flex-col gap-2">
            {SMS_PAYMENT_METHODS.map((m) => {
              const active = method === m.key;
              return (
                <button
                  key={m.key}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setMethod(m.key)}
                  className={`flex items-center gap-3 rounded-2xl border px-4 py-3.5 text-left cursor-pointer ${
                    active ? 'border-emerald bg-[#F0FDF4]' : 'border-border bg-white hover:bg-light-gray'
                  }`}
                >
                  <RadioDot active={active} />
                  <span className="text-lg">{m.icon}</span>
                  <span className="text-sm font-medium text-navy">{m.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {method === 'chapchap' ? (
          <>
            <PaymentChannels />
            <div className="flex items-start gap-2 rounded-2xl bg-success-bg/60 border border-emerald/30 p-3">
              <span>🛡️</span>
              <p className="text-xs leading-relaxed text-navy">
                Vous choisissez votre moyen sur la page sécurisée ChapChap Pay, ouverte dans un nouvel onglet, puis
                vous revenez sur KOUMI PAI pour confirmer la recharge.
              </p>
            </div>
          </>
        ) : null}

        <AppButton
          label={`Recharger maintenant${selectedPack ? ` · ${formatGnf(Number(selectedPack.price))}` : ''}`}
          icon={<span>💬</span>}
          size="lg"
          loading={busy}
          disabled={!canPay}
          onPress={onRecharge}
        />

        <Link to="/sms/historique" className="text-center text-sm font-semibold text-navy py-2 hover:underline">
          🕘 Historique des SMS envoyés
        </Link>
      </div>

      <ConfirmModal
        visible={confirmAbandon}
        title="Abandonner ce paiement"
        message="Si vous avez déjà validé le paiement sur votre téléphone, il sera tout de même pris en compte dès sa confirmation et vous serez notifié."
        confirmText="Abandonner"
        destructive
        onConfirm={() => {
          setConfirmAbandon(false);
          setPopupBlocked(false);
          setPending(null);
          refresh();
        }}
        onClose={() => setConfirmAbandon(false)}
      />
      {dialog.node}
    </div>
  );
}

export function SmsRechargePage() {
  return <ModulePage>{() => <SmsRecharge />}</ModulePage>;
}
