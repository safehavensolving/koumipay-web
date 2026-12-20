/**
 * Les étapes d'une demande de livraison, côté écran du demandeur.
 *
 * Spécification « Livraisons : suivi par étapes, chronos et alertes » v1.2
 * (19 décembre 2026), §8. L'écran affichait une grille à deux colonnes où les
 * adresses étaient coupées et l'étape tenait dans un petit badge ; il devient
 * une barre d'étapes et des cartes pleine largeur.
 *
 * **Aucun import, délibérément** : ce module doit tourner sous Node pour ses
 * tests, sans Metro ni React Native — même raison que `voiceSale.js`. Ne
 * jamais y ajouter d'import.
 *
 * **Et aucune règle n'est rejouée ici.** L'étape, son libellé et le temps
 * écoulé viennent du serveur (`stage`, `stage_label`, `chrono`) : la barre du
 * téléphone, celle du back-office et les compteurs doivent dire la même
 * chose, et deux calculs d'une même limite finissent toujours par diverger.
 * Ce fichier ne fait que **présenter** ce qui est servi.
 */

/** Les quatre étapes vivantes d'un coup : ce que l'écran montre en arrivant. */
export const STAGE_LIVE = 'live';

/** L'ordre du §8.1, barre comprise. Le brouillon n'existe que pour le demandeur. */
export const STAGE_ORDER = [
  'draft',
  'pending',
  'assigned',
  'picked_up',
  'in_transit',
  'delivered',
  'cancelled',
];

/** Les étapes qu'on regarde parce qu'elles bougent encore. */
export const LIVE_STAGES = ['pending', 'assigned', 'picked_up', 'in_transit'];

/**
 * Libellé et couleurs de chaque étape. Les libellés doublent ceux du serveur
 * (`stage_label`) : ils servent à la **barre**, qui est dessinée à partir des
 * compteurs et doit s'afficher même pour une étape à zéro, donc sans aucune
 * demande d'où tirer un libellé.
 */
export const STAGE_META = {
  draft: { label: 'Brouillon', color: '#0891B2', bg: '#CFFAFE' },
  pending: { label: 'En attente', color: '#D97706', bg: '#FEF3C7' },
  assigned: { label: 'Assignée', color: '#0284C7', bg: '#E0F2FE' },
  picked_up: { label: 'Colis récupéré', color: '#7C3AED', bg: '#EDE9FE' },
  in_transit: { label: 'En cours', color: '#4F46E5', bg: '#E0E7FF' },
  delivered: { label: 'Livrée', color: '#16A34A', bg: '#DCFCE7' },
  cancelled: { label: 'Annulée', color: '#94A3B8', bg: '#F1F5F9' },
};

/** Les cinq segments de la barre de progression (§8.2). */
export const PROGRESS_STEPS = [
  { key: 'pending', label: 'Attente' },
  { key: 'assigned', label: 'Assignée' },
  { key: 'picked_up', label: 'Récupéré' },
  { key: 'in_transit', label: 'En cours' },
  { key: 'delivered', label: 'Livrée' },
];

export function stageMeta(stage) {
  return STAGE_META[stage] || STAGE_META.pending;
}

/**
 * Le dernier segment franchi, ou -1 quand la course n'est pas sur ce chemin.
 *
 * Un brouillon n'a rien franchi — il n'est pas parti. Une course annulée non
 * plus : colorier ses segments donnerait l'image d'une livraison en marche.
 */
export function progressIndex(stage) {
  const i = PROGRESS_STEPS.findIndex((s) => s.key === stage);
  return i;
}

function two(n) {
  return String(n).padStart(2, '0');
}

function sameDay(a, b) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/**
 * « Aujourd'hui · 21:40 », « Hier · 18:10 », puis « 19/12/2026 · 21:40 ».
 *
 * La date **et** l'heure, demandées explicitement au §8.2 : c'est l'écart
 * entre onze livraisons comptées et quinze facturées qui l'a fait inscrire —
 * la quinzième était celle de la veille, et rien à l'écran ne le disait.
 */
export function formatRequestedAt(iso, now = new Date()) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const time = `${two(d.getHours())}:${two(d.getMinutes())}`;
  if (sameDay(d, now)) return `Aujourd'hui · ${time}`;
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (sameDay(d, yesterday)) return `Hier · ${time}`;
  return `${two(d.getDate())}/${two(d.getMonth() + 1)}/${d.getFullYear()} · ${time}`;
}

/** « 21:43 » — l'heure seule, pour « assigné à … ». */
export function formatTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${two(d.getHours())}:${two(d.getMinutes())}`;
}

/**
 * « 2 min », « 1 h 12 », « 3 j » — une durée qu'on lit sans compter.
 *
 * Arrondie à la minute : le demandeur n'a que faire des secondes, et un
 * nombre qui bouge à chaque seconde attire l'œil sur ce qu'il ne peut pas
 * changer. C'est le back-office qui a besoin du chrono vivant, pas lui.
 */
export function formatWait(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const minutes = Math.floor(s / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    const rest = minutes % 60;
    return rest ? `${hours} h ${two(rest)}` : `${hours} h`;
  }
  return `${Math.floor(hours / 24)} j`;
}

/**
 * La phrase du §8.2 : ce qui se passe maintenant, en français.
 *
 * Le temps d'attente vient de `chrono.elapsed_seconds`, **servi par le
 * serveur**, jamais recalculé depuis `created_at` : l'horloge d'un téléphone
 * n'est pas celle du serveur, et quelques minutes d'écart afficheraient
 * « en attente depuis 7 min » sur une demande qui vient de partir.
 */
export function stageSentence(request) {
  const stage = request?.stage;
  const elapsed = request?.chrono?.elapsed_seconds;
  const wait = elapsed == null ? '' : formatWait(elapsed);
  if (stage === 'draft') {
    return { text: 'Demande commencée, pas encore envoyée', detail: '' };
  }
  if (stage === 'pending') {
    return {
      text: "Recherche d'un livreur…",
      detail: wait ? `En attente depuis ${wait}` : '',
    };
  }
  if (stage === 'assigned') {
    const at = formatTime(request?.assigned_at);
    return {
      text: 'Le livreur vient récupérer le colis',
      detail: at ? `Assigné à ${at}` : '',
    };
  }
  if (stage === 'picked_up') {
    const at = formatTime(request?.picked_up_at);
    return {
      text: 'Le livreur a récupéré le colis',
      detail: at ? `Récupéré à ${at}` : '',
    };
  }
  if (stage === 'in_transit') {
    return { text: "Le livreur est en route vers l'adresse d'arrivée", detail: '' };
  }
  if (stage === 'delivered') {
    const at = formatTime(request?.delivered_at);
    return { text: 'Livrée', detail: at ? `à ${at}` : '' };
  }
  if (stage === 'cancelled') {
    return { text: 'Annulée', detail: '' };
  }
  return { text: '', detail: '' };
}

/** « 14.87 km » tel que servi, sans arrondi maison — le prix en dépend. */
export function formatDistance(km) {
  const n = Number(km);
  if (!Number.isFinite(n) || n <= 0) return '';
  return `${n.toFixed(2).replace(/\.?0+$/, '')} km`;
}

/**
 * Les compteurs de la barre, dans l'ordre, **toujours les sept**.
 *
 * Une étape à zéro garde son rond (gris) : une case qui disparaît se lit
 * comme une étape qui n'existe pas, un zéro se lit comme « rien à faire ici ».
 */
export function stageBarItems(metaStages) {
  const served = new Map((metaStages || []).map((s) => [s.stage, s]));
  return STAGE_ORDER.map((stage) => {
    const row = served.get(stage);
    return {
      stage,
      // Le libellé vient d'ici, pas du serveur : `meta.stages` porte celui du
      // back-office (« En attente d'assignation », « En cours de livraison »),
      // qui tient dans un tableau large et déborde d'un rond de 76 px. Le §8.1
      // nomme les sept étapes pour le téléphone, et ce sont ces noms-là.
      // Du serveur, on ne prend que le nombre.
      label: stageMeta(stage).label,
      count: row?.count || 0,
    };
  });
}
