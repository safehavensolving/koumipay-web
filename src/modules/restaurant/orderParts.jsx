/**
 * Ce que le restaurateur peut faire sur une commande en ligne — portage de
 * components/restaurant/OrderActionPanel.js. Depuis le 26 oct. 2026 plus
 * aucune étape : chrono de préparation, contact du livreur KOUMI et
 * « Prévenir KOUMI » (motifs servis par le serveur).
 */
import { useEffect, useState } from 'react';
import { AppButton, AppModal } from '../../components/ui';
import { formatDateTime } from '../../utils/format';

function formatMinutes(total) {
  const minutes = Math.max(0, Math.floor(total));
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`;
}

/** Chrono : temps écoulé depuis la prise en charge, comparé au temps annoncé. */
export function PrepTimer({ order }) {
  const running = order.status === 'preparing' && Boolean(order.preparing_at);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!running) return undefined;
    const id = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(id);
  }, [running]);

  const estimated = Number(order.estimated_prep_minutes || 0);
  let elapsed = null;
  if (running) elapsed = (now - new Date(order.preparing_at).getTime()) / 60000;
  else if (order.actual_prep_minutes != null) elapsed = Number(order.actual_prep_minutes);
  if (elapsed == null && !estimated) return null;

  const late = estimated > 0 && elapsed != null && elapsed > estimated;
  return (
    <div className={`flex items-center gap-3 rounded-2xl border p-4 ${late ? 'border-danger-border bg-danger-bg-soft' : 'border-border bg-white'}`}>
      <span className="text-xl">{running ? '⏳' : '⏱️'}</span>
      <div className="flex-1">
        <p className="text-sm font-semibold text-navy">{running ? 'Préparation en cours' : 'Temps de préparation'}</p>
        <p className="text-xs text-muted">
          {elapsed != null ? `Réel : ${formatMinutes(elapsed)}` : 'Réel : —'}
          {estimated ? ` · Annoncé : ${formatMinutes(estimated)}` : ''}
        </p>
      </div>
      {late ? <span className="text-xs font-bold text-danger">Retard</span> : null}
    </div>
  );
}

/** Livreur KOUMI : contact seulement, jamais de suivi GPS (13 oct. 2026). */
export function CourierCard({ tracking, status }) {
  if (!tracking && status !== 'delivering' && status !== 'ready') return null;
  if (!tracking) {
    return (
      <div className="bg-white border border-border rounded-2xl p-4 text-sm text-muted">
        🛵{' '}
        {status === 'ready'
          ? "KOUMI affecte un livreur : ses coordonnées s'afficheront ici."
          : 'Livreur en cours d’affectation par KOUMI.'}
      </div>
    );
  }
  const phone = String(tracking.courier_phone || '').replace(/[^\d+]/g, '');
  return (
    <div className="bg-white border border-border rounded-2xl p-4">
      <div className="flex items-center gap-3">
        <span className="size-10 rounded-full bg-success-bg flex items-center justify-center">🛵</span>
        <div>
          <p className="text-sm font-semibold text-navy">{tracking.courier_name || 'Livreur KOUMI'}</p>
          {tracking.status_label ? <p className="text-xs text-muted">{tracking.status_label}</p> : null}
        </div>
      </div>
      {phone ? (
        <div className="flex gap-2 mt-3">
          <a href={`tel:${phone}`} className="flex-1 text-center text-sm font-medium border border-border rounded-xl py-2 hover:bg-light-gray">
            📞 Appeler
          </a>
          <a
            href={`https://wa.me/${phone.replace(/^\+/, '')}`}
            target="_blank"
            rel="noreferrer"
            className="flex-1 text-center text-sm font-medium border border-border rounded-xl py-2 hover:bg-light-gray"
          >
            💬 WhatsApp
          </a>
        </div>
      ) : null}
    </div>
  );
}

/** Le restaurateur constate et prévient — il ne décide plus (26 oct. 2026). */
export function OrderActionPanel({ order, busy, onNotify }) {
  const [open, setOpen] = useState(false);
  const [noticeKey, setNoticeKey] = useState('');
  const [note, setNote] = useState('');
  const notices = order.seller_notices || [];
  // Une commande terminée ou annulée n'attend plus rien de personne.
  const closed = order.status === 'delivered' || order.status === 'cancelled';

  async function send() {
    if (!noticeKey) return;
    setOpen(false);
    if (await onNotify(noticeKey, note.trim())) {
      setNoticeKey('');
      setNote('');
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="bg-success-bg/60 border border-emerald/30 rounded-2xl p-4">
        <p className="text-sm font-semibold text-navy">🛡️ Avancement de la commande</p>
        <p className="text-sm text-muted mt-1">
          Les étapes (confirmation, préparation, livraison, vente) sont confirmées par l'équipe KOUMI, qui attribue aussi le
          livreur. Vous les voyez avancer ici en direct.
        </p>
      </div>
      {!closed && notices.length ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          disabled={busy}
          className="flex items-center gap-3 bg-emerald text-white rounded-2xl px-4 py-3 text-left cursor-pointer hover:bg-emerald/90 disabled:opacity-60"
        >
          <span className="text-lg">🔔</span>
          <span className="flex-1">
            <span className="block text-[15px] font-semibold">{busy ? 'Envoi…' : 'Prévenir KOUMI'}</span>
            <span className="block text-xs text-white/80">Commande prête, retard, rupture… nous enchaînons.</span>
          </span>
        </button>
      ) : null}

      <AppModal visible={open} onClose={() => setOpen(false)} title="Prévenir KOUMI">
        <p className="text-sm text-muted mb-3">L'équipe est alertée immédiatement.</p>
        <div className="flex flex-col gap-2">
          {notices.map((n) => (
            <label
              key={n.key}
              className={`flex items-center gap-3 border rounded-xl px-3 py-2.5 cursor-pointer ${
                noticeKey === n.key ? 'border-emerald bg-success-bg/50' : 'border-border'
              }`}
            >
              <input
                type="radio"
                name="food-notice"
                checked={noticeKey === n.key}
                onChange={() => setNoticeKey(n.key)}
                className="accent-emerald"
              />
              <span className="text-sm text-navy">{n.label}</span>
            </label>
          ))}
        </div>
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Précision (facultatif)"
          className="w-full mt-3 border border-border rounded-xl px-3 py-2.5 text-sm outline-none focus:border-emerald"
        />
        <div className="flex gap-2 mt-4">
          <AppButton label="Retour" variant="ghost" className="flex-1" onPress={() => setOpen(false)} />
          <AppButton label="Envoyer" className="flex-1" disabled={!noticeKey} onPress={send} />
        </div>
      </AppModal>
    </div>
  );
}

/** Frise de la commande — lecture seule. */
export function Timeline({ steps }) {
  if (!steps.length) return <p className="text-sm text-muted">Aucune étape pour le moment.</p>;
  return (
    <ol className="flex flex-col">
      {steps.map((step, i) => {
        const done = Boolean(step.at);
        const last = i === steps.length - 1;
        return (
          <li key={step.key || i} className="flex gap-3">
            <div className="flex flex-col items-center">
              <span
                className={`size-5 rounded-full flex items-center justify-center text-[11px] text-white ${done ? 'bg-emerald' : 'bg-border'}`}
              >
                {done ? '✓' : ''}
              </span>
              {!last ? <span className={`w-0.5 flex-1 min-h-6 ${done ? 'bg-emerald' : 'bg-border'}`} /> : null}
            </div>
            <div className="pb-4">
              <p className={`text-sm ${done ? 'font-semibold text-navy' : 'text-muted'}`}>{step.label}</p>
              <p className="text-xs text-muted">{formatDateTime(step.at) || 'En attente'}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
