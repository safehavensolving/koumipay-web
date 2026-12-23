/**
 * Demande de livraison — portage de DeliveryRequestScreen (mobile).
 *
 * Même déroulé : un brouillon est créé à l'ouverture (ou repris par
 * `?brouillon=<id>`) et sauvegardé automatiquement ; départ / arrivée sur la
 * carte, par recherche, par « Détecter ma position » ou par le lien envoyé au
 * contact ; véhicule (taxi moto grisé « Bientôt » tant que le barème ne l'a
 * pas ouvert) ; aller simple / aller-retour avec remise ; livreur facultatif.
 *
 * L'estimation lit le barème `GET /deliveries/pricing/` avec
 * `deliveryPricing.js`, copie conforme de celui des applications : l'écran
 * doit annoncer le montant que le serveur facturera.
 *
 * Livreur : « Scanner la carte du livreur » ouvre la caméra (QR ou
 * code-barres de la carte KOUMI, comme le mobile) ; le code imprimé peut
 * aussi se saisir — une douchette le tape, Entrée valide. Les deux passent
 * par la même vérification serveur.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ModulePage, PageHeader } from '../../../components/layout/ModulePage';
import { CodeScannerModal } from '../../../components/scanner/CodeScannerModal';
import { AppButton, AppCard, AppModal, AppToast, ConfirmModal, useToast } from '../../../components/ui';
import { copyToClipboard } from '../../../utils/shareLinks';
import { formatGnf } from '../../../utils/money';
import { isValidGuineaE164 } from '../../../utils/phone';
import {
  readSharedPositions,
  refreshMessage,
  sharedPositionsToApply,
} from '../../../utils/sharedPositions';
import {
  createDeliveryRequestDraft,
  createDeliveryRequestLocationLink,
  discardDeliveryRequestDraft,
  finalizeDeliveryRequest,
  getDeliveryPricing,
  getDeliveryRequest,
  quoteDeliveryRequest,
  lookupDelivererCard,
  unwrap,
  updateDeliveryRequestDraft,
  uploadDeliveryRequestPhoto,
} from '../api';
import { oneWayPriceFor } from '../deliveryPricing';
import { CONAKRY, haversineKm, reverseGeocode, roundCoord } from '../geo';
import { AddressSearch } from '../components/AddressSearch';
import { DeliveryRoutePickerMap } from '../components/maps';
import { ErrorBanner } from '../components/shared';

const AUTOSAVE_DEBOUNCE_MS = 1000;
const LOCATION_FIELD_LABELS = { pickup: 'Départ', dropoff: 'Arrivée' };
const BACKEND_FIELD_BY_ROLE = { pickup: 'departure', dropoff: 'arrival' };

// Valeurs de repli du mobile, tant que le barème n'a pas répondu : le prix
// définitif est de toute façon recalculé par le serveur à la confirmation.
const PREVIEW_BASE_FEE = 5000;
const PREVIEW_PER_KM_RATE = 1000;
const TRICYCLE_MULTIPLIER = 1.5;
const QUOTE_DEBOUNCE_MS = 700;
const ROUND_TRIP_DISCOUNT_PERCENT = 10;
const MAX_PHOTOS = 3;

const TRIP_OPTIONS = [
  { key: 'one_way', label: 'Aller simple', sublabel: 'Le livreur dépose le colis', icon: '➡️' },
  { key: 'round_trip', label: 'Aller-retour', sublabel: 'Il revient avec quelque chose', icon: '🔁', badge: 'Nouveau' },
];

const VEHICLE_OPTIONS = [
  { key: 'moto', label: 'Moto', sublabel: 'Colis légers, livraisons rapides', icon: '🛵', requiresDescription: true },
  { key: 'tricycle', label: 'Tricycle (3 roues)', sublabel: 'Colis volumineux ou lourds', icon: '🛺', requiresDescription: true },
  {
    key: 'taxi_moto',
    label: 'Taxi moto',
    sublabel: "Même course qu'une moto",
    icon: '🏍️',
    requiresDescription: false,
    flag: 'taxi_moto_enabled',
  },
];

function autoPrefix224(raw) {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return raw;
  if (digits.startsWith('224')) return `+${digits}`;
  return `+224${digits}`;
}

function OptionCard({ active, disabled, onClick, icon, label, sublabel, badge, soon }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      aria-disabled={disabled}
      className={`flex flex-col gap-1 rounded-2xl border p-3.5 text-left cursor-pointer transition ${
        disabled
          ? 'border-border bg-light-gray opacity-60'
          : active
            ? 'border-emerald bg-success-bg'
            : 'border-border bg-white hover:bg-light-gray'
      }`}
    >
      <span className="flex items-center justify-between">
        <span className="text-xl">{icon}</span>
        {soon ? (
          <span className="text-[10px] font-semibold uppercase rounded-full bg-neutral-bg text-muted px-2 py-0.5">Bientôt</span>
        ) : (
          <span className={`size-4 rounded-full border-2 flex items-center justify-center ${active ? 'border-emerald' : 'border-border'}`}>
            {active ? <span className="size-2 rounded-full bg-emerald" /> : null}
          </span>
        )}
      </span>
      <span className="flex items-center gap-1.5">
        <span className={`text-sm font-semibold ${active ? 'text-emerald' : 'text-navy'}`}>{label}</span>
        {badge ? <span className="text-[10px] font-semibold rounded-full bg-orange-100 text-orange-600 px-1.5 py-0.5">{badge}</span> : null}
      </span>
      <span className="text-xs text-muted">{sublabel}</span>
    </button>
  );
}

function FieldLabel({ children, hint }) {
  return (
    <label className="block text-sm font-medium text-navy mb-1.5">
      {children} {hint ? <span className="text-xs font-normal text-muted">{hint}</span> : null}
    </label>
  );
}

const inputClass =
  'w-full rounded-xl border border-border bg-white px-3.5 py-3 text-[15px] text-navy placeholder:text-muted outline-none focus:border-emerald';

function DeliveryRequestForm({ shop }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const initialDraftId = params.get('brouillon');
  const { toast, showToast } = useToast();

  const [activeRole, setActiveRole] = useState('pickup');
  const [pickup, setPickup] = useState({ address: '', lat: null, lng: null });
  const [dropoff, setDropoff] = useState({ address: '', lat: null, lng: null });
  const [packageDescription, setPackageDescription] = useState('');
  const [pickupPhone, setPickupPhone] = useState('');
  const [dropoffPhone, setDropoffPhone] = useState('');
  const [vehicleType, setVehicleType] = useState('moto');
  const [tripType, setTripType] = useState('one_way');
  const [pricing, setPricing] = useState(null);
  const [quote, setQuote] = useState(null);
  const [quoting, setQuoting] = useState(false);
  const [quoteFailed, setQuoteFailed] = useState(false);
  const [deliverer, setDeliverer] = useState(null);
  const [cardLookupBusy, setCardLookupBusy] = useState(false);
  const [cardCodeInput, setCardCodeInput] = useState('');
  const [cardScannerVisible, setCardScannerVisible] = useState(false);
  const [photos, setPhotos] = useState([]); // [{ file, url }]
  const [locating, setLocating] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [focusKey, setFocusKey] = useState('');

  const [draftId, setDraftId] = useState(initialDraftId || null);
  const [initializing, setInitializing] = useState(true);
  const [initError, setInitError] = useState(null);
  const [copyingField, setCopyingField] = useState(null);
  const [refreshingDraft, setRefreshingDraft] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [sharedPositions, setSharedPositions] = useState({ departure: null, arrival: null });
  // Ce que le formulaire porte à l'instant, lu par « Actualiser » sans le
  // réabonner à chaque frappe : il décide de reprendre une position partagée
  // en regardant si elle y est déjà (voir utils/sharedPositions.js).
  const pickupRef = useRef(pickup);
  const dropoffRef = useRef(dropoff);
  useEffect(() => {
    pickupRef.current = pickup;
  }, [pickup]);
  useEffect(() => {
    dropoffRef.current = dropoff;
  }, [dropoff]);
  const [linkModal, setLinkModal] = useState(null); // { role, url }
  const [notice, setNotice] = useState(null); // { title, message }
  const [success, setSuccess] = useState(null); // demande finalisée
  const skipNextAutosaveRef = useRef(Boolean(initialDraftId));
  const fileInputRef = useRef(null);

  const applyDraftData = useCallback((data) => {
    skipNextAutosaveRef.current = true;
    setPickup({
      address: data.pickup_address || '',
      lat: data.pickup_lat != null ? Number(data.pickup_lat) : null,
      lng: data.pickup_lng != null ? Number(data.pickup_lng) : null,
    });
    setDropoff({
      address: data.dropoff_address || '',
      lat: data.dropoff_lat != null ? Number(data.dropoff_lat) : null,
      lng: data.dropoff_lng != null ? Number(data.dropoff_lng) : null,
    });
    setPackageDescription(data.package_description || '');
    setPickupPhone(data.pickup_phone || '');
    setDropoffPhone(data.dropoff_phone || '');
    setVehicleType(data.vehicle_type || 'moto');
    setTripType(data.trip_type || 'one_way');
    setSharedPositions(readSharedPositions(data));
    setFocusKey(`draft-${Date.now()}`);
  }, []);

  const initDraft = useCallback(async () => {
    setInitializing(true);
    setInitError(null);
    try {
      if (initialDraftId) {
        const data = unwrap(await getDeliveryRequest(initialDraftId));
        if (data?.status && data.status !== 'draft') {
          // Demande déjà envoyée : sa place est l'écran de suivi.
          navigate(`/livraisons/${data.id}`, { replace: true });
          return;
        }
        applyDraftData(data);
        setDraftId(data.id);
      } else {
        const data = unwrap(await createDeliveryRequestDraft(shop.id));
        setDraftId(data.id);
      }
    } catch (e) {
      setInitError(e?.message || 'Impossible de préparer cette demande.');
    } finally {
      setInitializing(false);
    }
    // Une seule fois au montage : rejouer créerait un brouillon de plus.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const initStartedRef = useRef(false);
  useEffect(() => {
    // Garde contre le double montage du mode strict : un seul brouillon.
    if (initStartedRef.current) return;
    initStartedRef.current = true;
    initDraft();
  }, [initDraft]);

  useEffect(() => {
    let alive = true;
    getDeliveryPricing()
      .then((res) => {
        const data = unwrap(res);
        if (alive && data) setPricing(data);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  // Autosave progressif — n'envoie que les champs modifiables du brouillon.
  useEffect(() => {
    if (!draftId || initializing) return undefined;
    if (skipNextAutosaveRef.current) {
      skipNextAutosaveRef.current = false;
      return undefined;
    }
    const timer = setTimeout(() => {
      updateDeliveryRequestDraft(draftId, {
        pickup_address: pickup.address,
        pickup_lat: pickup.lat,
        pickup_lng: pickup.lng,
        pickup_phone: pickupPhone,
        dropoff_address: dropoff.address,
        dropoff_lat: dropoff.lat,
        dropoff_lng: dropoff.lng,
        dropoff_phone: dropoffPhone,
        package_description: packageDescription,
        vehicle_type: vehicleType,
        trip_type: tripType,
      }).catch(() => {
        // Échec silencieux : la frappe suivante relancera la sauvegarde.
      });
    }, AUTOSAVE_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [draftId, initializing, pickup, dropoff, packageDescription, pickupPhone, dropoffPhone, vehicleType, tripType]);

  // Libère les aperçus des photos au démontage.
  const photosRef = useRef(photos);
  photosRef.current = photos;
  useEffect(() => () => photosRef.current.forEach((p) => URL.revokeObjectURL(p.url)), []);

  // ── Livreur : carte scannée à la caméra ou code saisi, même vérification ─
  const handleCardScanned = useCallback(
    async (rawCode) => {
      const code = String(rawCode || '').trim();
      if (!code || cardLookupBusy) return;
      setCardLookupBusy(true);
      try {
        const data = unwrap(await lookupDelivererCard(code, draftId));
        setCardScannerVisible(false);
        if (!data?.can_assign) {
          setDeliverer(null);
          setNotice({
            title: 'Livreur indisponible',
            message: data?.reason || 'Ce livreur ne peut pas être attribué à cette course.',
          });
          return;
        }
        setDeliverer({ ...data, scanned_code: code });
        setCardCodeInput('');
      } catch (e) {
        setCardScannerVisible(false);
        setNotice({ title: 'Carte inconnue', message: e?.message || "Cette carte n'est pas reconnue par KOUMI." });
      } finally {
        setCardLookupBusy(false);
      }
    },
    [cardLookupBusy, draftId]
  );

  /** Code tapé à la main (ou par une douchette) : même vérification que le scan. */
  const submitCardCode = useCallback(() => {
    const code = cardCodeInput.trim().toUpperCase();
    if (!code) return;
    handleCardScanned(code);
  }, [cardCodeInput, handleCardScanned]);

  const copyLocationLink = useCallback(
    async (role) => {
      if (!draftId) return;
      setCopyingField(role);
      try {
        const data = unwrap(await createDeliveryRequestLocationLink(draftId, BACKEND_FIELD_BY_ROLE[role]));
        const copied = await copyToClipboard(data.url);
        setLinkModal({ role, url: data.url, copied });
      } catch (e) {
        showToast({ message: e?.message || 'Impossible de générer le lien.', type: 'error' });
      } finally {
        setCopyingField(null);
      }
    },
    [draftId, showToast]
  );

  const refreshDraft = useCallback(async () => {
    if (!draftId) return;
    setRefreshingDraft(true);
    try {
      const data = unwrap(await getDeliveryRequest(draftId));
      const shared = readSharedPositions(data);
      setSharedPositions(shared);

      // On repose la position partagée à **chaque** appui, sans se demander si
      // elle est nouvelle ni si le formulaire la porte déjà — règle posée par
      // le client le 23 déc. 2026 : « autant de fois tu cliques sur actualiser,
      // la position elle revient ».
      //
      // L'ancien code comparait l'horodatage à celui qu'il avait déjà en
      // mémoire. Or la position est le plus souvent partagée pendant que le
      // demandeur est ailleurs : à son retour, la page la connaît déjà sans
      // avoir jamais rempli l'adresse, et « Actualiser » répondait « aucune
      // nouvelle position » juste sous la pastille « Position partagée par le
      // client ». Voir utils/sharedPositions.js.
      const applied = sharedPositionsToApply(shared, {
        departure: pickupRef.current,
        arrival: dropoffRef.current,
      });
      if (applied.departure.apply) {
        const { lat, lng } = shared.departure;
        setPickup((p) => ({ ...p, lat, lng }));
        if (applied.departure.geocode) {
          reverseGeocode(lat, lng).then((address) => {
            if (address) setPickup((p) => ({ ...p, address }));
          });
        }
      }
      if (applied.arrival.apply) {
        const { lat, lng } = shared.arrival;
        setDropoff((p) => ({ ...p, lat, lng }));
        if (applied.arrival.geocode) {
          reverseGeocode(lat, lng).then((address) => {
            if (address) setDropoff((p) => ({ ...p, address }));
          });
        }
      }
      if (applied.departure.apply || applied.arrival.apply) setFocusKey(`shared-${Date.now()}`);
      else showToast({ message: refreshMessage(applied), type: 'info' });
    } catch (e) {
      showToast({ message: e?.message || "Impossible d'actualiser cette demande.", type: 'error' });
    } finally {
      setRefreshingDraft(false);
    }
  }, [draftId, showToast]);

  async function confirmDiscardDraft() {
    if (!draftId) return;
    setDiscarding(true);
    try {
      await discardDeliveryRequestDraft(draftId);
      navigate('/livraisons', { replace: true });
    } catch (e) {
      setDiscardOpen(false);
      showToast({ message: e?.message || "Impossible d'abandonner ce brouillon.", type: 'error' });
    } finally {
      setDiscarding(false);
    }
  }

  // ── Devis serveur : la distance ROUTIERE et le prix ──────────────────────
  //
  // Brief du 14 décembre 2026. L'écran mesurait la distance lui-même, à vol
  // d'oiseau : on lisait 10,8 km ici et 14,9 km sur la carte de suivi, pour
  // la même course — et c'est la première qui était facturée. Le serveur
  // mesure désormais, par un seul appel Google Directions, et applique le
  // barème du back-office.
  //
  // Temporisé : un devis coûte un appel Directions, et les deux repères se
  // déplacent à la main sur la carte.
  useEffect(() => {
    if (pickup.lat == null || dropoff.lat == null) {
      setQuote(null);
      setQuoteFailed(false);
      return undefined;
    }
    let alive = true;
    setQuoting(true);
    const timer = setTimeout(() => {
      quoteDeliveryRequest({
        pickup_lat: pickup.lat,
        pickup_lng: pickup.lng,
        dropoff_lat: dropoff.lat,
        dropoff_lng: dropoff.lng,
        vehicle_type: vehicleType,
        trip_type: tripType,
      })
        .then((res) => {
          if (!alive) return;
          setQuote(unwrap(res) ?? null);
          setQuoteFailed(false);
        })
        .catch(() => {
          // Le formulaire reste utilisable : l'estimation locale prend le
          // relais, annoncée comme telle, et le serveur refait le calcul à
          // la validation. Bloquer la demande serait pire que l'approximer.
          if (alive) setQuoteFailed(true);
        })
        .finally(() => {
          if (alive) setQuoting(false);
        });
    }, QUOTE_DEBOUNCE_MS);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [pickup.lat, pickup.lng, dropoff.lat, dropoff.lng, vehicleType, tripType]);

  const hasBothPoints = pickup.lat != null && dropoff.lat != null;
  // Distance de SECOURS, à vol d'oiseau. Elle n'est là que le temps que le
  // serveur réponde, et quand il ne répond pas. Elle est fausse d'environ
  // 38 % à Conakry : elle ne doit jamais fixer un prix facturé.
  const localDistanceKm = hasBothPoints ? haversineKm(pickup.lat, pickup.lng, dropoff.lat, dropoff.lng) : null;
  const serverDistanceKm = quote?.distance_km != null ? Number(quote.distance_km) : null;
  const distanceKm = serverDistanceKm ?? localDistanceKm;
  // Vrai quand la distance vient d'un vrai itinéraire routier. Faux tant que
  // le serveur mesure, et faux s'il a dû se rabattre sur une approximation.
  const distanceIsMeasured = serverDistanceKm != null && !quote?.distance_estimated;
  const durationMin = quote?.duration_min ? Number(quote.duration_min) : null;
  const roundTripDiscountPercent = pricing ? Number(pricing.round_trip_discount_percent) : ROUND_TRIP_DISCOUNT_PERCENT;

  // Option sans drapeau : toujours ouverte ; sinon le barème décide. Tant
  // qu'il n'est pas chargé, l'option reste fermée.
  const isVehicleAvailable = useCallback((option) => !option.flag || Boolean(pricing?.[option.flag]), [pricing]);
  const selectedVehicle = VEHICLE_OPTIONS.find((v) => v.key === vehicleType);
  const descriptionRequired = selectedVehicle?.requiresDescription !== false;

  const oneWayPrice = oneWayPriceFor({
    distanceKm,
    vehicleType,
    pricing,
    fallbackBaseFee: PREVIEW_BASE_FEE,
    fallbackPerKmRate: PREVIEW_PER_KM_RATE,
    fallbackTricycleMultiplier: TRICYCLE_MULTIPLIER,
  });
  const localRoundTripGross = oneWayPrice != null ? oneWayPrice * 2 : null;
  const localRoundTripDiscount =
    localRoundTripGross != null ? Math.round((localRoundTripGross * roundTripDiscountPercent) / 100) : null;
  const localPreviewPrice =
    oneWayPrice == null ? null : tripType === 'round_trip' ? localRoundTripGross - localRoundTripDiscount : oneWayPrice;

  // Dès que le serveur a répondu, c'est SON prix qui s'affiche : celui du
  // barème, calculé sur la distance routière, et celui qui sera facturé.
  // L'estimation locale ne sert plus que de patience et de filet.
  const serverOneWay = quote?.one_way_price != null ? Number(quote.one_way_price) : null;
  const previewOneWay = serverOneWay ?? oneWayPrice;
  const roundTripGross = previewOneWay != null ? previewOneWay * 2 : null;
  const roundTripDiscount = roundTripGross != null ? Math.round((roundTripGross * roundTripDiscountPercent) / 100) : null;
  const previewPrice = quote?.price_amount != null ? Number(quote.price_amount) : localPreviewPrice;

  const pickupBias = useMemo(() => ({ lat: pickup.lat ?? CONAKRY.lat, lng: pickup.lng ?? CONAKRY.lng }), [pickup.lat, pickup.lng]);
  const dropoffBias = useMemo(
    () => ({ lat: dropoff.lat ?? pickup.lat ?? CONAKRY.lat, lng: dropoff.lng ?? pickup.lng ?? CONAKRY.lng }),
    [dropoff.lat, dropoff.lng, pickup.lat, pickup.lng]
  );

  const handleMapChange = useCallback(async (role, rawLat, rawLng) => {
    const lat = roundCoord(rawLat);
    const lng = roundCoord(rawLng);
    const set = role === 'pickup' ? setPickup : setDropoff;
    set((p) => ({ ...p, lat, lng }));
    const address = await reverseGeocode(lat, lng);
    if (address) set((p) => ({ ...p, address }));
  }, []);

  const detectPosition = useCallback(
    (role) => {
      if (!navigator.geolocation) {
        setNotice({ title: 'GPS indisponible', message: 'Ce navigateur ne donne pas accès à votre position.' });
        return;
      }
      setLocating(role);
      navigator.geolocation.getCurrentPosition(
        async (position) => {
          const lat = roundCoord(position.coords.latitude);
          const lng = roundCoord(position.coords.longitude);
          const set = role === 'pickup' ? setPickup : setDropoff;
          set((p) => ({ ...p, lat, lng }));
          setFocusKey(`gps-${Date.now()}`);
          setLocating(null);
          const address = await reverseGeocode(lat, lng);
          if (address) set((p) => ({ ...p, address }));
        },
        (err) => {
          setLocating(null);
          setNotice(
            err?.code === 1
              ? { title: 'Position requise', message: 'Autorisez la localisation dans votre navigateur pour détecter votre position.' }
              : { title: 'GPS indisponible', message: 'Aucune position disponible pour le moment. Réessayez.' }
          );
        },
        { enableHighAccuracy: false, timeout: 15000, maximumAge: 300000 }
      );
    },
    []
  );

  function addPhotos(e) {
    const files = Array.from(e.target.files || []).filter((f) => f.type.startsWith('image/'));
    e.target.value = '';
    setPhotos((prev) => [...prev, ...files.slice(0, MAX_PHOTOS - prev.length).map((file) => ({ file, url: URL.createObjectURL(file) }))]);
  }

  function removePhoto(index) {
    setPhotos((prev) => {
      URL.revokeObjectURL(prev[index]?.url);
      return prev.filter((_, i) => i !== index);
    });
  }

  const normalizedPickupPhone = pickupPhone ? autoPrefix224(pickupPhone) : '';
  const normalizedDropoffPhone = dropoffPhone ? autoPrefix224(dropoffPhone) : '';

  const canSubmit =
    Boolean(draftId) &&
    !initializing &&
    hasBothPoints &&
    pickup.address.trim().length > 0 &&
    dropoff.address.trim().length > 0 &&
    pickupPhone.trim().length > 0 &&
    dropoffPhone.trim().length > 0 &&
    (!descriptionRequired || packageDescription.trim().length > 0) &&
    // Brief du 14 déc. 2026 §4 : rien ne se confirme pendant que le trajet
    // se calcule, sinon la demande part sur l'estimation à vol d'oiseau.
    !quoting &&
    !submitting;

  async function onSubmit() {
    if (!canSubmit) return;
    if (!isValidGuineaE164(normalizedPickupPhone)) {
      setNotice({ title: 'Numéro invalide', message: 'Vérifiez le numéro de téléphone au départ.' });
      return;
    }
    if (!isValidGuineaE164(normalizedDropoffPhone)) {
      setNotice({ title: 'Numéro invalide', message: "Vérifiez le numéro de téléphone à l'arrivée." });
      return;
    }
    setSubmitting(true);
    try {
      const data = unwrap(
        await finalizeDeliveryRequest(draftId, {
          pickup_address: pickup.address.trim(),
          pickup_lat: pickup.lat,
          pickup_lng: pickup.lng,
          pickup_phone: normalizedPickupPhone,
          dropoff_address: dropoff.address.trim(),
          dropoff_lat: dropoff.lat,
          dropoff_lng: dropoff.lng,
          dropoff_phone: normalizedDropoffPhone,
          package_description: packageDescription.trim(),
          vehicle_type: vehicleType,
          trip_type: tripType,
          ...(deliverer?.scanned_code ? { deliverer_card_code: deliverer.scanned_code } : {}),
        })
      );
      // Photos une par une après finalisation (facultatives).
      for (const p of photos) {
        try {
          await uploadDeliveryRequestPhoto(data.id, p.file);
        } catch {
          /* photos optionnelles */
        }
      }
      setSuccess(data);
    } catch (e) {
      setNotice({ title: 'Erreur', message: e?.message || "Impossible d'envoyer la demande." });
    } finally {
      setSubmitting(false);
    }
  }

  function locationActions(role) {
    return (
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => detectPosition(role)}
          disabled={locating === role}
          className="inline-flex items-center gap-1 rounded-full border border-emerald/40 bg-success-bg px-2.5 py-1 text-xs font-medium text-emerald cursor-pointer disabled:opacity-60"
        >
          {locating === role ? '…' : '⌖'} Détecter ma position
        </button>
        <button
          type="button"
          onClick={() => copyLocationLink(role)}
          disabled={!draftId || copyingField === role}
          className="inline-flex items-center gap-1 rounded-full border border-border bg-white px-2.5 py-1 text-xs font-medium text-navy cursor-pointer disabled:opacity-60"
        >
          {copyingField === role ? '…' : '🔗'} Copier le lien
        </button>
      </div>
    );
  }

  async function shareLink() {
    if (!linkModal?.url) return;
    if (navigator.share) {
      try {
        await navigator.share({ text: linkModal.url, url: linkModal.url });
      } catch {
        // partage annulé
      }
    } else {
      const ok = await copyToClipboard(linkModal.url);
      showToast({ message: ok ? 'Lien copié.' : 'Copie impossible : sélectionnez le lien.', type: ok ? 'success' : 'warning' });
    }
  }

  return (
    <>
      <PageHeader
        title="Demande de livraison"
        subtitle="Trajet, prix et coordonnées du livreur"
        backTo="/livraisons"
        actions={
          draftId ? (
            <button
              type="button"
              onClick={() => setDiscardOpen(true)}
              className="size-9 rounded-xl bg-white border border-border flex items-center justify-center hover:bg-light-gray cursor-pointer"
              aria-label="Abandonner ce brouillon"
              title="Abandonner ce brouillon"
            >
              🗑️
            </button>
          ) : null
        }
      />

      {initError ? (
        <ErrorBanner
          message={initError}
          action={
            <button type="button" onClick={initDraft} disabled={initializing} className="text-xs font-semibold underline cursor-pointer">
              Réessayer
            </button>
          }
        />
      ) : (
        <div className="flex flex-wrap items-center gap-2 mb-4 text-xs text-muted">
          <span className="flex-1">{initializing ? '⏳ Préparation du brouillon…' : '💾 Brouillon enregistré automatiquement'}</span>
          <button
            type="button"
            onClick={refreshDraft}
            disabled={!draftId || refreshingDraft}
            className="inline-flex items-center gap-1 rounded-full border border-border bg-white px-2.5 py-1 font-medium text-navy cursor-pointer disabled:opacity-60"
          >
            {refreshingDraft ? '…' : '↻'} Actualiser
          </button>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2 items-start">
        {/* Colonne carte + adresses */}
        <div className="flex flex-col gap-4 min-w-0">
          <div className="grid grid-cols-2 gap-2">
            {['pickup', 'dropoff'].map((role) => {
              const active = activeRole === role;
              const color = role === 'pickup' ? 'bg-emerald border-emerald' : 'bg-danger border-danger';
              return (
                <button
                  key={role}
                  type="button"
                  onClick={() => setActiveRole(role)}
                  className={`rounded-xl border py-2.5 text-sm font-semibold cursor-pointer ${
                    active ? `${color} text-white` : 'bg-white border-border text-navy hover:bg-light-gray'
                  }`}
                >
                  {role === 'pickup' ? '📍 Départ' : '🏁 Arrivée'}
                </button>
              );
            })}
          </div>
          <p className="text-xs text-muted -mt-2">
            Cliquez sur la carte pour placer le point « {LOCATION_FIELD_LABELS[activeRole]} », ou faites glisser les marqueurs.
          </p>
          <DeliveryRoutePickerMap
            pickup={pickup}
            dropoff={dropoff}
            activeRole={activeRole}
            onChange={handleMapChange}
            focusKey={focusKey}
          />

          <AddressSearch
            label="Adresse de départ *"
            value={pickup.address}
            onChangeText={(v) => setPickup((p) => ({ ...p, address: v }))}
            bias={pickupBias}
            placeholder="Ex: Marché Madina, Conakry"
            actions={locationActions('pickup')}
            onSelectPlace={({ address, lat, lng }) => {
              setPickup((p) => ({
                address,
                lat: lat != null ? roundCoord(lat) : p.lat,
                lng: lng != null ? roundCoord(lng) : p.lng,
              }));
              if (lat != null) setFocusKey(`search-${Date.now()}`);
            }}
          />
          {sharedPositions.departure ? <p className="text-xs font-medium text-emerald -mt-2">✓ Position partagée par le client</p> : null}

          <div>
            <FieldLabel hint="(personne qui remet le colis)">Tél au départ *</FieldLabel>
            <input type="tel" className={inputClass} value={pickupPhone} onChange={(e) => setPickupPhone(e.target.value)} placeholder="+224 6XX XX XX XX" />
          </div>

          <AddressSearch
            label="Adresse d'arrivée *"
            accent="danger"
            value={dropoff.address}
            onChangeText={(v) => setDropoff((p) => ({ ...p, address: v }))}
            bias={dropoffBias}
            placeholder="Ex: Ratoma, Conakry"
            actions={locationActions('dropoff')}
            onSelectPlace={({ address, lat, lng }) => {
              setDropoff((p) => ({
                address,
                lat: lat != null ? roundCoord(lat) : p.lat,
                lng: lng != null ? roundCoord(lng) : p.lng,
              }));
              if (lat != null) setFocusKey(`search-${Date.now()}`);
            }}
          />
          {sharedPositions.arrival ? <p className="text-xs font-medium text-emerald -mt-2">✓ Position partagée par le client</p> : null}

          <div>
            <FieldLabel hint="(personne qui reçoit le colis)">Tél à l&apos;arrivée *</FieldLabel>
            <input type="tel" className={inputClass} value={dropoffPhone} onChange={(e) => setDropoffPhone(e.target.value)} placeholder="+224 6XX XX XX XX" />
          </div>
        </div>

        {/* Colonne colis, véhicule, livreur, prix */}
        <div className="flex flex-col gap-5 min-w-0">
          <div>
            <FieldLabel>Description du colis{descriptionRequired ? ' *' : ' (optionnel)'}</FieldLabel>
            <textarea
              rows={3}
              className={inputClass}
              value={packageDescription}
              onChange={(e) => setPackageDescription(e.target.value)}
              placeholder="Ex: 2 cartons de marchandise"
            />
          </div>

          <div>
            <FieldLabel hint={`(optionnel — max ${MAX_PHOTOS})`}>Photos du colis</FieldLabel>
            <div className="flex flex-wrap gap-2">
              {photos.map((p, i) => (
                <div key={p.url} className="relative size-20 rounded-xl overflow-hidden border border-border">
                  <img src={p.url} alt="" className="size-full object-cover" />
                  <button
                    type="button"
                    onClick={() => removePhoto(i)}
                    className="absolute top-1 right-1 size-5 rounded-full bg-white text-danger text-xs flex items-center justify-center shadow cursor-pointer"
                    aria-label="Retirer la photo"
                  >
                    ✕
                  </button>
                </div>
              ))}
              {photos.length < MAX_PHOTOS ? (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="size-20 rounded-xl border-2 border-dashed border-emerald/50 flex flex-col items-center justify-center text-emerald text-xs font-medium cursor-pointer hover:bg-success-bg"
                >
                  <span className="text-xl">📷</span>
                  Ajouter
                </button>
              ) : null}
              <input ref={fileInputRef} type="file" accept="image/*" multiple className="hidden" onChange={addPhotos} />
            </div>
          </div>

          <div>
            <FieldLabel>Type de véhicule</FieldLabel>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {VEHICLE_OPTIONS.map((v) => {
                const available = isVehicleAvailable(v);
                return (
                  <OptionCard
                    key={v.key}
                    active={vehicleType === v.key}
                    disabled={!available}
                    soon={!available}
                    icon={v.icon}
                    label={v.label}
                    sublabel={v.sublabel}
                    onClick={() => {
                      if (!available) {
                        setNotice({ title: v.label, message: "Cette option n'est pas encore disponible. Elle sera ouverte prochainement." });
                        return;
                      }
                      setVehicleType(v.key);
                    }}
                  />
                );
              })}
            </div>
          </div>

          <div>
            <FieldLabel>Type de course</FieldLabel>
            <div className="grid grid-cols-2 gap-2">
              {TRIP_OPTIONS.map((t) => (
                <OptionCard
                  key={t.key}
                  active={tripType === t.key}
                  icon={t.icon}
                  label={t.label}
                  sublabel={t.sublabel}
                  badge={t.badge}
                  onClick={() => setTripType(t.key)}
                />
              ))}
            </div>
          </div>

          <div>
            <FieldLabel hint="(optionnel)">Attribuer un livreur</FieldLabel>
            {deliverer ? (
              <div className="flex items-center gap-3 rounded-2xl border border-emerald bg-success-bg p-3">
                <span className="size-8 rounded-full bg-emerald text-white flex items-center justify-center font-bold">✓</span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-navy truncate">{deliverer.full_name}</p>
                  <p className="text-xs text-muted truncate">
                    Livreur #{deliverer.card_code}
                    {deliverer.phone ? ` · ${deliverer.phone}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCardScannerVisible(true)}
                  className="rounded-lg border border-emerald bg-white px-2.5 py-1 text-xs font-semibold text-emerald cursor-pointer hover:bg-success-bg"
                >
                  Changer
                </button>
                <button type="button" onClick={() => setDeliverer(null)} className="text-muted text-sm cursor-pointer" aria-label="Retirer le livreur">
                  ✕
                </button>
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => setCardScannerVisible(true)}
                  disabled={cardLookupBusy}
                  className="flex items-center justify-center gap-2.5 rounded-xl border-[1.5px] border-dashed border-emerald bg-success-bg/40 py-3 text-sm font-semibold text-emerald cursor-pointer hover:bg-success-bg disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  <span aria-hidden>{cardLookupBusy ? '⏳' : '▣'}</span>
                  Scanner la carte du livreur
                </button>
                <div className="flex gap-2">
                  <div className="flex flex-1 min-w-0 items-center gap-2 rounded-xl border border-border bg-white px-3 focus-within:border-emerald">
                    <span className="text-muted">🪪</span>
                    <input
                      value={cardCodeInput}
                      onChange={(e) => setCardCodeInput(e.target.value.toUpperCase())}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          submitCardCode();
                        }
                      }}
                      disabled={cardLookupBusy}
                      autoCapitalize="characters"
                      autoCorrect="off"
                      placeholder="ou saisir le code (ex. LIV0042)"
                      className="flex-1 min-w-0 py-3 outline-none bg-transparent text-[15px] text-navy placeholder:text-muted"
                    />
                  </div>
                  <AppButton label="Valider" variant="secondary" loading={cardLookupBusy} disabled={!cardCodeInput.trim()} onPress={submitCardCode} />
                </div>
              </div>
            )}
            <p className="text-xs text-muted mt-1.5">
              {deliverer
                ? 'Le livreur est attribué dès la validation et reçoit la mission par SMS.'
                : 'Sans scan, KOUMI attribue automatiquement un livreur à votre demande.'}
            </p>
          </div>

          {hasBothPoints ? (
            <AppCard className="flex flex-col gap-2">
              <div className="flex justify-between text-sm">
                <span className="text-muted">{distanceIsMeasured ? 'Distance par la route' : 'Distance estimée'}</span>
                <span className="font-medium text-navy">{distanceKm.toFixed(1)} km</span>
              </div>
              {durationMin ? (
                <div className="flex justify-between text-sm">
                  <span className="text-muted">Durée estimée</span>
                  <span className="font-medium text-navy">{durationMin} min</span>
                </div>
              ) : null}
              <div className="flex justify-between text-sm">
                <span className="text-muted">Véhicule</span>
                <span className="font-medium text-navy">{selectedVehicle?.label}</span>
              </div>
              {tripType === 'round_trip' ? (
                <>
                  <div className="flex justify-between text-sm">
                    <span className="text-muted">Prix aller simple</span>
                    <span className="font-medium text-navy">{formatGnf(oneWayPrice)}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-muted">Prix aller-retour (×2)</span>
                    <span className="font-medium text-navy">{formatGnf(roundTripGross)}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-muted">Réduction appliquée ({roundTripDiscountPercent} %)</span>
                    <span className="font-medium text-emerald">− {formatGnf(roundTripDiscount)}</span>
                  </div>
                </>
              ) : null}
              <div className="flex justify-between items-baseline border-t border-border pt-2.5 mt-1">
                <span className="text-sm font-semibold text-navy">{tripType === 'round_trip' ? 'Total aller-retour' : 'Prix estimé'}</span>
                <span className="text-lg font-bold text-emerald">{formatGnf(previewPrice)}</span>
              </div>
              {/* Le brief du 14 déc. 2026 interdit d'annoncer un prix puis
                  d'en facturer un autre : quand le serveur a mesuré la route,
                  ce montant EST le montant facturé, et on le dit. */}
              <p className="text-xs text-muted">
                {quoting
                  ? 'Calcul du trajet en cours…'
                  : distanceIsMeasured
                    ? 'Trajet mesuré par la route, barème KOUMI en vigueur — c’est le prix qui sera facturé.'
                    : quoteFailed || quote?.distance_estimated
                      ? 'Trajet non mesurable pour le moment : ce prix est une estimation, recalculée à la validation.'
                      : 'Le prix définitif est calculé par le serveur à la confirmation.'}
              </p>
            </AppCard>
          ) : (
            <div className="rounded-2xl border border-dashed border-border p-4 text-xs text-muted text-center">
              Placez les points de départ et d&apos;arrivée pour voir le prix estimé.
            </div>
          )}

          <AppButton label="Demander un livreur" icon="🛵" size="lg" loading={submitting} disabled={!canSubmit} onPress={onSubmit} />
        </div>
      </div>

      <AppModal visible={Boolean(linkModal)} onClose={() => setLinkModal(null)} title="Lien généré">
        <p className="text-sm text-muted">
          {`${linkModal?.copied ? 'Le lien est copié. ' : ''}Envoyez-le dans WhatsApp, SMS ou ailleurs pour que le contact « ${
            LOCATION_FIELD_LABELS[linkModal?.role] || ''
          } » envoie sa position GPS :`}
        </p>
        <input readOnly value={linkModal?.url || ''} onFocus={(e) => e.target.select()} className={`${inputClass} mt-3 text-sm`} />
        <div className="flex gap-2 mt-4">
          <AppButton label="Fermer" variant="ghost" className="flex-1" onPress={() => setLinkModal(null)} />
          <AppButton label="Partager…" className="flex-1" onPress={shareLink} />
        </div>
      </AppModal>

      <AppModal visible={Boolean(notice)} onClose={() => setNotice(null)} title={notice?.title}>
        <p className="text-sm text-muted whitespace-pre-line">{notice?.message}</p>
        <AppButton label="OK" className="w-full mt-5" onPress={() => setNotice(null)} />
      </AppModal>

      <AppModal visible={Boolean(success)} onClose={() => navigate(`/livraisons/${success.id}`, { replace: true })} title="Demande envoyée">
        {success ? (
          <>
            <p className="text-sm text-muted whitespace-pre-line">
              {`Votre demande a été enregistrée.${success.trip_type === 'round_trip' ? '\nCourse aller-retour.' : ''}\nPrix : ${formatGnf(
                Number(success.price_amount || 0)
              )}.${
                success.deliverer_name
                  ? `\nLivreur attribué : ${success.deliverer_name} (#${success.deliverer_card_code || ''}), prévenu par SMS.`
                  : '\nUn livreur sera attribué par KOUMI.'
              }`}
            </p>
            <AppButton label="Voir le suivi" className="w-full mt-5" onPress={() => navigate(`/livraisons/${success.id}`, { replace: true })} />
          </>
        ) : null}
      </AppModal>

      <CodeScannerModal
        visible={cardScannerVisible}
        title="Carte du livreur"
        subtitle="QR ou code-barres imprimé sur la carte KOUMI"
        hint="Placez la carte du livreur dans le cadre"
        paused={cardLookupBusy}
        onScanned={handleCardScanned}
        onClose={() => setCardScannerVisible(false)}
      />

      <ConfirmModal
        visible={discardOpen}
        title="Abandonner ce brouillon ?"
        message="Cette demande de livraison en cours de préparation sera définitivement supprimée."
        confirmText="Abandonner"
        destructive
        busy={discarding}
        onConfirm={confirmDiscardDraft}
        onClose={() => setDiscardOpen(false)}
      />
      <AppToast {...toast} />
    </>
  );
}

export function DeliveryRequestPage() {
  return <ModulePage wide>{(shop) => <DeliveryRequestForm shop={shop} />}</ModulePage>;
}
