/**
 * Fiche d'une commande Nourriture — portage de RestaurantOrderDetailScreen.
 * Depuis le 26 oct. 2026 le restaurateur ne fait avancer aucune étape : il
 * constate, prévient KOUMI, joint le livreur et valide la vente une fois la
 * commande livrée.
 *
 * Bon de cuisine : imprimé en ESC/POS sur l'imprimante Bluetooth « Cuisine »
 * (Web Bluetooth), comme sur le mobile — automatiquement, une seule fois, quand
 * la commande est constatée en préparation, ou par le bouton « Imprimer le bon
 * de cuisine ».
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { AppButton, AppToast, useToast } from '../../components/ui';
import { CenterMessage, PageHeader, Spinner } from '../../components/layout/ModulePage';
import { STATUS_LABELS, StatusPill } from '../../components/boutique/orderStatus';
import { formatGnf } from '../../utils/money';
import { formatDateTime } from '../../utils/format';
import { getFoodOrder, notifyKoumiAboutFoodOrder, validateFoodOrderSale } from './api';
import { CourierCard, OrderActionPanel, PrepTimer, Timeline } from './orderParts';
import { RestaurantPage, RetryButton } from './shared';
import { errorMessage } from './utils';
import { usePrinter } from '../printer/PrinterContext';
import {
  loadPrinterPrefs,
  printKitchenTicket,
  rememberKitchenTicketPrinted,
  triggerAutoKitchenPrint,
  wasKitchenTicketPrinted,
} from '../printer/thermalPrinter';

const PAYMENT_METHOD_LABELS = {
  cash: 'Paiement à la livraison',
  mobile_money: 'Mobile Money',
  card: 'Carte bancaire',
};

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

function OrderDetail({ orderId, shop }) {
  const { toast, showToast } = useToast();
  const { printers, print, ensureConnected } = usePrinter();
  const [printingKitchen, setPrintingKitchen] = useState(false);
  // `load` imprime le bon de cuisine ; la fonction change à chaque rendu, on la lit par un ref.
  const printKitchenRef = useRef(null);
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notifying, setNotifying] = useState(false);
  const [validating, setValidating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const fresh = await getFoodOrder(orderId);
      setOrder(fresh);
      // Le bon de cuisine part quand KOUMI met la commande en préparation :
      // on l'imprime à la constatation, une seule fois par commande.
      if (fresh?.status === 'preparing' && !wasKitchenTicketPrinted(orderId)) {
        rememberKitchenTicketPrinted(orderId);
        printKitchenRef.current?.({ auto: true })?.catch?.(() => {});
      }
    } catch (e) {
      setError(errorMessage(e, 'Impossible de charger la commande.'));
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    load();
  }, [load]);

  async function printKitchen({ auto = false } = {}) {
    if (!printers.cuisine.savedDevice) {
      if (!auto) {
        showToast({ message: 'Aucune imprimante cuisine n’est configurée. Ajoutez-la dans Paramètres › Imprimantes.', type: 'error', duration: 5000 });
      }
      return;
    }
    if (printingKitchen) return;
    setPrintingKitchen(true);
    try {
      const prefs = loadPrinterPrefs(shop?.id);
      // Commande en ligne : toute la commande part en cuisine, sans catégorie à cocher.
      const common = {
        print: (bytes) => print(bytes, 'cuisine'),
        foodOrderId: orderId,
        paperWidth: prefs.cuisine.paperWidth,
        charset: prefs.charset,
      };
      if (auto) {
        const result = await triggerAutoKitchenPrint({
          ...common,
          autoPrint: prefs.cuisine.autoPrint,
          isReady: printers.cuisine.isReady,
          ensureConnected: () => ensureConnected('cuisine'),
        });
        if (result?.error) {
          showToast({ message: `Commande confirmée. Le bon de cuisine n’a pas pu être envoyé : ${result.error}`, type: 'error', duration: 5000 });
        }
        return;
      }
      if (!printers.cuisine.isReady) {
        const res = await ensureConnected('cuisine');
        if (!res?.ok) {
          showToast({ message: res?.error || 'Impossible de se connecter à l’imprimante cuisine.', type: 'error', duration: 5000 });
          return;
        }
      }
      const result = await printKitchenTicket(common);
      if (result?.skipped) showToast({ message: 'Rien à préparer sur cette commande.' });
      else if (!result?.ok) showToast({ message: result?.error ?? 'L’impression du bon de cuisine a échoué.', type: 'error', duration: 5000 });
    } finally {
      setPrintingKitchen(false);
    }
  }
  printKitchenRef.current = printKitchen;

  async function handleNotify(notice, note) {
    setNotifying(true);
    try {
      await notifyKoumiAboutFoodOrder(orderId, notice, note);
      showToast({ message: 'KOUMI est prévenue : l’équipe traite votre commande.', type: 'success' });
      load();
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
      const fresh = await validateFoodOrderSale(orderId);
      if (fresh?.id) setOrder(fresh);
      else await load();
      showToast({ message: 'Vente comptabilisée : elle a été enregistrée dans votre comptabilité.', type: 'success', duration: 4000 });
    } catch (e) {
      showToast({ message: errorMessage(e, 'La vente n’a pas pu être validée.'), type: 'error', duration: 5000 });
    } finally {
      setValidating(false);
    }
  }

  if (loading && !order) {
    return (
      <>
        <PageHeader title="Commande" backTo="/restaurant/commandes" />
        <Spinner />
      </>
    );
  }
  if (error || !order) {
    return (
      <>
        <PageHeader title="Commande" backTo="/restaurant/commandes" />
        <CenterMessage title="Connexion impossible" message={error || 'Commande introuvable.'} action={<RetryButton onClick={load} />} />
      </>
    );
  }

  const isPaid = order.payment_status === 'paid';

  return (
    <>
      <PageHeader
        title={`N° ${order.order_number || ''}`}
        subtitle={STATUS_LABELS[order.status] || order.status}
        backTo="/restaurant/commandes"
        actions={
          <>
            <StatusPill status={order.status} />
            <button
              type="button"
              onClick={load}
              disabled={loading}
              className="size-9 rounded-xl bg-white border border-border flex items-center justify-center hover:bg-light-gray cursor-pointer disabled:opacity-50"
              aria-label="Actualiser"
              title="Actualiser"
            >
              ⟳
            </button>
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-[1fr_360px] items-start">
        <div className="flex flex-col gap-4 min-w-0">
          {order.status === 'cancelled' ? (
            <div className="bg-danger-bg-soft border border-danger-border rounded-2xl p-4">
              <p className="text-sm font-semibold text-danger">
                Commande annulée
                {order.cancelled_by === 'customer' ? ' par le client' : order.cancelled_by === 'restaurant' ? ' par le restaurant' : ''}
              </p>
              <p className="text-sm text-danger-text mt-1">{order.cancellation_reason || 'Aucun motif renseigné.'}</p>
            </div>
          ) : null}

          {/* Commentaire client — mis en avant (ex. « Sans piment ») */}
          {order.comment ? (
            <div className="bg-warning-bg-soft border border-warning-border rounded-2xl p-4">
              <p className="text-xs font-semibold text-warning-text-soft">💬 Commentaire du client</p>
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
            <Row label="Distance" value={order.distance_km ? `${order.distance_km} km` : null} />
          </Section>

          <Section title="Plats commandés">
            <div className="divide-y divide-border">
              {(order.items || []).map((item) => (
                <div key={item.id} className="flex gap-3 py-2.5">
                  <span className="text-sm font-bold text-emerald w-8">{Number(item.quantity)}×</span>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-navy">{item.display_name || item.name}</p>
                    {Array.isArray(item.supplements) && item.supplements.length ? (
                      <p className="text-xs text-muted">+ {item.supplements.map((sup) => sup.name).join(', ')}</p>
                    ) : null}
                    {Array.isArray(item.accompaniments) && item.accompaniments.length ? (
                      <p className="text-xs text-muted">Accompagnement : {item.accompaniments.map((acc) => acc.name).join(', ')}</p>
                    ) : null}
                    <p className="text-xs text-muted">{formatGnf(item.unit_price)} l’unité</p>
                  </div>
                  <span className="text-sm font-semibold text-navy whitespace-nowrap">{formatGnf(item.total_price)}</span>
                </div>
              ))}
            </div>
          </Section>

          <Section
            title="Montants"
            hint="Le montant de vos plats, figé à la commande. Les frais KOUMI facturés au client ne vous concernent pas."
          >
            {Number(order.discount_amount) > 0 ? (
              <Row label="Réduction" value={`− ${formatGnf(order.discount_amount)}`} tone="#dc2626" />
            ) : null}
            <Row label="Montant de vos plats" value={formatGnf(order.subtotal)} strong />
            <Row label="Paiement" value={PAYMENT_METHOD_LABELS[order.payment_method] || order.payment_method} />
            <Row label="Statut du paiement" value={isPaid ? 'Payé' : 'En attente'} tone={isPaid ? '#16a34a' : '#F59E0B'} />
          </Section>
        </div>

        <div className="flex flex-col gap-4">
          <PrepTimer order={order} />
          <OrderActionPanel order={order} busy={notifying} onNotify={handleNotify} />
          {/* Bon de cuisine — manuel (auto-print cuisine désactivé) ou réimpression */}
          {printers.cuisine.savedDevice && order.status !== 'cancelled' ? (
            <button
              type="button"
              onClick={() => printKitchen()}
              disabled={printingKitchen || notifying}
              className="w-full py-3 rounded-xl text-white font-semibold cursor-pointer disabled:opacity-50"
              style={{ backgroundColor: '#C2410C' }}
            >
              {printingKitchen ? 'Impression en cours…' : '🧑‍🍳 Imprimer le bon de cuisine'}
            </button>
          ) : null}
          <CourierCard tracking={order.delivery_tracking} status={order.status} />

          {/* Validation de la vente — uniquement après livraison réelle */}
          {order.can_validate_sale ? (
            <AppButton label="Valider la vente" size="lg" loading={validating} onPress={handleValidate} className="w-full" icon={<span>💵</span>} />
          ) : null}
          {order.is_validated ? (
            <div className="bg-success-bg border border-emerald/30 rounded-2xl p-4 text-sm text-success-text">
              ✓ Vente comptabilisée le {formatDateTime(order.validated_at) || '—'}
            </div>
          ) : null}

          <Section title="Suivi de la commande" hint="La livraison est assurée par un livreur KOUMI : le restaurant ne livre pas.">
            <Timeline steps={order.timeline || []} />
          </Section>
        </div>
      </div>
      <AppToast {...toast} />
    </>
  );
}

export function RestaurantOrderDetailPage() {
  const { orderId } = useParams();
  return <RestaurantPage wide>{(shop) => <OrderDetail key={orderId} orderId={orderId} shop={shop} />}</RestaurantPage>;
}
