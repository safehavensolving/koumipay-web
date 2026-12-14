/**
 * Confirmer l'arrivée d'un client — portage de
 * koumi-pay/src/screens/BookingArrivalScanScreen.js (cahier des charges
 * « Réservation hôtel / résidence avec acompte », §5, §8.9 — 23 nov. 2026).
 *
 * Deux temps, et c'est la règle de l'écran : **on lit, puis on valide.**
 * Le scan rend la réservation, les dates, le solde et le montant qui sera
 * crédité — sans rien écrire. La confirmation est irréversible : elle prélève
 * la commission de KOUMI et crédite le wallet.
 *
 * **Aucune règle n'est rejouée ici.** Le serveur dit si l'arrivée peut être
 * confirmée (`can_confirm`) et sinon pourquoi (`blocked_reason`).
 *
 * Différence avec le mobile : pas de caméra imposée. Le code arrive par
 *   - une douchette 2D (elle tape le jeton puis Entrée, comme à la caisse),
 *   - un copier-coller du code,
 *   - la webcam, quand le navigateur sait lire un QR (`BarcodeDetector` :
 *     Chrome / Edge / Android). Ailleurs le bouton n'est pas proposé.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppButton, AppModal, AppToast, useToast } from '../../../components/ui';
import { PageHeader } from '../../../components/layout/ModulePage';
import { BiensPage } from '../BiensPage';
import { confirmBookingArrival, scanBookingArrivalCode } from '../api';
import { errorMessage, formatAmount, formatDay, modulePaths } from '../constants';
import { ConfirmDialog, InfoRow, Section } from '../components/Common';

const METHODS = [
  {
    key: 'cash',
    label: 'Le client a payé le reste en espèces',
    icon: '💵',
    hint: "Le solde entre dans votre caisse : KOUMI ne vous verse que ce qu'elle détient.",
  },
  {
    key: 'koumipay',
    label: 'Le reste a été réglé via KOUMI',
    icon: '📲',
    hint: "Possible seulement si le client a déjà payé le solde dans l'application.",
  },
  {
    key: 'no_show',
    label: 'Le client ne s’est pas présenté',
    icon: '🚫',
    hint: 'La règle de non-présentation de votre établissement est appliquée.',
  },
];

const money = (value) => formatAmount(value, 'GNF');

const canReadQrWithCamera = () =>
  typeof window !== 'undefined' && 'BarcodeDetector' in window && Boolean(navigator.mediaDevices?.getUserMedia);

/** Lecture d'un QR à la webcam (BarcodeDetector). Rend le premier code lu. */
function CameraScanModal({ visible, onScanned, onClose }) {
  const videoRef = useRef(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!visible) return undefined;
    let stream = null;
    let timer = null;
    let stopped = false;
    setError('');

    (async () => {
      try {
        // eslint-disable-next-line no-undef
        const detector = new BarcodeDetector({ formats: ['qr_code'] });
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (stopped) return;
        const video = videoRef.current;
        video.srcObject = stream;
        await video.play();
        const tick = async () => {
          if (stopped) return;
          try {
            const codes = await detector.detect(video);
            const value = codes?.[0]?.rawValue;
            if (value) {
              onScanned(value);
              return;
            }
          } catch {
            // Image pas encore prête : on réessaie au tour suivant.
          }
          timer = window.setTimeout(tick, 250);
        };
        tick();
      } catch (e) {
        setError(
          e?.name === 'NotAllowedError'
            ? "L'accès à la caméra a été refusé. Autorisez-le dans le navigateur, ou utilisez la douchette."
            : "La caméra n'a pas pu démarrer. Utilisez la douchette ou collez le code."
        );
      }
    })();

    return () => {
      stopped = true;
      if (timer) window.clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [visible, onScanned]);

  return (
    <AppModal visible={visible} onClose={onClose} title="Code d'arrivée">
      <p className="text-sm text-muted mb-3">Demandez au client d'afficher son code dans KOUMI, et placez le QR code face à la caméra.</p>
      {error ? (
        <p className="text-sm text-danger-text bg-danger-bg rounded-xl p-3">{error}</p>
      ) : (
        <video ref={videoRef} className="w-full rounded-xl bg-black aspect-square object-cover" muted playsInline />
      )}
    </AppModal>
  );
}

function ArrivalScan({ variant }) {
  const P = modulePaths(variant);
  const { toast, showToast } = useToast();
  const inputRef = useRef(null);
  const [code, setCode] = useState('');
  const [booking, setBooking] = useState(null);
  const [token, setToken] = useState('');
  const [method, setMethod] = useState('cash');
  const [busy, setBusy] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [result, setResult] = useState(null);

  // Le champ est prêt dès l'ouverture : une douchette tape directement dedans.
  useEffect(() => {
    if (!booking) inputRef.current?.focus();
  }, [booking]);

  const readCode = useCallback(
    async (raw) => {
      const value = String(raw || '').trim();
      if (!value || busy) return;
      setCameraOpen(false);
      setBusy(true);
      try {
        const json = await scanBookingArrivalCode(value);
        setBooking(json?.data || null);
        setToken(value);
        setMethod('cash');
        setCode('');
        setResult(null);
      } catch (e) {
        setBooking(null);
        setToken('');
        // Le motif vient du serveur : code d'un autre établissement, séjour
        // annulé, arrivée déjà confirmée…
        showToast({ message: errorMessage(e, "Ce code d'arrivée n'a pas pu être lu."), type: 'error', duration: 6000 });
      } finally {
        setBusy(false);
      }
    },
    [busy, showToast]
  );

  async function changeMethod(nextMethod) {
    setMethod(nextMethod);
    if (!token) return;
    try {
      const json = await scanBookingArrivalCode(token, nextMethod);
      setBooking(json?.data || null);
    } catch {
      // On garde le dernier montant lu plutôt qu'un écran vidé par le réseau.
    }
  }

  async function confirm() {
    setBusy(true);
    try {
      const json = await confirmBookingArrival(token, method);
      const credited = Number(json?.data?.wallet_credit);
      const debt = Number(json?.data?.commission_debt);
      setResult(
        credited > 0
          ? `${money(credited)} crédités sur votre wallet.`
          : debt > 0
            ? `Vous avez encaissé ce séjour directement. La commission KOUMI de ${money(debt)} sera retenue sur vos prochains versements.`
            : 'La réservation est enregistrée comme honorée.'
      );
      setBooking(null);
      setToken('');
    } catch (e) {
      showToast({ message: errorMessage(e, 'Confirmation impossible. Réessayez dans un instant.'), type: 'error', duration: 6000 });
    } finally {
      setBusy(false);
      setConfirmOpen(false);
    }
  }

  function reset() {
    setBooking(null);
    setToken('');
    setResult(null);
  }

  const preview = booking?.preview || {};
  const methods = booking
    ? METHODS.filter(
        (m) =>
          // Un moyen que l'établissement n'accepte pas n'est pas proposé : le serveur refuserait.
          (m.key !== 'cash' || booking.balance_cash_ok !== false) &&
          (m.key !== 'koumipay' || booking.balance_koumipay_ok !== false)
      )
    : [];
  const nights = Number(booking?.nights || 0);

  return (
    <div className="max-w-2xl mx-auto">
      <PageHeader title="Confirmer une arrivée" subtitle="Scannez le code du client à la réception" backTo={P.home} />

      {result ? (
        <div className="flex gap-3 bg-success-bg border border-emerald/30 rounded-2xl p-4 mb-4">
          <span aria-hidden className="text-xl">✅</span>
          <div>
            <p className="text-sm font-semibold text-emerald">Arrivée confirmée</p>
            <p className="text-sm text-navy mt-0.5">{result}</p>
          </div>
        </div>
      ) : null}

      {!booking ? (
        <Section>
          <div className="text-center py-4">
            <p className="text-4xl" aria-hidden>🔳</p>
            <p className="text-base font-semibold text-navy mt-2">Scannez le code du client</p>
            <p className="text-sm text-muted mt-1 max-w-md mx-auto">
              À son arrivée, le client affiche son code dans l'application KOUMI. Vous verrez son séjour et le montant qui
              vous sera versé avant de confirmer quoi que ce soit.
            </p>
          </div>
          <form
            className="flex flex-col sm:flex-row gap-2 mt-2"
            onSubmit={(e) => {
              e.preventDefault();
              readCode(code);
            }}
          >
            <input
              ref={inputRef}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="Scannez à la douchette ou collez le code…"
              autoComplete="off"
              spellCheck={false}
              className="flex-1 px-4 py-3 rounded-xl border border-border text-sm text-navy focus:outline-none focus:border-emerald focus:ring-2 focus:ring-emerald/20"
            />
            <AppButton label="Lire le code" loading={busy} disabled={!code.trim()} onPress={() => readCode(code)} />
          </form>
          <p className="flex items-center gap-2 text-xs text-muted mt-2">
            <span className="size-2 rounded-full bg-[#16A34A]" aria-hidden /> Scanner prêt — la douchette valide toute seule.
          </p>
          {canReadQrWithCamera() ? (
            <AppButton
              className="w-full mt-3"
              variant="secondary"
              label="Scanner avec la caméra"
              icon={<span>📷</span>}
              disabled={busy}
              onPress={() => setCameraOpen(true)}
            />
          ) : null}
        </Section>
      ) : (
        <div className="flex flex-col gap-4">
          <Section>
            <p className="text-[13px] font-extrabold text-emerald tracking-wider">{booking.reference}</p>
            <p className="text-lg font-bold text-navy mt-1">{booking.customer_name}</p>
            <p className="text-sm text-muted">{booking.customer_phone}</p>
            <div className="h-px bg-border my-3" />
            <InfoRow label="Chambre / bien" value={booking.property_title} />
            <InfoRow
              label="Séjour"
              value={
                booking.start_date
                  ? `${formatDay(booking.start_date)} → ${formatDay(booking.end_date)} (${nights} nuit${nights !== 1 ? 's' : ''})`
                  : 'Dates non précisées'
              }
            />
            <InfoRow label="Total du séjour" value={money(booking.total_amount)} />
            <InfoRow label="Déjà payé via KOUMI" value={money(booking.amount_paid)} />
            <div className="flex justify-between gap-4 py-2 text-sm border-t border-border">
              <span className="text-muted">Reste à encaisser</span>
              <span className="text-navy font-bold">{money(booking.balance_due)}</span>
            </div>
          </Section>

          <div>
            <h2 className="text-[15px] font-semibold text-navy mb-2">Comment le reste a-t-il été réglé ?</h2>
            <div className="flex flex-col gap-2">
              {methods.map((m) => (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => changeMethod(m.key)}
                  className={`flex gap-3 text-left rounded-2xl border-[1.5px] p-3.5 cursor-pointer ${
                    method === m.key ? 'border-emerald bg-[#F0FDF4]' : 'border-border bg-white hover:bg-light-gray'
                  }`}
                >
                  <span aria-hidden className="text-lg">{m.icon}</span>
                  <span>
                    <span className="block text-sm font-semibold text-navy">{m.label}</span>
                    <span className="block text-xs text-muted mt-0.5">{m.hint}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="bg-[#064E3B] rounded-2xl p-4">
            <p className="text-white/75 text-[12.5px] font-semibold">Montant qui vous sera versé</p>
            <p className="text-white text-[26px] font-black mt-0.5">{money(preview.wallet_credit)}</p>
            {preview.explanation ? <p className="text-white/85 text-[12.5px] mt-1.5">{preview.explanation}</p> : null}
          </div>

          {booking.can_confirm ? (
            <AppButton size="lg" label="Confirmer l'arrivée" loading={busy} onPress={() => setConfirmOpen(true)} />
          ) : (
            <div className="flex gap-2 bg-[#FFFBEB] rounded-2xl p-3.5">
              <span aria-hidden>ℹ️</span>
              <p className="text-sm text-[#92400E]">{booking.blocked_reason}</p>
            </div>
          )}

          <AppButton variant="ghost" label="Scanner un autre code" disabled={busy} onPress={reset} />
        </div>
      )}

      <CameraScanModal visible={cameraOpen} onScanned={readCode} onClose={() => setCameraOpen(false)} />
      <ConfirmDialog
        visible={confirmOpen}
        title="Confirmer l'arrivée"
        message={
          method === 'no_show'
            ? `Déclarer que ${booking?.customer_name || 'le client'} ne s'est pas présenté ? Cette déclaration ne peut pas être reprise.`
            : `${money(preview.wallet_credit)} seront crédités sur votre wallet, commission KOUMI déduite. Cette confirmation ne peut pas être reprise.`
        }
        destructive={method === 'no_show'}
        busy={busy}
        onConfirm={confirm}
        onClose={() => setConfirmOpen(false)}
      />
      <AppToast {...toast} />
    </div>
  );
}

export function BookingArrivalScanPage() {
  return <BiensPage variant="hotel">{() => <ArrivalScan variant="hotel" />}</BiensPage>;
}
