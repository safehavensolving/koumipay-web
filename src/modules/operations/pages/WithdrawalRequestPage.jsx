/**
 * Demande de retrait — portage de WithdrawalRequestScreen (mobile).
 *
 * **Les frais sont annoncés avant la validation**, à partir du wallet servi
 * par le serveur (`withdrawal_fee_rate`, `withdrawal_fee_breakdown`, réglés en
 * back-office) : aucun taux n'est écrit ici. Le mobile garde un repli à 3 %
 * pour un serveur ancien ; le site, lui, ne propose pas de valider tant que le
 * taux n'est pas connu — on n'annonce pas un montant qu'on ne sait pas.
 *
 * **À qui vont ces frais** (6 nov. 2026) : « Frais d'intégrateur de paiement »,
 * et la part KOUMI garde sa propre ligne tant qu'elle n'est pas nulle. Sans le
 * détail (serveur plus ancien), une seule ligne « Frais de retrait ».
 */
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ModulePage, PageHeader } from '../../../components/layout/ModulePage';
import { AppButton, AppCard, AppInput } from '../../../components/ui';
import { formatGnf } from '../../../utils/money';
import { getWallet, requestWithdrawal, unwrap } from '../api';
import { ErrorBanner } from '../components/shared';

const METHODS = [
  { value: 'mobile_money', label: 'Mobile Money', icon: '📱', hint: 'Orange Money, MTN MoMo…' },
  { value: 'bank', label: 'Virement bancaire', icon: '🏦', hint: 'IBAN / RIB Guinéen' },
];

const MIN_AMOUNT = 1000;

function formatRate(rate) {
  return String(Math.round(Number(rate) * 100) / 100).replace('.', ',');
}

function FeeLine({ label, value, total = false }) {
  return (
    <div className={`flex justify-between gap-3 ${total ? 'border-t border-border pt-2.5 mt-1' : ''}`}>
      <span className={total ? 'text-sm font-bold text-navy' : 'text-sm text-muted'}>{label}</span>
      <span className={total ? 'text-base font-bold text-emerald' : 'text-sm font-medium text-navy'}>{value}</span>
    </div>
  );
}

function Withdrawal() {
  const navigate = useNavigate();
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('mobile_money');
  const [accountNumber, setAccountNumber] = useState('');
  const [accountName, setAccountName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  // `null` tant que le serveur n'a pas répondu : pas de taux de repli ici.
  const [feeRate, setFeeRate] = useState(null);
  const [feeParts, setFeeParts] = useState(null);
  const [rateError, setRateError] = useState('');

  const loadRate = useCallback(async () => {
    setRateError('');
    try {
      const wallet = unwrap(await getWallet());
      const rate = Number(wallet?.withdrawal_fee_rate);
      if (Number.isFinite(rate) && rate >= 0) setFeeRate(rate);
      else setRateError('Le taux des frais de retrait est indisponible.');
      const parts = wallet?.withdrawal_fee_breakdown;
      const integrator = Number(parts?.integrator_rate);
      const koumi = Number(parts?.koumi_rate);
      if (parts && Number.isFinite(integrator) && Number.isFinite(koumi)) setFeeParts({ integrator, koumi });
    } catch (e) {
      setRateError(e?.message || 'Impossible de lire les frais de retrait.');
    }
  }, []);

  useEffect(() => {
    loadRate();
  }, [loadRate]);

  const parsedAmount = parseFloat(amount.replace(/\s/g, '').replace(',', '.')) || 0;
  const rateKnown = feeRate != null;
  // Montant retenu calculé sur le **taux total** (celui que le serveur figera) ;
  // la part KOUMI est le reste, la somme des lignes vaut donc le total retenu.
  const feeAmount = rateKnown ? Math.round((parsedAmount * feeRate) / 100) : 0;
  const integratorAmount = feeParts ? Math.min(feeAmount, Math.round((parsedAmount * feeParts.integrator) / 100)) : feeAmount;
  const koumiAmount = Math.max(0, feeAmount - integratorAmount);
  const netAmount = Math.max(0, parsedAmount - feeAmount);

  async function handleSubmit() {
    setError('');
    if (!rateKnown) {
      setError('Les frais de retrait doivent être connus avant de valider. Réessayez.');
      return;
    }
    if (parsedAmount < MIN_AMOUNT) {
      setError(`Montant minimum : ${formatGnf(MIN_AMOUNT)}`);
      return;
    }
    if (!accountNumber.trim()) {
      setError('Numéro de compte obligatoire.');
      return;
    }
    if (!accountName.trim()) {
      setError('Nom du titulaire obligatoire.');
      return;
    }
    setLoading(true);
    try {
      await requestWithdrawal({
        amount: parsedAmount,
        method,
        account_number: accountNumber.trim(),
        account_name: accountName.trim(),
      });
      setSuccess(true);
    } catch (e) {
      setError(e?.message || 'Impossible de créer le retrait.');
    } finally {
      setLoading(false);
    }
  }

  if (success) {
    return (
      <AppCard className="max-w-md mx-auto mt-8 text-center" padding={32}>
        <div className="size-20 mx-auto rounded-full bg-success-bg flex items-center justify-center text-4xl">✅</div>
        <p className="text-xl font-bold text-navy mt-5">Demande envoyée !</p>
        <p className="text-sm text-muted mt-2">
          Votre retrait de {formatGnf(parsedAmount)} a été soumis.
          <br />
          L&apos;équipe Koumi va traiter votre demande.
        </p>
        <AppButton label="Retour au wallet" className="mt-6 w-full" onPress={() => navigate('/wallet')} />
      </AppCard>
    );
  }

  return (
    <div className="max-w-xl">
      <PageHeader title="Demande de retrait" subtitle="Mon Wallet" backTo="/wallet" />

      <div className="flex flex-col gap-5">
        <AppInput
          label="Montant (GNF)"
          inputMode="numeric"
          placeholder={`Min. ${formatGnf(MIN_AMOUNT)}`}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          hint={parsedAmount >= MIN_AMOUNT ? `✓ ${formatGnf(parsedAmount)}` : undefined}
        />

        <div>
          <p className="block text-sm font-medium text-navy mb-1.5">Méthode de retrait</p>
          <div className="grid grid-cols-2 gap-2.5">
            {METHODS.map((m) => {
              const active = method === m.value;
              return (
                <button
                  key={m.value}
                  type="button"
                  onClick={() => setMethod(m.value)}
                  className={`flex flex-col items-center gap-1 rounded-2xl border p-3.5 text-center cursor-pointer ${
                    active ? 'border-emerald bg-success-bg' : 'border-border bg-white hover:bg-light-gray'
                  }`}
                >
                  <span className="text-2xl">{m.icon}</span>
                  <span className={`text-sm font-semibold ${active ? 'text-emerald' : 'text-navy'}`}>{m.label}</span>
                  <span className="text-[11px] text-muted">{m.hint}</span>
                </button>
              );
            })}
          </div>
        </div>

        <AppInput
          label={method === 'mobile_money' ? 'Numéro de téléphone Mobile Money' : 'IBAN / RIB'}
          placeholder={method === 'mobile_money' ? '+224 6XX XXX XXX' : 'GN000…'}
          type={method === 'mobile_money' ? 'tel' : 'text'}
          value={accountNumber}
          onChange={(e) => setAccountNumber(e.target.value)}
        />

        <AppInput
          label="Nom du titulaire du compte"
          placeholder="Mamadou Diallo"
          value={accountName}
          onChange={(e) => setAccountName(e.target.value)}
        />

        <ErrorBanner message={error} />

        {rateError ? (
          <ErrorBanner
            message={rateError}
            action={
              <button type="button" onClick={loadRate} className="text-xs font-semibold underline cursor-pointer">
                Réessayer
              </button>
            }
          />
        ) : null}

        {/* Ce qui sera réellement versé — affiché avant la validation. */}
        {parsedAmount >= MIN_AMOUNT && rateKnown ? (
          <AppCard className="flex flex-col gap-2">
            <FeeLine label="Montant demandé" value={formatGnf(parsedAmount)} />
            <FeeLine
              label={
                feeParts
                  ? `Frais d'intégrateur de paiement (${formatRate(feeParts.integrator)} %)`
                  : `Frais de retrait (${formatRate(feeRate)} %)`
              }
              value={`− ${formatGnf(integratorAmount)}`}
            />
            {koumiAmount > 0 && feeParts ? (
              <FeeLine label={`Frais KOUMI (${formatRate(feeParts.koumi)} %)`} value={`− ${formatGnf(koumiAmount)}`} />
            ) : null}
            <FeeLine label="Vous recevrez" value={formatGnf(netAmount)} total />
            <p className="text-xs text-muted mt-1 leading-5">
              Les frais d&apos;intégrateur de paiement sont ceux du service qui verse l&apos;argent sur votre compte — ce
              n&apos;est pas une commission sur vos ventes, et vos clients règlent leurs commandes sans aucun frais.
            </p>
          </AppCard>
        ) : null}

        <div className="flex items-start gap-2 rounded-xl bg-info-bg px-3 py-2.5 text-sm text-info-text">
          <span>ℹ️</span>
          <span>Votre retrait sera traité sous 24-48h ouvrées par l&apos;équipe Koumi.</span>
        </div>

        <AppButton
          label="Confirmer le retrait"
          icon="🏦"
          size="lg"
          loading={loading}
          disabled={!rateKnown}
          onPress={handleSubmit}
        />
      </div>
    </div>
  );
}

export function WithdrawalRequestPage() {
  return <ModulePage>{() => <Withdrawal />}</ModulePage>;
}
