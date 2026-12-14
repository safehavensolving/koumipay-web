/**
 * Notifications — portage de NotificationsScreen (mobile) : non lues par
 * défaut, « Afficher toutes », « Tout marquer lu », un clic marque lu.
 *
 * Ajout du web : un clic ouvre aussi l'objet lié quand son type le désigne
 * sans ambiguïté (`related_id` n'est qu'un identifiant, sa nature dépend du
 * type) :
 *   sale / payment_received → /ventes/:id (le paiement porte l'id de la vente)
 *   stock_alert              → /stock/produits/:id
 *   withdrawal               → /wallet (pas de fiche de retrait)
 *   delivery_request         → /livraisons/:id
 * Les notifications « system » (annulation de commande boutique OU restaurant,
 * décision de modération…) ne disent pas de quoi relève leur `related_id` :
 * pas de lien plutôt qu'un lien faux.
 */
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CenterMessage, ModulePage, PageHeader, Spinner } from '../../../components/layout/ModulePage';
import { getNotifications, markAllNotificationsRead, markNotificationRead, unwrap } from '../api';
import { addPushReceivedListener, useWebPushPrompt } from '../../../utils/pushNotifications';

const TYPE_META = {
  sale: { icon: '🧾', color: '#16A34A' },
  payment_received: { icon: '💵', color: '#2563EB' },
  stock_alert: { icon: '⚠️', color: '#D97706' },
  withdrawal: { icon: '🏦', color: '#7C3AED' },
  commission: { icon: '%', color: '#0891B2' },
  delivery_request: { icon: '🚚', color: '#EA580C' },
  system: { icon: '🔔', color: '#64748B' },
};

const SEVERITY_DOT = {
  info: '#3B82F6',
  success: '#16A34A',
  warning: '#D97706',
  critical: '#DC2626',
};

function linkFor(item) {
  const id = item.related_id ? encodeURIComponent(String(item.related_id)) : '';
  switch (item.type) {
    case 'sale':
    case 'payment_received':
      return id ? `/ventes/${id}` : null;
    case 'stock_alert':
      return id ? `/stock/produits/${id}` : null;
    case 'withdrawal':
      return '/wallet';
    case 'delivery_request':
      return id ? `/livraisons/${id}` : null;
    default:
      return null;
  }
}

function formatDate(value) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value || '—';
  return d.toLocaleString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

function NotifItem({ item, onOpen }) {
  const meta = TYPE_META[item.type] || TYPE_META.system;
  const dot = SEVERITY_DOT[item.severity] || SEVERITY_DOT.info;
  const link = linkFor(item);
  return (
    <button
      type="button"
      onClick={() => onOpen(item, link)}
      className={`w-full flex items-start gap-3 rounded-2xl border p-3.5 text-left cursor-pointer transition hover:shadow-sm ${
        item.is_read ? 'bg-white border-border' : 'bg-success-bg/40 border-emerald/30'
      }`}
    >
      <span
        className="size-10 rounded-xl flex items-center justify-center shrink-0 text-lg"
        style={{ backgroundColor: `${meta.color}18`, color: meta.color }}
      >
        {meta.icon}
      </span>
      <span className="flex-1 min-w-0">
        <span className="block text-sm font-semibold text-navy truncate">{item.title}</span>
        {item.message ? <span className="block text-[13px] text-muted mt-0.5 line-clamp-2">{item.message}</span> : null}
        <span className="flex items-center gap-2 text-[11px] text-muted mt-1">
          {formatDate(item.created_at)}
          {link ? <span className="text-emerald font-medium">Ouvrir →</span> : null}
        </span>
      </span>
      {!item.is_read ? <span className="size-2.5 rounded-full mt-1.5 shrink-0" style={{ backgroundColor: dot }} /> : null}
    </button>
  );
}

function Notifications({ shop }) {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showRead, setShowRead] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(unwrap(await getNotifications({ limit: 20, includeRead: showRead, shopId: shop.id })));
    } catch (e) {
      setError(e?.message || 'Erreur de chargement');
    } finally {
      setLoading(false);
    }
  }, [shop.id, showRead]);

  // Push reçu pendant que la page est ouverte : la liste se met à jour.
  useEffect(() => addPushReceivedListener(() => load()), [load]);
  const pushPrompt = useWebPushPrompt();

  useEffect(() => {
    load();
  }, [load]);

  const markRead = useCallback(async (id) => {
    try {
      await markNotificationRead(id);
      setData((prev) =>
        prev
          ? {
              ...prev,
              unread_count: Math.max(0, (prev.unread_count || 1) - 1),
              results: prev.results.map((n) => (n.id === id ? { ...n, is_read: true } : n)),
            }
          : prev
      );
    } catch {
      // sans gravité
    }
  }, []);

  function openItem(item, link) {
    // Les alertes stock calculées à la volée ne sont pas persistées.
    if (!item.is_read && item.persisted !== false) markRead(item.id);
    if (link) navigate(link);
  }

  async function markAll() {
    if (markingAll) return;
    setMarkingAll(true);
    try {
      await markAllNotificationsRead();
      setData((prev) => (prev ? { ...prev, unread_count: 0, results: prev.results.map((n) => ({ ...n, is_read: true })) } : prev));
    } catch {
      // sans gravité
    } finally {
      setMarkingAll(false);
    }
  }

  const unreadCount = data?.unread_count ?? 0;
  const results = data?.results ?? [];

  return (
    <>
      <PageHeader
        title="Notifications"
        subtitle={showRead ? 'Toutes les notifications' : 'Non lues uniquement'}
        actions={
          unreadCount > 0 ? (
            <span className="min-w-6 h-6 px-2 rounded-full bg-danger text-white text-xs font-bold flex items-center justify-center">
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          ) : null
        }
      />
      {pushPrompt.visible ? (
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 rounded-2xl border border-emerald/30 bg-success-bg px-4 py-3 mb-4">
          <p className="flex-1 text-sm text-navy">
            🔔 <strong>Recevoir les notifications sur cet appareil</strong>
            <span className="block text-xs text-muted">Ventes, paiements, alertes de stock et livraisons, même onglet fermé.</span>
          </p>
          <button
            type="button"
            onClick={pushPrompt.enable}
            disabled={pushPrompt.busy}
            className="rounded-xl bg-emerald px-4 py-2 text-sm font-semibold text-white cursor-pointer disabled:opacity-60"
          >
            {pushPrompt.busy ? 'Activation…' : 'Activer'}
          </button>
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2 mb-4">
        <button
          type="button"
          onClick={() => setShowRead((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-full border border-border bg-white px-3 py-1.5 text-[13px] font-medium text-muted hover:bg-light-gray cursor-pointer"
        >
          {showRead ? '🙈 Masquer les lues' : '👁️ Afficher toutes'}
        </button>
        {unreadCount > 0 ? (
          <button
            type="button"
            onClick={markAll}
            disabled={markingAll}
            className="inline-flex items-center gap-1.5 rounded-full border border-emerald/40 bg-white px-3 py-1.5 text-[13px] font-medium text-emerald hover:bg-success-bg cursor-pointer disabled:opacity-60"
          >
            ✓✓ {markingAll ? 'En cours…' : 'Tout marquer lu'}
          </button>
        ) : null}
      </div>
      {loading ? (
        <Spinner />
      ) : error ? (
        <CenterMessage
          title="Connexion impossible"
          message={error}
          action={
            <button type="button" onClick={load} className="text-sm font-semibold text-emerald cursor-pointer">
              Réessayer
            </button>
          }
        />
      ) : !results.length ? (
        <CenterMessage title={showRead ? 'Aucune notification' : 'Aucune notification non lue'} />
      ) : (
        <div className="flex flex-col gap-2 max-w-3xl">
          {results.map((item) => (
            <NotifItem key={item.id} item={item} onOpen={openItem} />
          ))}
        </div>
      )}
    </>
  );
}

export function NotificationsPage() {
  return <ModulePage>{(shop) => <Notifications shop={shop} />}</ModulePage>;
}
