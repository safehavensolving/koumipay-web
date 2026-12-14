/**
 * Suivi de la livraison — portage de DeliveryRequestDetailScreen (mobile).
 *
 * - Carte : départ, arrivée, position du livreur (WebSocket
 *   `/ws/deliveries/<token>/`, avec repli REST toutes les 10 s dès que les
 *   positions se taisent) et itinéraire routier `GET …/route/` (recalcul au
 *   kilomètre parcouru, au changement de phase, ou toutes les 10 min).
 * - « Avancement de la course » : le seul geste laissé au vendeur est « Le
 *   livreur a récupéré le colis », et c'est le serveur qui dit s'il est permis
 *   (`can_seller_confirm_pickup` / `seller_pickup_reason`) — 8 nov. 2026.
 * - Paiement de la course : Espèces, Wallet KOUMI, Monnaie électronique
 *   (page ChapChap dans un nouvel onglet, statut lu au serveur).
 * - Appeler, WhatsApp, Partager (lien sans clé), Ouvrir ma page de suivi
 *   (lien avec la clé du demandeur).
 * - Course en attente sans livreur : « Scanner la carte du livreur » (caméra,
 *   QR ou code-barres, comme le mobile) ou code de la carte saisi / tapé
 *   par une douchette — même attribution serveur.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { getApiBaseUrl, getWsBaseUrl } from '../../../api/client';
import { CenterMessage, ModulePage, PageHeader, Spinner } from '../../../components/layout/ModulePage';
import { CodeScannerModal } from '../../../components/scanner/CodeScannerModal';
import { AppButton, AppCard, AppModal, AppToast, ConfirmModal, useToast } from '../../../components/ui';
import { copyToClipboard } from '../../../utils/shareLinks';
import { formatGnf } from '../../../utils/money';
import { normalizeGuineaPhone } from '../../../utils/phone';
import {
  assignDeliveryRequestByCard,
  confirmDeliveryRequestPickup,
  getDeliveryRequest,
  getDeliveryRequestRoute,
  payDeliveryRequest,
  unwrap,
} from '../api';
import { decodePolyline, formatRouteStats, haversineKm } from '../geo';
import {
  PAYMENT_OUTCOME,
  checkOnlinePayment,
  closeWindow,
  hostedPaymentProblem,
  openBlankPaymentWindow,
  sendWindowToPayment,
} from '../hostedPayment';
import { DeliveryTrackingMap } from '../components/maps';
import { DeliveryStatusPill, InfoRow, PaymentChannels } from '../components/shared';

/**
 * Lien de la page de suivi en direct (14 déc. 2026).
 *
 * Retour terrain, capture WhatsApp à l'appui : le lien partagé depuis le site
 * ouvrait une page **blanche**. Il valait `https://koumipay.com/suivi/<token>`
 * — une adresse **qui n'existe pas** : koumipay.com répond son gabarit avec un
 * corps vide, et WhatsApp en fait même un aperçu, si bien que le lien a l'air
 * valide. La page de suivi est servie par le backend, sur `/d/<token>/`.
 *
 * Le même défaut avait été corrigé dans KOUMI PAI mobile le 23 nov. 2026 et
 * n'avait pas suivi ici — alors que la règle est « demande de livraison = la
 * même chose des deux côtés ». Construction désormais identique à
 * `koumi-pay/src/screens/DeliveryRequestDetailScreen.js` et à `koumi-buyer` :
 * le lien suit l'API du site, donc la production pointe app.koumipay.com et le
 * développement le serveur local.
 */
const trackingUrl = (token) => `${getApiBaseUrl()}/d/${token}/`;

const LIVE_TRACKING_STATUSES = ['assigned', 'picked_up', 'in_transit'];
const TRACKING_SOCKET_STATUSES = ['pending', ...LIVE_TRACKING_STATUSES];
const DROP_OFF_PHASE_STATUSES = ['picked_up', 'in_transit', 'delivered'];

const PAYMENT_METHODS = [
  { id: 'cash', label: 'Espèces', icon: '💵' },
  { id: 'chapchap', label: 'Monnaie électronique', icon: '📲', hosted: true },
  { id: 'koumi_wallet', label: 'Wallet KOUMI', icon: '👛' },
];

const TRACKING_FALLBACK_REFRESH_MS = 10_000;
const TRACKING_CONNECTED_REFRESH_MS = 60_000;
const POSITION_STALE_MS = 25_000;
const ROUTE_AUTO_REFRESH_MS = 600_000;
const ROUTE_MIN_MOVE_KM = 1;
const ROUTE_MIN_REQUEST_INTERVAL_MS = 120_000;
const HOSTED_POLL_MS = 3000;
const HOSTED_POLL_TIMEOUT_MS = 5 * 60_000;

function phoneToDigits(phone) {
  return normalizeGuineaPhone(phone).replace(/\D/g, '');
}

function toPoint(lat, lng) {
  if (lat == null || lng == null || lat === '' || lng === '') return null;
  const a = Number(lat);
  const b = Number(lng);
  return Number.isFinite(a) && Number.isFinite(b) ? [a, b] : null;
}

function usePageVisible() {
  const [visible, setVisible] = useState(() => typeof document === 'undefined' || document.visibilityState !== 'hidden');
  useEffect(() => {
    const onChange = () => setVisible(document.visibilityState !== 'hidden');
    document.addEventListener('visibilitychange', onChange);
    return () => document.removeEventListener('visibilitychange', onChange);
  }, []);
  return visible;
}

function DeliveryStep({ active, done, icon, title, caption }) {
  const cls = done
    ? 'bg-green-50 border-green-300'
    : active
      ? 'bg-orange-50 border-orange-300'
      : 'bg-slate-50 border-border';
  const dot = done ? 'bg-emerald' : active ? 'bg-orange-500' : 'bg-slate-300';
  const tone = done ? 'text-emerald' : active ? 'text-orange-600' : 'text-muted';
  return (
    <div className={`flex items-start gap-3 rounded-2xl border p-3 ${cls}`}>
      <span className={`size-8 rounded-full ${dot} text-white flex items-center justify-center shrink-0`}>{icon}</span>
      <div className="min-w-0">
        <p className={`text-sm font-semibold ${tone}`}>{title}</p>
        <p className="text-xs text-muted mt-0.5">{caption}</p>
      </div>
    </div>
  );
}

function Detail({ requestId }) {
  const { toast, showToast } = useToast();
  const [request, setRequest] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [liveDeliverer, setLiveDeliverer] = useState(null);
  const [liveConnected, setLiveConnected] = useState(false);
  const [routeInfo, setRouteInfo] = useState(null);
  const [routePoints, setRoutePoints] = useState(null);
  const [routeFailed, setRouteFailed] = useState(false);
  const routeTotalsRef = useRef({ distanceM: null, durationS: null });
  const [payModalVisible, setPayModalVisible] = useState(false);
  const [payMethod, setPayMethod] = useState(null);
  const [paying, setPaying] = useState(false);
  const [hostedWait, setHostedWait] = useState(null); // { reference, checking }
  const [cardCode, setCardCode] = useState('');
  const [assigningByCard, setAssigningByCard] = useState(false);
  const [cardScannerVisible, setCardScannerVisible] = useState(false);
  const [pickupConfirmOpen, setPickupConfirmOpen] = useState(false);
  const [confirmingPickup, setConfirmingPickup] = useState(false);
  const [notice, setNotice] = useState(null);
  const pageVisible = usePageVisible();

  const wsRef = useRef(null);
  const reconnectTimerRef = useRef(null);
  const lastPositionAtRef = useRef(0);
  const lastRefreshAtRef = useRef(0);
  const lastRouteFetchRef = useRef(null);
  const routeDestinationRef = useRef(null);
  const routeInFlightRef = useRef(false);

  const load = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) {
        setLoading(true);
        setError(null);
      }
      try {
        const next = unwrap(await getDeliveryRequest(requestId));
        setRequest(next);
        if (next?.deliverer_lat != null && next?.deliverer_lng != null) {
          const snap = {
            lat: Number(next.deliverer_lat),
            lng: Number(next.deliverer_lng),
            isOnline: Boolean(next.deliverer_is_online),
            speedKmh: Number(next.deliverer_speed_kmh || 0),
            recordedAt: next.deliverer_last_heartbeat_at || null,
          };
          setLiveDeliverer((prev) =>
            !prev ||
            prev.lat !== snap.lat ||
            prev.lng !== snap.lng ||
            prev.isOnline !== snap.isOnline ||
            prev.speedKmh !== snap.speedKmh ||
            prev.recordedAt !== snap.recordedAt
              ? snap
              : prev
          );
        }
      } catch (e) {
        if (!silent) setError(e?.message || 'Impossible de charger cette demande.');
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [requestId]
  );

  useEffect(() => {
    load();
  }, [load]);

  const trackingToken = request?.tracking_token;
  const requestStatus = request?.status;
  const trackingPhase = request?.tracking_phase;
  // Trajet départ → arrivée FIGÉ à la commande (brief du 14 déc. 2026).
  // Il ne bouge plus : c'est la distance sur laquelle le prix a été calculé,
  // et elle doit être la même ici, sur la demande et au paiement.
  const courseSummary = (() => {
    const metres = request?.route_distance_m;
    if (!metres) return null;
    const km = `${(Number(metres) / 1000).toFixed(1)} km`;
    const seconds = Number(request?.route_duration_s) || 0;
    if (!seconds) return km;
    return `${km} · ~${Math.max(1, Math.round(seconds / 60))} min`;
  })();

  const mapRouteMode =
    trackingPhase === 'to_return'
      ? 'to_return'
      : trackingPhase === 'to_dropoff' || DROP_OFF_PHASE_STATUSES.includes(requestStatus)
        ? 'to_dropoff'
        : 'to_pickup';
  const isReturnPhase = mapRouteMode === 'to_return';
  const isTerminalStatus = (requestStatus === 'delivered' && !isReturnPhase) || requestStatus === 'cancelled';
  const hasDropoffPhase = DROP_OFF_PHASE_STATUSES.includes(requestStatus);
  const delivererPhoneDigits = request?.deliverer_phone ? phoneToDigits(request.deliverer_phone) : '';
  const delivererIsOnline = liveDeliverer?.isOnline ?? Boolean(request?.deliverer_is_online);
  const livePositionActive = liveConnected && delivererIsOnline;
  const liveTrackingEnabled = Boolean(
    trackingToken && (TRACKING_SOCKET_STATUSES.includes(requestStatus) || isReturnPhase) && pageVisible
  );

  // ── WebSocket de suivi ────────────────────────────────────────────────
  useEffect(() => {
    if (!liveTrackingEnabled) {
      setLiveConnected(false);
      return undefined;
    }
    let cancelled = false;
    let attempt = 0;

    function cleanupSocket() {
      const ws = wsRef.current;
      if (ws) {
        ws.onopen = null;
        ws.onclose = null;
        ws.onerror = null;
        ws.onmessage = null;
        try {
          ws.close();
        } catch {
          // déjà fermé
        }
        wsRef.current = null;
      }
    }

    function connect() {
      cleanupSocket();
      let ws;
      try {
        ws = new WebSocket(`${getWsBaseUrl()}/ws/deliveries/${trackingToken}/`);
      } catch {
        return;
      }
      wsRef.current = ws;
      ws.onopen = () => {
        attempt = 0;
        setLiveConnected(true);
      };
      ws.onclose = () => {
        setLiveConnected(false);
        attempt += 1;
        if (cancelled) return;
        reconnectTimerRef.current = setTimeout(connect, Math.min(1000 * (attempt + 1), 5000));
      };
      ws.onerror = () => setLiveConnected(false);
      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (typeof data.lat === 'number' && typeof data.lng === 'number') {
            lastPositionAtRef.current = Date.now();
            setLiveDeliverer({
              lat: data.lat,
              lng: data.lng,
              isOnline: data.is_online,
              speedKmh: Number(data.speed_kmh || 0),
              recordedAt: data.recorded_at || null,
            });
          } else if (typeof data.is_online === 'boolean') {
            setLiveDeliverer((prev) => (prev ? { ...prev, isOnline: data.is_online } : prev));
          }
          if (data.type === 'payment' && data.payment_status) {
            setRequest((prev) =>
              prev ? { ...prev, payment_status: data.payment_status, payment_method: data.payment_method || prev.payment_method } : prev
            );
          }
          if ((data.status && data.status !== requestStatus) || (data.tracking_phase && data.tracking_phase !== trackingPhase)) {
            load({ silent: true });
          }
        } catch {
          // message non JSON
        }
      };
    }

    connect();
    return () => {
      cancelled = true;
      setLiveConnected(false);
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
      cleanupSocket();
    };
  }, [liveTrackingEnabled, load, requestStatus, trackingPhase, trackingToken]);

  // Filet de sécurité : rechargement REST toutes les 10 s dès que les
  // positions WebSocket se taisent, une fois par minute sinon.
  useEffect(() => {
    if (!liveTrackingEnabled) return undefined;
    lastRefreshAtRef.current = Date.now();
    const timer = setInterval(() => {
      const now = Date.now();
      const flowing = now - lastPositionAtRef.current < POSITION_STALE_MS;
      const minGap = flowing ? TRACKING_CONNECTED_REFRESH_MS : TRACKING_FALLBACK_REFRESH_MS;
      if (now - lastRefreshAtRef.current < minGap) return;
      lastRefreshAtRef.current = now;
      load({ silent: true });
    }, TRACKING_FALLBACK_REFRESH_MS);
    return () => clearInterval(timer);
  }, [liveTrackingEnabled, load]);

  // ── Itinéraire routier ────────────────────────────────────────────────
  const delivererLat = liveDeliverer?.lat ?? (request?.deliverer_lat != null ? Number(request.deliverer_lat) : null);
  const delivererLng = liveDeliverer?.lng ?? (request?.deliverer_lng != null ? Number(request.deliverer_lng) : null);
  const showMap = LIVE_TRACKING_STATUSES.includes(requestStatus) || requestStatus === 'delivered';
  const destinationKey = mapRouteMode === 'to_dropoff' ? `${request?.dropoff_lat},${request?.dropoff_lng}` : `${request?.pickup_lat},${request?.pickup_lng}`;

  const fetchRoute = useCallback(
    async (reason) => {
      if (routeInFlightRef.current || delivererLat == null) return;
      routeInFlightRef.current = true;
      lastRouteFetchRef.current = { lat: delivererLat, lng: delivererLng, at: Date.now() };
      try {
        const payload = unwrap(await getDeliveryRequestRoute(requestId, reason));
        const pts = payload?.available && payload?.polyline ? decodePolyline(payload.polyline) : [];
        if (pts.length < 2) {
          setRouteFailed(true);
          return;
        }
        setRouteFailed(false);
        routeTotalsRef.current = { distanceM: payload.distance_m ?? null, durationS: payload.duration_s ?? null };
        setRoutePoints(pts);
        setRouteInfo({
          ...formatRouteStats(payload.distance_m ?? null, payload.duration_s ?? null),
          phaseLabel: mapRouteMode === 'to_dropoff' ? 'Livraison en cours' : mapRouteMode === 'to_return' ? 'Retour du livreur' : 'Livreur en approche',
          originAddress: payload.origin_address || null,
        });
      } catch {
        // fournisseur indisponible : trajet approximatif (trait pointillé)
        setRouteFailed(true);
      } finally {
        routeInFlightRef.current = false;
      }
    },
    [delivererLat, delivererLng, mapRouteMode, requestId]
  );

  useEffect(() => {
    if (!showMap || isTerminalStatus || delivererLat == null) return;
    const prev = lastRouteFetchRef.current;
    const destinationChanged = routeDestinationRef.current !== destinationKey;
    const now = Date.now();
    let reason = null;
    if (!prev) reason = 'initial_route';
    else if (destinationChanged) reason = 'phase_change';
    else if (now - prev.at >= ROUTE_MIN_REQUEST_INTERVAL_MS) {
      if (haversineKm(prev.lat, prev.lng, delivererLat, delivererLng) >= ROUTE_MIN_MOVE_KM) reason = 'movement_threshold';
      else if (now - prev.at >= ROUTE_AUTO_REFRESH_MS) reason = 'ttl_refresh';
    }
    if (!reason) return;
    if (destinationChanged) {
      setRoutePoints(null);
      setRouteInfo(null);
    }
    routeDestinationRef.current = destinationKey;
    fetchRoute(reason);
  }, [delivererLat, delivererLng, destinationKey, fetchRoute, isTerminalStatus, showMap]);

  useEffect(() => {
    if (!showMap || isTerminalStatus) return undefined;
    const timer = setInterval(() => {
      const prev = lastRouteFetchRef.current;
      if (!prev || Date.now() - prev.at >= ROUTE_AUTO_REFRESH_MS) fetchRoute('interval_refresh');
    }, ROUTE_AUTO_REFRESH_MS);
    return () => clearInterval(timer);
  }, [fetchRoute, isTerminalStatus, showMap]);

  // La moto avance sur le tracé : durée et distance restantes au prorata,
  // comme le mobile (sans nouvel appel d'itinéraire).
  const handleRouteProgress = useCallback((remainingFraction) => {
    const { distanceM, durationS } = routeTotalsRef.current;
    if (distanceM == null && durationS == null) return;
    const stats = formatRouteStats(
      distanceM != null ? distanceM * remainingFraction : null,
      durationS != null ? durationS * remainingFraction : null,
    );
    setRouteInfo((prev) => (prev ? { ...prev, ...stats } : prev));
  }, []);
  const handleOffRoute = useCallback(() => fetchRoute('off_route_reroute'), [fetchRoute]);

  // ── Livreur par code de carte ─────────────────────────────────────────
  // Carte scannée à la caméra ou code saisi : même attribution ; le scanner
  // se referme sur la réponse du serveur, comme le mobile.
  async function handleCardScanned(rawCode) {
    const code = String(rawCode || '').trim();
    if (!request || !code || assigningByCard) return;
    setAssigningByCard(true);
    try {
      const data = unwrap(await assignDeliveryRequestByCard(request.id, code));
      setCardScannerVisible(false);
      setRequest(data);
      setCardCode('');
      setNotice({
        title: 'Livreur attribué',
        message: `${data.deliverer_name} (#${data.deliverer_card_code || ''}) prend en charge cette course et vient de recevoir la mission par SMS.`,
      });
    } catch (e) {
      setCardScannerVisible(false);
      setNotice({ title: 'Attribution impossible', message: e?.message || 'Erreur réseau.' });
    } finally {
      setAssigningByCard(false);
    }
  }

  function assignByCard() {
    handleCardScanned(cardCode.trim().toUpperCase());
  }

  // ── Paiement de la course ─────────────────────────────────────────────
  const priceAmount = Number(request?.price_amount || 0);
  const breakdown = request?.price_breakdown || null;
  const isRoundTrip = request?.trip_type === 'round_trip';
  const isPaid = request?.payment_status === 'paid';
  const canPayDelivery = Boolean(request && !isPaid && priceAmount > 0 && !['draft', 'cancelled'].includes(requestStatus));
  const selectedPayMethod = PAYMENT_METHODS.find((m) => m.id === payMethod) || null;

  async function submitPayment() {
    if (!selectedPayMethod || paying) return;
    // L'onglet ChapChap s'ouvre dans le clic, sinon le navigateur le bloque.
    const win = selectedPayMethod.hosted ? openBlankPaymentWindow() : null;
    setPaying(true);
    try {
      const next = unwrap(await payDeliveryRequest(requestId, { method: selectedPayMethod.id, returnUrl: '' }));
      if (selectedPayMethod.hosted) {
        const online = next?.online_payment;
        if (!online?.reference) {
          closeWindow(win);
          throw new Error('La page de paiement est indisponible. Réessayez.');
        }
        setPayModalVisible(false);
        if (online.is_paid) {
          closeWindow(win);
          setHostedWait({ reference: online.reference, checking: true });
          return;
        }
        if (!sendWindowToPayment(win, online.payment_url)) {
          closeWindow(win);
          setHostedWait({ reference: online.reference, checking: false, url: online.payment_url, blocked: true });
          return;
        }
        setHostedWait({ reference: online.reference, checking: false, url: online.payment_url });
        return;
      }
      if (next?.id) setRequest(next);
      setPayModalVisible(false);
      showToast({ message: 'La livraison est marquée comme payée.', type: 'success' });
    } catch (e) {
      closeWindow(win);
      setNotice({ title: 'Paiement impossible', message: e?.message || 'Le paiement a échoué. Réessayez.' });
    } finally {
      setPaying(false);
    }
  }

  const finishHosted = useCallback(
    async (outcome) => {
      setHostedWait(null);
      await load({ silent: true });
      if (outcome === PAYMENT_OUTCOME.PAID) {
        showToast({ message: 'Paiement confirmé : la livraison est marquée comme payée.', type: 'success' });
      } else {
        const problem = hostedPaymentProblem(outcome, formatGnf(priceAmount));
        setNotice({ title: problem.title, message: problem.message });
      }
    },
    [load, priceAmount, showToast]
  );

  const checkHosted = useCallback(
    async (manual = false) => {
      if (!hostedWait?.reference) return;
      if (manual) setHostedWait((w) => (w ? { ...w, checking: true } : w));
      const { outcome } = await checkOnlinePayment(hostedWait.reference);
      if (outcome !== PAYMENT_OUTCOME.PENDING) {
        finishHosted(outcome);
        return;
      }
      if (manual) finishHosted(PAYMENT_OUTCOME.PENDING);
    },
    [finishHosted, hostedWait?.reference]
  );

  // Interrogation du serveur pendant que la page ChapChap est ouverte.
  useEffect(() => {
    if (!hostedWait?.reference) return undefined;
    const startedAt = Date.now();
    const timer = setInterval(() => {
      if (Date.now() - startedAt > HOSTED_POLL_TIMEOUT_MS) {
        clearInterval(timer);
        return;
      }
      checkHosted(false);
    }, HOSTED_POLL_MS);
    const onFocus = () => checkHosted(false);
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [checkHosted, hostedWait?.reference]);

  // ── Récupération du colis ─────────────────────────────────────────────
  async function confirmPickup() {
    if (confirmingPickup) return;
    setConfirmingPickup(true);
    try {
      const next = unwrap(await confirmDeliveryRequestPickup(requestId));
      if (next?.id) setRequest(next);
      else await load({ silent: true });
      setPickupConfirmOpen(false);
      setNotice({ title: 'Colis récupéré', message: 'La course est en route. Le suivi montre maintenant le trajet vers l’adresse d’arrivée.' });
    } catch (e) {
      // La règle est au serveur : on affiche son message.
      setPickupConfirmOpen(false);
      setNotice({ title: 'Confirmation impossible', message: e?.message || 'Erreur réseau. Réessayez.' });
      await load({ silent: true });
    } finally {
      setConfirmingPickup(false);
    }
  }

  // ── Liens de suivi ────────────────────────────────────────────────────
  const myTrackingUrl = request?.tracking_token
    ? `${trackingUrl(request.tracking_token)}${request.seller_token ? `?k=${request.seller_token}` : ''}`
    : '';

  async function shareTracking() {
    if (!request?.tracking_token) return;
    const url = trackingUrl(request.tracking_token);
    const text = `Suivez ma livraison Koumi en direct :\n${url}\n\nDemande #${String(request.id).slice(0, 8)}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Suivi de livraison Koumi', text, url });
        return;
      } catch (e) {
        if (e?.name === 'AbortError') return;
      }
    }
    const ok = await copyToClipboard(text);
    showToast({ message: ok ? 'Lien de suivi copié.' : 'Copie impossible.', type: ok ? 'success' : 'warning' });
  }

  if (loading) return <Spinner />;
  if (error || !request) {
    return (
      <>
        <PageHeader title="Suivi de la livraison" backTo="/livraisons" />
        <CenterMessage
          title="Demande indisponible"
          message={error || 'Demande introuvable.'}
          action={
            <button type="button" onClick={() => load()} className="text-sm font-semibold text-emerald cursor-pointer">
              Réessayer
            </button>
          }
        />
      </>
    );
  }

  const speed = Number(liveDeliverer?.speedKmh || request.deliverer_speed_kmh || 0);
  const gpsLabel =
    liveDeliverer || request.deliverer_lat != null
      ? delivererIsOnline
        ? `En ligne${speed > 0 ? ` • ${Math.round(speed)} km/h` : ''}`
        : 'Hors ligne (dernière position connue)'
      : 'Pas encore disponible';

  return (
    <>
      <PageHeader
        title="Suivi de la livraison"
        subtitle={`Demande #${String(request.id).slice(0, 8)}`}
        backTo="/livraisons"
        actions={
          <button
            type="button"
            onClick={() => load()}
            className="size-9 rounded-xl bg-white border border-border flex items-center justify-center hover:bg-light-gray cursor-pointer"
            aria-label="Actualiser le statut"
            title="Actualiser le statut"
          >
            ↻
          </button>
        }
      />

      <div className="flex flex-wrap items-center gap-2 mb-4">
        <DeliveryStatusPill status={request.status} detail />
        {LIVE_TRACKING_STATUSES.includes(request.status) ? (
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
              livePositionActive ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-muted'
            }`}
          >
            <span className={`size-2 rounded-full ${livePositionActive ? 'bg-green-500' : 'bg-slate-400'}`} />
            {livePositionActive ? 'Suivi en direct' : liveConnected ? 'Connecté • GPS hors ligne' : 'Connexion…'}
          </span>
        ) : null}
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] items-start">
        <div className="flex flex-col gap-4 min-w-0">
          {request.deliverer ? (
            <div className="grid gap-2 sm:grid-cols-2">
              <DeliveryStep
                done={hasDropoffPhase}
                active={request.status === 'assigned'}
                icon="📦"
                title="1. Le livreur vient récupérer le colis"
                caption={
                  request.status === 'assigned'
                    ? 'Le suivi montre le trajet du livreur vers votre point de départ.'
                    : 'Le vendeur a confirmé que le colis a bien été remis au livreur.'
                }
              />
              <DeliveryStep
                done={request.status === 'delivered'}
                active={hasDropoffPhase && request.status !== 'delivered'}
                icon="🗺️"
                title={request.status === 'delivered' ? '2. Livraison terminée' : '2. Livraison en cours'}
                caption={
                  request.status === 'delivered'
                    ? "Le colis a bien été livré à l'adresse d'arrivée."
                    : hasDropoffPhase
                      ? "La carte affiche maintenant la progression du livreur vers l'adresse d'arrivée."
                      : "Cette étape s'ouvrira dès que vous confirmerez la récupération du colis."
                }
              />
            </div>
          ) : null}

          {showMap ? (
            <DeliveryTrackingMap
              pickup={toPoint(request.pickup_lat, request.pickup_lng)}
              dropoff={toPoint(request.dropoff_lat, request.dropoff_lng)}
              deliverer={toPoint(delivererLat, delivererLng)}
              delivererOnline={delivererIsOnline}
              route={isTerminalStatus ? null : routePoints}
              routeFailed={!isTerminalStatus && routeFailed}
              onOffRoute={isTerminalStatus ? undefined : handleOffRoute}
              onRouteProgress={handleRouteProgress}
            />
          ) : null}

          {routeInfo && !isTerminalStatus ? (
            <AppCard className={mapRouteMode === 'to_dropoff' ? 'border-red-200' : 'border-blue-200'}>
              <p className={`text-sm font-semibold ${mapRouteMode === 'to_dropoff' ? 'text-red-600' : 'text-blue-700'}`}>
                {mapRouteMode === 'to_dropoff' ? '🛵' : '🏍️'} {routeInfo.phaseLabel}
              </p>
              <div className="flex flex-wrap gap-4 mt-2 text-sm text-navy font-semibold">
                {routeInfo.durationText ? <span>🕒 {routeInfo.durationText}</span> : null}
                {routeInfo.distanceText ? <span>📏 {routeInfo.distanceText}</span> : null}
              </div>
              {/* La course facturée, à côté du trajet en cours — brief du
                  14 déc. 2026, §4. Les deux chiffres ne mesurent pas la même
                  chose : au-dessus, ce qu'il reste au livreur à parcourir
                  (son approche comprise) ; ici, le trajet départ → arrivée
                  figé à la commande, le seul qui soit facturé. */}
              {courseSummary ? (
                <p className="text-xs text-muted mt-2">🧾 Course facturée : {courseSummary}</p>
              ) : null}
              {routeInfo.originAddress ? (
                <>
                  <p className="text-sm text-navy mt-2 truncate">📍 Livreur : {routeInfo.originAddress}</p>
                  {/* Quartier tiré d'OpenStreetMap : la licence exige la mention. */}
                  <p className="text-[10px] text-muted">© OpenStreetMap contributors</p>
                </>
              ) : (
                <p className="text-sm text-muted mt-2 truncate">
                  → {mapRouteMode === 'to_dropoff' ? request.dropoff_address : request.pickup_address}
                </p>
              )}
              <p className="text-xs text-muted mt-2">
                🛡️ {delivererIsOnline ? 'Position en direct' : 'Dernière position connue'} • itinéraire optimisé et mis en cache
              </p>
            </AppCard>
          ) : null}

          <AppCard>
            <p className="text-[15px] font-semibold text-navy mb-2">Trajet</p>
            <InfoRow label="Départ" value={request.pickup_address} />
            <InfoRow label="Arrivée" value={request.dropoff_address} />
            <InfoRow label="Distance" value={request.distance_km != null ? `${request.distance_km} km` : ''} />
          </AppCard>

          <AppCard>
            <p className="text-[15px] font-semibold text-navy mb-2">Détails</p>
            <InfoRow label="Type de course" value={request.trip_type_label || (isRoundTrip ? 'Aller-retour' : 'Aller simple')} />
            {isRoundTrip && breakdown ? (
              <>
                <InfoRow label="Prix aller simple" value={formatGnf(Number(breakdown.one_way_price || 0))} />
                <InfoRow label="Aller-retour (×2)" value={formatGnf(Number(breakdown.round_trip_gross || 0))} />
                <InfoRow
                  label={`Réduction${breakdown.discount_percent ? ` (${Number(breakdown.discount_percent)} %)` : ''}`}
                  value={`− ${formatGnf(Number(breakdown.discount_amount || 0))}`}
                />
              </>
            ) : null}
            <InfoRow label={isRoundTrip ? 'Total aller-retour' : 'Prix'} value={formatGnf(priceAmount)} />
            <InfoRow label="Colis" value={request.package_description} />
            <InfoRow label="Client" value={request.customer_phone} />
          </AppCard>
        </div>

        <div className="flex flex-col gap-4 min-w-0">
          {/* Paiement de la course */}
          {canPayDelivery || isPaid ? (
            isPaid ? (
              <div className="flex items-center justify-center gap-2 rounded-2xl bg-success-bg px-4 py-3 text-sm font-semibold text-success-text">
                ✔️ Livraison payée
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setPayMethod(null);
                  setPayModalVisible(true);
                }}
                className="flex items-center justify-between gap-3 rounded-2xl bg-emerald px-5 py-4 text-white font-semibold cursor-pointer hover:bg-emerald/90"
              >
                <span>Payer la livraison</span>
                <span className="text-lg font-bold">{formatGnf(priceAmount)}</span>
              </button>
            )
          ) : null}

          {!request.deliverer && request.status === 'pending' ? (
            <AppCard>
              <p className="text-[15px] font-semibold text-navy">Livreur en attente d&apos;attribution</p>
              <p className="text-sm text-muted mt-1">
                Un livreur KOUMI est devant vous ? Scannez sa carte pour lui attribuer la course immédiatement, sans passer par
                l&apos;administration.
              </p>
              <button
                type="button"
                onClick={() => setCardScannerVisible(true)}
                disabled={assigningByCard}
                className="mt-3 w-full flex items-center justify-center gap-2.5 rounded-xl border-[1.5px] border-dashed border-emerald bg-success-bg/40 py-3 text-sm font-semibold text-emerald cursor-pointer hover:bg-success-bg disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <span aria-hidden>{assigningByCard ? '⏳' : '▣'}</span>
                Scanner la carte du livreur
              </button>
              <div className="flex gap-2 mt-2">
                <input
                  value={cardCode}
                  onChange={(e) => setCardCode(e.target.value.toUpperCase())}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      assignByCard();
                    }
                  }}
                  disabled={assigningByCard}
                  placeholder="ou saisir le code (ex. LIV0042)"
                  className="flex-1 min-w-0 rounded-xl border border-border bg-white px-3 py-2.5 text-sm outline-none focus:border-emerald"
                />
                <AppButton label="Attribuer" size="sm" variant="secondary" loading={assigningByCard} disabled={!cardCode.trim()} onPress={assignByCard} />
              </div>
            </AppCard>
          ) : null}

          {request.deliverer ? (
            <AppCard>
              <p className="text-[15px] font-semibold text-navy mb-2">Livreur assigné</p>
              <InfoRow label="Nom" value={request.deliverer_name} />
              {request.deliverer_card_code ? <InfoRow label="Carte" value={`#${request.deliverer_card_code}`} /> : null}
              <InfoRow label="Téléphone" value={request.deliverer_phone} />
              {delivererPhoneDigits ? (
                <div className="grid grid-cols-3 gap-2 mt-3">
                  <a
                    href={`tel:+${delivererPhoneDigits}`}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-border bg-white py-2.5 text-sm font-medium text-navy hover:bg-light-gray"
                  >
                    📞 Appeler
                  </a>
                  <a
                    href={`https://wa.me/${delivererPhoneDigits}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-border bg-white py-2.5 text-sm font-medium text-emerald hover:bg-light-gray"
                  >
                    💬 WhatsApp
                  </a>
                  <button
                    type="button"
                    onClick={shareTracking}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-violet-200 bg-violet-50 py-2.5 text-sm font-medium text-violet-700 hover:bg-violet-100 cursor-pointer"
                  >
                    🔗 Partager
                  </button>
                </div>
              ) : null}
              <InfoRow label="Position GPS" value={gpsLabel} />
            </AppCard>
          ) : (
            <AppCard>
              <p className="text-sm text-muted">
                Aucun livreur assigné pour le moment. Vous serez notifié dès qu&apos;un livreur sera affecté à votre demande.
              </p>
            </AppCard>
          )}

          {/* Avancement de la course — le serveur dit si la récupération se confirme ici. */}
          <AppCard>
            <p className="text-[15px] font-semibold text-navy mb-1">Avancement de la course</p>
            {request.can_seller_confirm_pickup ? (
              <>
                <p className="text-sm text-muted">
                  Le livreur est devant vous ? Confirmez la remise du colis pour lancer la livraison, sans attendre l&apos;équipe KOUMI.
                </p>
                <AppButton
                  label={confirmingPickup ? 'Confirmation…' : 'Le livreur a récupéré le colis'}
                  icon="📦"
                  className="w-full mt-3"
                  loading={confirmingPickup}
                  onPress={() => setPickupConfirmOpen(true)}
                />
              </>
            ) : (
              <p className="text-sm text-muted">
                {request.seller_pickup_reason || "C'est le destinataire qui confirme la réception, une fois la course réglée."}
              </p>
            )}
            {myTrackingUrl ? (
              <a
                href={myTrackingUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 flex items-center justify-center gap-1.5 rounded-xl border border-emerald/40 py-2.5 text-sm font-semibold text-emerald hover:bg-success-bg"
              >
                ↗ Ouvrir ma page de suivi
              </a>
            ) : null}
            <p className="text-xs text-muted mt-2">
              Ce lien est le vôtre : utilisez « Partager » pour envoyer au destinataire celui qui ne confirme que la réception.
            </p>
          </AppCard>
        </div>
      </div>

      {/* Choix du moyen de paiement */}
      <AppModal visible={payModalVisible} onClose={() => !paying && setPayModalVisible(false)} title="Payer la livraison" scrollable>
        <p className="text-2xl font-bold text-navy mb-4">{formatGnf(priceAmount)}</p>
        <div className="flex flex-col gap-2">
          {PAYMENT_METHODS.map((method) => {
            const active = payMethod === method.id;
            return (
              <div key={method.id}>
                <button
                  type="button"
                  onClick={() => setPayMethod(method.id)}
                  className={`w-full flex items-center gap-3 rounded-xl border px-4 py-3 text-left cursor-pointer ${
                    active ? 'border-emerald bg-success-bg' : 'border-border bg-white hover:bg-light-gray'
                  }`}
                >
                  <span className="text-xl">{method.icon}</span>
                  <span className={`flex-1 text-sm font-semibold ${active ? 'text-emerald' : 'text-navy'}`}>{method.label}</span>
                  {active ? <span className="text-emerald">✓</span> : null}
                </button>
                {method.hosted && active ? (
                  <PaymentChannels
                    className="mt-2 mb-1 px-1"
                    note="Vous choisissez votre moyen sur la page sécurisée ChapChap Pay, qui s'ouvre dans un nouvel onglet."
                  />
                ) : null}
              </div>
            );
          })}
        </div>
        <AppButton
          label={`Confirmer le paiement · ${formatGnf(priceAmount)}`}
          className="w-full mt-5"
          loading={paying}
          disabled={!selectedPayMethod}
          onPress={submitPayment}
        />
        <AppButton label="Annuler" variant="ghost" className="w-full mt-2" disabled={paying} onPress={() => setPayModalVisible(false)} />
      </AppModal>

      {/* Attente du verdict ChapChap */}
      <AppModal visible={Boolean(hostedWait)} onClose={() => finishHosted(PAYMENT_OUTCOME.PENDING)} title="Paiement en cours">
        {hostedWait?.blocked ? (
          <p className="text-sm text-muted">
            Votre navigateur a bloqué l&apos;ouverture de la page de paiement.{' '}
            <a href={hostedWait.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-emerald underline">
              Ouvrir la page ChapChap Pay
            </a>
            , puis revenez ici.
          </p>
        ) : (
          <p className="text-sm text-muted">
            Finalisez le paiement dans l&apos;onglet ChapChap Pay. Cette page se met à jour dès que l&apos;opérateur le confirme.
            {hostedWait?.url ? (
              <>
                {' '}
                <a href={hostedWait.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-emerald underline">
                  Rouvrir la page de paiement
                </a>
              </>
            ) : null}
          </p>
        )}
        <div className="flex items-center gap-2 mt-4 text-xs text-muted">
          <span className="size-4 rounded-full border-2 border-emerald border-t-transparent animate-spin" />
          En attente de confirmation…
        </div>
        <div className="flex gap-2 mt-5">
          <AppButton label="Fermer" variant="ghost" className="flex-1" onPress={() => finishHosted(PAYMENT_OUTCOME.PENDING)} />
          <AppButton label="J'ai payé — vérifier" className="flex-1" loading={hostedWait?.checking} onPress={() => checkHosted(true)} />
        </div>
      </AppModal>

      <ConfirmModal
        visible={pickupConfirmOpen}
        title="Colis remis au livreur ?"
        message={`Confirmez que ${request.deliverer_name || 'le livreur'} a bien emporté le colis. La livraison passe alors à l'étape suivante.`}
        confirmText="Oui, il a le colis"
        busy={confirmingPickup}
        onConfirm={confirmPickup}
        onClose={() => setPickupConfirmOpen(false)}
      />

      <CodeScannerModal
        visible={cardScannerVisible}
        title="Carte du livreur"
        subtitle="QR ou code-barres imprimé sur la carte KOUMI"
        hint="Placez la carte du livreur dans le cadre"
        paused={assigningByCard}
        onScanned={handleCardScanned}
        onClose={() => setCardScannerVisible(false)}
      />

      <AppModal visible={Boolean(notice)} onClose={() => setNotice(null)} title={notice?.title}>
        <p className="text-sm text-muted">{notice?.message}</p>
        <AppButton label="OK" className="w-full mt-5" onPress={() => setNotice(null)} />
      </AppModal>
      <AppToast {...toast} />
    </>
  );
}

function DetailRoute() {
  const { requestId } = useParams();
  return <Detail key={requestId} requestId={requestId} />;
}

export function DeliveryRequestDetailPage() {
  return <ModulePage wide>{() => <DetailRoute />}</ModulePage>;
}
