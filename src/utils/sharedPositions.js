/**
 * Les positions que le client a partagées depuis la page publique /loc/<token>,
 * et ce qu'il reste à reprendre dans le formulaire de demande de livraison.
 *
 * **Aucun import ici**, délibérément : ce module doit tourner tel quel sous Node
 * pour `npm test`, sans Metro ni React Native — même règle que `voiceSale.js`,
 * `barcode.js` et `deliveryStages.js`. Ne jamais y ajouter d'import.
 *
 * Fichier **identique dans les quatre dépôts** — `koumi-pay`, `koumi-buyer`,
 * `koumibuyer-web` et `koumipay-web` — règle « demande de livraison = copie de
 * KOUMI PAI » : toute correction se fait des quatre côtés à la fois. « Le
 * demandeur » désigne le vendeur dans KOUMI PAI, le client dans KOUMI.
 *
 * ---
 *
 * Pourquoi ce module existe (retour terrain du 23 décembre 2026) : « tu vas
 * avoir un client qui a partagé la localisation […] dans l'application, ça sort
 * partagé. Quand tu actualises, on te dit qu'il n'y a aucun partage, et pourtant
 * en bas c'est écrit position partagée. Donc il faut le dire encore au client,
 * il faut cliquer encore pour partager pour que ça puisse prendre. »
 *
 * L'écran décidait de reprendre une position partagée en comparant son
 * **horodatage** à celui qu'il avait déjà en mémoire :
 *
 *     const departureIsNew = nextDeparture && nextDeparture.at !== prevShared.departure?.at;
 *
 * Quand le client partageait sa position **avant** que le demandeur rouvre le
 * brouillon — le cas ordinaire : on envoie le lien par WhatsApp, on quitte
 * l'écran, on y revient — cet horodatage était déjà chargé par le formulaire.
 * « Actualiser » le trouvait identique, donc « pas nouveau », donc rien n'était
 * repris : ni les coordonnées, ni l'adresse. Et la pastille « Position partagée
 * par le client », nourrie par la **même** donnée, s'affichait juste en dessous.
 * D'où la contradiction à l'écran, et le seul remède connu du demandeur : faire
 * repartager le client pour que l'horodatage change.
 *
 * La bonne question n'est pas « cette position est-elle nouvelle ? » mais
 * « le formulaire la porte-t-il déjà ? ». C'est ce que décide ce module.
 */

/**
 * Deux coordonnées à moins de 1e-5 degré (~1 m) sont le même point.
 *
 * Le serveur stocke six décimales (`DecimalField(decimal_places=6)`) pour les
 * positions partagées **comme** pour celles du formulaire : un aller-retour ne
 * change donc pas la valeur, et cette tolérance n'absorbe qu'un arrondi
 * d'affichage. Elle ne peut pas confondre deux endroits distincts — un mètre.
 */
const COORD_EPSILON = 1e-5;

function coordOf(value) {
  // `Number(null)` et `Number('')` valent 0, un point parfaitement valide au
  // large de la Guinée : sans ce filtre, une coordonnée absente deviendrait
  // silencieusement l'équateur.
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * Lit les positions partagées dans la réponse de l'API (`GET /deliveries/requests/<id>/`).
 *
 * Rendue nulle si l'horodatage manque, mais aussi si les coordonnées sont
 * inexploitables : une pastille « position partagée » sans point à poser sur la
 * carte renverrait le demandeur vers le même cul-de-sac.
 */
export function readSharedPositions(data) {
  const read = (at, latitude, longitude) => {
    if (!at) return null;
    const lat = coordOf(latitude);
    const lng = coordOf(longitude);
    if (lat === null || lng === null) return null;
    // Le point (0, 0) est ce que rend un GPS qui n'a pas accroché — même
    // rejet que `shop_has_location()` côté serveur.
    if (lat === 0 && lng === 0) return null;
    return { lat, lng, at };
  };
  return {
    departure: read(
      data?.departure_shared_at,
      data?.departure_shared_latitude,
      data?.departure_shared_longitude,
    ),
    arrival: read(
      data?.arrival_shared_at,
      data?.arrival_shared_latitude,
      data?.arrival_shared_longitude,
    ),
  };
}

/** Le même point, à la tolérance près. Une coordonnée absente n'est jamais le même point. */
export function sameCoordinates(a, b) {
  const aLat = coordOf(a?.lat);
  const aLng = coordOf(a?.lng);
  const bLat = coordOf(b?.lat);
  const bLng = coordOf(b?.lng);
  if (aLat === null || aLng === null || bLat === null || bLng === null) return false;
  return Math.abs(aLat - bLat) <= COORD_EPSILON && Math.abs(aLng - bLng) <= COORD_EPSILON;
}

/**
 * Ce que « Actualiser » doit (re)poser dans le formulaire.
 *
 * **Règle posée par le client le 23 décembre 2026**, seconde vidéo à l'appui :
 * « autant de fois tu cliques sur actualiser, la position elle revient. Quand
 * tu actualises 1000 fois, la position revient 1000 fois. » Le bouton n'a pas
 * d'autre métier : dès qu'une position a été partagée, il la repose, sans
 * condition et sans se demander si elle est nouvelle. Ce qui la remplace n'est
 * jamais le bouton, mais un geste — le demandeur déplace l'épingle à la main,
 * ou le client renvoie une position par le même lien, qui reste valable tant
 * que la demande est en brouillon.
 *
 * `geocode` dit s'il faut redemander l'adresse au géocodeur : seulement si le
 * point a bougé, ou si le champ est encore vide. Reposer mille fois le même
 * point ne doit pas déclencher mille appels facturés.
 *
 * `form` porte ce que le formulaire affiche aujourd'hui :
 * `{ departure: {address, lat, lng}, arrival: {address, lat, lng} }` — les
 * champs départ et arrivée de la demande, pas les positions partagées.
 */
export function sharedPositionsToApply(shared, form) {
  return {
    departure: applyDecision(shared?.departure, form?.departure),
    arrival: applyDecision(shared?.arrival, form?.arrival),
  };
}

function applyDecision(shared, field) {
  if (!shared) return { apply: false, geocode: false };
  const samePoint = sameCoordinates(field, shared);
  const addressFilled = typeof field?.address === 'string' && field.address.trim() !== '';
  return { apply: true, geocode: !samePoint || !addressFilled };
}

/**
 * Ce qu'il faut dire au demandeur quand « Actualiser » n'avait rien à reposer —
 * et rien (`null`) dès qu'une position est revenue : le formulaire la montre,
 * c'est la réponse.
 *
 * **Il ne reste qu'un seul message, et c'est tout l'enjeu.** L'ancien « Aucune
 * nouvelle position partagée par le client pour l'instant » s'affichait sous la
 * pastille « Position partagée par le client » : l'application se contredisait,
 * et le demandeur en concluait qu'il fallait faire repartager le client.
 */
export function refreshMessage(applied) {
  if (applied?.departure?.apply || applied?.arrival?.apply) return null;
  return "Le client n'a pas encore partagé sa position.";
}
