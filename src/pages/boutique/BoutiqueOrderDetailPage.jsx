/**
 * Fiche d'une commande en ligne — portage de BoutiqueOrderDetailScreen.
 * Depuis le 26 oct. 2026 le vendeur ne fait avancer aucune étape : il
 * constate, prévient KOUMI (motifs servis par le serveur) et valide la vente
 * une fois la commande livrée.
 */
import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { AppButton, AppModal, AppToast, useToast } from '../../components/ui';
import { BoutiqueLayout, CenterMessage, PageHeader, Spinner } from '../../components/boutique/BoutiqueLayout';
import { STATUS_LABELS, StatusPill } from '../../components/boutique/orderStatus';
import { getShopOrder, notifyKoumiAboutShopOrder, validateShopOrderSale } from '../../api/boutiqueOnline';
import { formatGnf } from '../../utils/money';
import { formatDateTime } from '../../utils/format';

const PAYMENT_METHOD_LABELS = {
  cash: 'Paiement à la livraison',
  mobile_money: 'Mobile Money',
  card: 'Carte bancaire',
};

function errorMessage(e, fallback) {
  return e?.errors?.[0]?.message || e?.message || fallback;
}

function Section({ title, hint, children }) {
  return (
    <section className="bg-white border border-border rounded-2xl p-4">
      <h2 className="text-[15px] font-semibold text-navy">{title}</h2>
      {hint ? <p className="text-xs text-muted mt-1">{hint}</p> : null}
      <div className="mt-3">{children}</div>
    </section>
  );
}

function Row({ label, value, strong, tone }) {
  if (value === null || value === undefined || value === '') return null;
  return (
    <div className="flex justify-between gap-4 py-1.5 text-sm">
      <span className="text-muted">{label}</span>
      <span className={`text-right ${strong ? 'font-bold text-navy' : 'text-navy'}`} style={tone ? { color: tone } : undefined}>
        {value}
      </span>
    </div>
  );
}

function Timeline({ steps }) {
  if (!steps.length) return <p className="text-sm text-muted">Aucune étape pour le moment.</p>;
  return (
    <ol className="flex flex-col">
      {steps.map((step, i) => {
        const done = Boolean(step.at);
        const last = i === steps.length - 1;
        return (
          <li key={step.key} className="flex gap-3">
            <div className="flex flex-col items-center">
              <span
                className={`size-5 rounded-full flex items-center justify-center text-[11px] text-white ${
                  done ? 'bg-emerald' : 'bg-border'
                }`}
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

/** Livreur KOUMI : contact seulement, jamais de suivi GPS (13 oct. 2026). */
function CourierCard({ tracking, status }) {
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

function NotifyPanel({ order, busy, onNotify }) {
  const [open, setOpen] = useState(false);
  const [noticeKey, setNoticeKey] = useState('');
  const [note, setNote] = useState('');
  const notices = order.seller_notices || [];
  const closed = order.status === 'delivered' || order.status === 'cancelled';

  async function send() {
    if (!noticeKey) return;
    setOpen(false);
    const ok = await onNotify(noticeKey, note.trim());
    if (ok) {
      setNoticeKey('');
      setNote('');
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="bg-success-bg/60 border border-emerald/30 rounded-2xl p-4">
        <p className="text-sm font-semibold text-navy">🛡️ Avancement de la commande</p>
        <p className="text-sm text-muted mt-1">
          Les étapes (confirmation, préparation, livraison, vente) sont confirmées par l'équipe KOUMI, qui
          attribue aussi le livreur. Vous les voyez avancer ici.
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
                name="notice"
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

function OrderDetail({ orderId }) {
  const { toast, showToast } = useToast();
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notifying, setNotifying] = useState(false);
  const [validating, setValidating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setOrder(await getShopOrder(orderId));
    } catch (e) {
      setError(e?.message || 'Impossible de charger la commande.');
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleNotify(notice, note) {
    setNotifying(true);
    try {
      await notifyKoumiAboutShopOrder(orderId, notice, note);
      showToast({ message: 'KOUMI est prévenue : l’équipe traite votre commande.', type: 'success' });
      return true;
    } catch (e) {
      showToast({ message: errorMessage(e, 'KOUMI n’a pas pu être prévenue.'), type: 'error', duration: 5000 });
      return false;
    } finally {
      setNotifying(false);
    }
  }

  async function handleValidate() {
    setValidating(true);
    try {
      setOrder(await validateShopOrderSale(orderId));
      showToast({ message: 'Vente comptabilisée.', type: 'success' });
    } catch (e) {
      showToast({ message: errorMessage(e, 'La vente n’a pas pu être validée.'), type: 'error', duration: 5000 });
    } finally {
      setValidating(false);
    }
  }

  if (loading) {
    return (
      <>
        <PageHeader title="Commande" backTo="/boutique/commandes" />
        <Spinner />
      </>
    );
  }
  if (error || !order) {
    return (
      <>
        <PageHeader title="Commande" backTo="/boutique/commandes" />
        <CenterMessage
          title="Connexion impossible"
          message={error || 'Commande introuvable.'}
          action={
            <button type="button" onClick={load} className="text-sm font-semibold text-emerald cursor-pointer">
              Réessayer
            </button>
          }
        />
      </>
    );
  }

  const isPaid = order.payment_status === 'paid';

  return (
    <>
      <PageHeader
        title={`N° ${order.order_number || ''}`}
        subtitle={STATUS_LABELS[order.status] || order.status}
        backTo="/boutique/commandes"
        actions={<StatusPill status={order.status} />}
      />

      <div className="grid gap-4 lg:grid-cols-[1fr_340px] items-start">
        <div className="flex flex-col gap-4">
          {order.status === 'cancelled' ? (
            <div className="bg-danger-bg-soft border border-danger-border rounded-2xl p-4">
              <p className="text-sm font-semibold text-danger">
                Commande annulée
                {order.cancelled_by === 'customer'
                  ? ' par le client'
                  : order.cancelled_by === 'seller'
                    ? ' par la boutique'
                    : ''}
              </p>
              <p className="text-sm text-danger-text mt-1">{order.cancellation_reason || 'Aucun motif renseigné.'}</p>
            </div>
          ) : null}

          {order.comment ? (
            <div className="bg-warning-bg-soft border border-warning-border rounded-2xl p-4">
              <p className="text-xs font-semibold text-warning-text-soft">Commentaire du client</p>
              <p className="text-sm text-navy mt-1">{order.comment}</p>
            </div>
          ) : null}

          <Section title="Client et livraison">
            <Row label="Client" value={order.customer_name} />
            <Row label="Adresse" value={order.delivery_address} />
            <Row
              label="Coordonnées GPS"
              value={order.delivery_lat && order.delivery_lng ? `${order.delivery_lat}, ${order.delivery_lng}` : null}
            />
          </Section>

          <Section title="Articles commandés">
            <div className="divide-y divide-border">
              {(order.items || []).map((item) => (
                <div key={item.id} className="flex gap-3 py-2.5">
                  <span className="text-sm font-bold text-emerald w-8">{Number(item.quantity)}×</span>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-navy">{item.display_name || item.name}</p>
                    {item.variant_label ? <p className="text-xs text-muted">Option : {item.variant_label}</p> : null}
                    <p className="text-xs text-muted">{formatGnf(item.unit_price)} l’unité</p>
                  </div>
                  <span className="text-sm font-semibold text-navy">{formatGnf(item.total_price)}</span>
                </div>
              ))}
            </div>
          </Section>

          <Section
            title="Montants"
            hint="Le montant de vos articles, figé à la commande. Les frais KOUMI facturés au client ne vous concernent pas."
          >
            {Number(order.discount_amount) > 0 ? (
              <Row label="Réduction" value={`− ${formatGnf(order.discount_amount)}`} tone="#dc2626" />
            ) : null}
            <Row label="Montant de vos articles" value={formatGnf(order.subtotal)} strong />
            {order.delivery_paid_by === 'seller' ? (
              <Row label="Livraison offerte" value={`${formatGnf(order.seller_delivery_fee)} à votre charge`} />
            ) : null}
            <Row label="Paiement" value={PAYMENT_METHOD_LABELS[order.payment_method] || order.payment_method} />
            <Row label="Statut du paiement" value={isPaid ? 'Payé' : 'En attente'} tone={isPaid ? '#16a34a' : '#F59E0B'} />
          </Section>
        </div>

        <div className="flex flex-col gap-4">
          <NotifyPanel order={order} busy={notifying} onNotify={handleNotify} />
          <CourierCard tracking={order.delivery_tracking} status={order.status} />

          {order.can_validate_sale ? (
            <AppButton label="Valider la vente" size="lg" loading={validating} onPress={handleValidate} className="w-full" />
          ) : null}
          {order.is_validated ? (
            <div className="bg-success-bg border border-emerald/30 rounded-2xl p-4 text-sm text-success-text">
              ✓ Vente comptabilisée le {formatDateTime(order.validated_at) || '—'}
            </div>
          ) : null}

          <Section title="Suivi de la commande" hint="La livraison est assurée par un livreur KOUMI : la boutique ne livre pas.">
            <Timeline steps={order.timeline || []} />
          </Section>
        </div>
      </div>
      <AppToast {...toast} />
    </>
  );
}

export function BoutiqueOrderDetailPage() {
  const { orderId } = useParams();
  return <BoutiqueLayout>{() => <OrderDetail orderId={orderId} />}</BoutiqueLayout>;
}
