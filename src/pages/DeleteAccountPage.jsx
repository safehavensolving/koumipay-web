import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppShell } from '../components/layout/AppShell';
import { AppButton, AppCard } from '../components/ui';
import { OtpSixBoxes } from '../components/auth/OtpSixBoxes';
import { postOtpRequest, postOtpVerify } from '../api/auth';
import { deactivateSellerAccount } from '../api/partnerDomain';
import { ApiError } from '../api/client';
import { useAuth } from '../contexts/AuthContext';
import { lockAll } from '../utils/pinSession';
import { SECURITY_PIN_LENGTH, hasSecurityPin, verifySecurityPin } from '../utils/securityPin';

const STEP_CONFIRM = 'confirm';
const STEP_PIN = 'pin'; // code PIN, quand il est défini (comme koumi-pay)
const STEP_OTP = 'otp';
const STEP_DONE = 'done';

export function DeleteAccountPage() {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const [step, setStep] = useState(STEP_CONFIRM);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [otpValue, setOtpValue] = useState('');
  const [pinValue, setPinValue] = useState('');
  const [resendIn, setResendIn] = useState(0);
  const timerRef = useRef(null);

  const userPhone = user?.phone || '';

  function startCountdown(seconds = 60) {
    setResendIn(seconds);
    clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      setResendIn((prev) => {
        if (prev <= 1) {
          clearInterval(timerRef.current);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  }

  useEffect(() => () => clearInterval(timerRef.current), []);

  async function sendOtp() {
    try {
      await postOtpRequest(userPhone);
      startCountdown(60);
    } catch {
      setError("Impossible d'envoyer le code OTP. Vérifiez votre connexion.");
    }
  }

  async function handleConfirm() {
    if (!userPhone) {
      setError('Aucun numéro de téléphone associé à ce compte. Contactez le support.');
      return;
    }
    setError('');
    if (hasSecurityPin()) {
      setStep(STEP_PIN);
      return;
    }
    setLoading(true);
    try {
      await sendOtp();
      setStep(STEP_OTP);
    } finally {
      setLoading(false);
    }
  }

  async function handlePinSubmit(e) {
    e?.preventDefault?.();
    if (loading) return;
    if (pinValue.length !== SECURITY_PIN_LENGTH) {
      setError(`Saisissez votre code PIN à ${SECURITY_PIN_LENGTH} chiffres.`);
      return;
    }
    setLoading(true);
    setError('');
    try {
      if (!(await verifySecurityPin(pinValue))) {
        setError('Code PIN incorrect. Réessayez.');
        setPinValue('');
        return;
      }
      await sendOtp();
      setStep(STEP_OTP);
    } finally {
      setLoading(false);
    }
  }

  async function handleResend() {
    if (resendIn > 0) return;
    setError('');
    setLoading(true);
    try {
      await sendOtp();
    } finally {
      setLoading(false);
    }
  }

  async function handleOtpSubmit(e) {
    e.preventDefault();
    if (loading) return;
    if (otpValue.length !== 6) {
      setError('Saisissez le code reçu par SMS.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      await postOtpVerify(userPhone, otpValue);
      await deactivateSellerAccount('user_request');
      lockAll();
      setStep(STEP_DONE);
    } catch (e2) {
      setError(e2 instanceof ApiError ? e2.message : 'Code OTP invalide ou expiré, ou erreur de suppression.');
      setOtpValue('');
    } finally {
      setLoading(false);
    }
  }

  return (
    <AppShell>
      <button type="button" onClick={() => navigate('/account')} className="text-sm text-muted mb-4 cursor-pointer">
        ← Retour au compte
      </button>
      <h1 className="text-xl font-bold text-navy mb-4">Supprimer le compte</h1>

      <AppCard className="p-6 max-w-lg">
        {step === STEP_CONFIRM && (
          <div className="flex flex-col gap-4">
            <p className="text-sm text-navy leading-relaxed">
              Cette action est <strong>irréversible</strong>. En supprimant votre compte :
            </p>
            <ul className="flex flex-col gap-1.5">
              {[
                'Toutes vos données vendeur seront désactivées',
                'Votre boutique ne sera plus visible',
                'Vos produits, ventes et dépenses seront archivés',
                'Vous ne pourrez plus accéder à Koumi Pay',
                'Votre solde Wallet restant sera bloqué',
              ].map((item) => (
                <li key={item} className="flex gap-2 text-sm text-navy">
                  <span className="text-danger" aria-hidden>
                    ⊗
                  </span>
                  {item}
                </li>
              ))}
            </ul>
            <p className="text-sm text-muted">
              Pour confirmer, nous allons vous envoyer un code de vérification par SMS au {userPhone || 'numéro associé à votre compte'}.
            </p>
            {error && <p className="text-sm text-danger">{error}</p>}
            <AppButton label="Continuer et recevoir le code" variant="danger" onPress={handleConfirm} loading={loading} />
          </div>
        )}

        {step === STEP_PIN && (
          <form onSubmit={handlePinSubmit} className="flex flex-col gap-5">
            <p className="text-sm text-navy">Saisissez votre code PIN de sécurité pour continuer.</p>
            <OtpSixBoxes value={pinValue} onChange={setPinValue} length={SECURITY_PIN_LENGTH} />
            {error && <p className="text-sm text-danger text-center">{error}</p>}
            <AppButton
              label="Valider le code PIN"
              variant="danger"
              onPress={handlePinSubmit}
              loading={loading}
              disabled={pinValue.length !== SECURITY_PIN_LENGTH}
            />
          </form>
        )}

        {step === STEP_OTP && (
          <form onSubmit={handleOtpSubmit} className="flex flex-col gap-5">
            <p className="text-sm text-navy">
              Entrez le code à 6 chiffres envoyé par SMS au {userPhone} pour confirmer la suppression.
            </p>
            <OtpSixBoxes value={otpValue} onChange={setOtpValue} />
            {error && <p className="text-sm text-danger text-center">{error}</p>}
            <AppButton
              label="Confirmer la suppression"
              variant="danger"
              onPress={handleOtpSubmit}
              loading={loading}
              disabled={otpValue.length !== 6}
            />
            <button
              type="button"
              onClick={handleResend}
              disabled={resendIn > 0}
              className="text-sm text-emerald font-medium disabled:text-muted disabled:cursor-not-allowed cursor-pointer"
            >
              {resendIn > 0 ? `Renvoyer le code (${resendIn}s)` : 'Renvoyer le code'}
            </button>
          </form>
        )}

        {step === STEP_DONE && (
          <div className="flex flex-col gap-4">
            <p className="text-base font-semibold text-navy">Compte supprimé</p>
            <p className="text-sm text-muted">
              Votre espace vendeur a été désactivé. Vous allez être déconnecté de Koumi Pay.
            </p>
            <AppButton label="Terminer" onPress={logout} />
          </div>
        )}
      </AppCard>
    </AppShell>
  );
}
