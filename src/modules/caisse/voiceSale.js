/**
 * Portage verbatim de koumi-pay/src/utils/voiceSale.js (assistant vocal de
 * vente, 2 déc. 2026). Ne pas diverger : mêmes règles R2–R8 que le mobile.
 */
/**
 * Assistant vocal de vente — la partie que le code fait, pas l'IA.
 *
 * Cahier des charges « Assistant vocal de vente » du 2 décembre 2026.
 *
 * L'IA a compris la phrase et renvoyé des produits, des quantités et des
 * prix tels qu'ils ont été prononcés. À partir d'ici, plus aucune IA :
 * ce module cherche chaque produit dans le stock puis dans les services,
 * ramène les prix au prix unitaire, compare aux fiches, regarde le stock
 * disponible et décide de la couleur de chaque ligne.
 *
 * « Une IA peut se tromper dans une multiplication ; le code, jamais. »
 *
 * Aucun import, volontairement : ce fichier doit pouvoir tourner sous Node
 * dans les tests, sans Metro ni React Native. C'est la même raison qui avait
 * sorti `mergeTranscript` dans `transcript.js`.
 */

/** Les trois états de la page 3 du cahier. */
export const ETAT = {
  OK: 'vert',
  VERIFIER: 'orange',
  MANQUANT: 'rouge',
};

/** R6 : au-delà de cet écart avec la fiche, le prix est dit inhabituel. */
export const ECART_PRIX_SUSPECT = 0.5;

/** Mots vides : leur présence ne prouve rien. */
const MOTS_VIDES = new Set([
  'a', 'au', 'aux', 'de', 'du', 'des', 'd', 'l', 'la', 'le', 'les',
  'un', 'une', 'et', 'en', 'pour', 'avec', 'chaque', 'tout',
]);

function normalise(valeur) {
  return String(valeur == null ? '' : valeur)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function motsDe(valeur) {
  return normalise(valeur)
    .split(' ')
    .filter((mot) => mot && !MOTS_VIDES.has(mot));
}

/** Les seules terminaisons qui font encore le même mot, en français. */
const MARQUES_PLURIEL = ['s', 'x', 'es'];

/**
 * Deux mots sont-ils le même mot ?
 *
 * Seule la marque du pluriel est tolérée — « bic » et « bics », « sac » et
 * « sacs ». Une tolérance au nombre de caractères serait plus simple mais
 * elle rendrait « Elife » identique à « Elif », alors que le cahier demande
 * justement d'alerter sur ce cas (section D). Un mot presque juste n'est pas
 * un mot juste : il part en correspondance approchée, en orange.
 */
function memeMot(a, b) {
  if (a === b) return true;
  const court = a.length <= b.length ? a : b;
  const long = a.length <= b.length ? b : a;
  if (court.length < 3 || !long.startsWith(court)) return false;
  return MARQUES_PLURIEL.includes(long.slice(court.length));
}

/** Distance de Levenshtein, pour « Elife » contre « Elif » (section D). */
function distance(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let precedente = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 0; i < a.length; i += 1) {
    const courante = [i + 1];
    for (let j = 0; j < b.length; j += 1) {
      const cout = a[i] === b[j] ? 0 : 1;
      courante[j + 1] = Math.min(
        courante[j] + 1,
        precedente[j + 1] + 1,
        precedente[j] + cout,
      );
    }
    precedente = courante;
  }
  return precedente[b.length];
}

/**
 * Le produit prononcé correspond-il à cette fiche ?
 *
 * « sac » trouve « Sac en toile », « bic » trouve « Stylo à bille BIC » :
 * il suffit que tous les mots prononcés se retrouvent dans le nom de la
 * fiche. L'inverse ne marcherait pas — « Cahier 100 pages » ne se dit
 * jamais en entier.
 */
function correspond(ditMots, fiche) {
  const nomMots = motsDe(fiche && fiche.name);
  if (!nomMots.length || !ditMots.length) return false;
  return ditMots.every((mot) => nomMots.some((autre) => memeMot(mot, autre)));
}

/** Section D : un nom mal prononcé, à une ou deux lettres près. */
function presque(ditMots, fiche) {
  const nomMots = motsDe(fiche && fiche.name);
  if (!nomMots.length || !ditMots.length) return false;
  return ditMots.every((mot) =>
    nomMots.some((autre) => {
      const marge = Math.min(mot.length, autre.length) <= 4 ? 1 : 2;
      return distance(mot, autre) <= marge;
    }),
  );
}

function nombre(valeur) {
  if (valeur == null || valeur === '') return null;
  const n = Number(valeur);
  return Number.isFinite(n) ? n : null;
}

function texteMontant(valeur) {
  return new Intl.NumberFormat('fr-FR').format(Math.round(valeur));
}

let compteur = 0;
function nouvelId() {
  compteur += 1;
  return `ia-${Date.now()}-${compteur}`;
}

/**
 * R4 : stock d'abord, puis catalogue des services, sinon saisie libre.
 * Renvoie toutes les fiches qui correspondent — R5 laisse le choix au
 * vendeur quand il y en a plusieurs.
 */
function chercher(produit, produits) {
  const dit = motsDe(produit);
  const stock = produits.filter((p) => p && p.is_stockable);
  const services = produits.filter((p) => p && !p.is_stockable);

  const trouvesStock = stock.filter((p) => correspond(dit, p));
  if (trouvesStock.length) return { source: 'stock', fiches: trouvesStock };

  const trouvesService = services.filter((p) => correspond(dit, p));
  if (trouvesService.length) return { source: 'catalogue', fiches: trouvesService };

  // Rien d'exact : un nom mal prononcé, peut-être.
  const proches = produits.filter((p) => presque(dit, p));
  if (proches.length) {
    return {
      source: proches[0].is_stockable ? 'stock' : 'catalogue',
      fiches: proches,
      approximatif: true,
    };
  }

  return { source: 'libre', fiches: [] };
}

/** Le prix unitaire, à partir de ce qui a été prononcé (R2). */
function prixUnitaire(ligne, fiche) {
  const prix = nombre(ligne.prix);
  const quantite = nombre(ligne.quantite);

  if (ligne.type_prix === 'unitaire' && prix != null) {
    return { valeur: prix, origine: 'dit' };
  }
  if (ligne.type_prix === 'total' && prix != null) {
    // « 3 bics pour 6 000 » : le code divise, pas l'IA.
    if (!quantite) return { valeur: null, origine: 'total_sans_quantite' };
    return { valeur: Math.round(prix / quantite), origine: 'calcule' };
  }
  // Aucun prix prononcé : celui de la fiche, s'il y en a une (section F).
  const prixFiche = fiche ? nombre(fiche.price) : null;
  if (prixFiche != null && prixFiche > 0) {
    return { valeur: prixFiche, origine: 'fiche' };
  }
  return { valeur: null, origine: 'absent' };
}

/**
 * Transforme ce que l'IA a compris en lignes prêtes pour l'écran.
 *
 * @param {object} comprehension réponse de `POST /ia/vente-vocale/`
 * @param {Array}  produits      le catalogue déjà chargé par l'écran
 * @returns {{lignes: Array, bloquant: boolean, document: string}}
 */
export function buildLinesFromVoice(comprehension, produits) {
  const catalogue = Array.isArray(produits) ? produits : [];
  const brutes = (comprehension && comprehension.lignes) || [];

  // R : un même produit cité deux fois doit se voir (section G).
  const occurrences = new Map();
  brutes.forEach((l) => {
    const cle = normalise(l && l.produit);
    occurrences.set(cle, (occurrences.get(cle) || 0) + 1);
  });

  const lignes = brutes.map((brute) => {
    const raisons = [];
    let etat = ETAT.OK;
    const degrade = (niveau) => {
      if (niveau === ETAT.MANQUANT) etat = ETAT.MANQUANT;
      else if (niveau === ETAT.VERIFIER && etat !== ETAT.MANQUANT) etat = ETAT.VERIFIER;
    };

    const { source, fiches, approximatif } = chercher(brute.produit, catalogue);
    const plusieurs = fiches.length > 1;
    const fiche = plusieurs ? null : fiches[0] || null;

    if (plusieurs) {
      // R5 : l'IA propose, le vendeur choisit.
      degrade(ETAT.VERIFIER);
      raisons.push(`${fiches.length} produits correspondent : choisissez`);
    } else if (approximatif && fiche) {
      degrade(ETAT.VERIFIER);
      raisons.push(`Vouliez-vous dire ${fiche.name} ?`);
    } else if (fiche && source === 'stock') {
      raisons.push(`Trouvé dans le stock : ${fiche.name}`);
    } else if (fiche && source === 'catalogue') {
      raisons.push(`Trouvé dans le catalogue des services : ${fiche.name}`);
    } else {
      raisons.push('Introuvable : ajouté en service (saisie libre)');
    }

    // Quantité (section F) : jamais supposée.
    const quantite = nombre(brute.quantite);
    if (!quantite) {
      degrade(ETAT.MANQUANT);
      raisons.push('Quantité ?');
    } else if (!Number.isInteger(quantite) && fiche && fiche.is_stockable) {
      // Sans unité de vente sur la fiche, on ne peut pas trancher seul.
      degrade(ETAT.VERIFIER);
      raisons.push('Quantité décimale : confirmez');
    }

    // Prix (R2, R8).
    const prix = prixUnitaire(brute, fiche);
    if (prix.valeur == null) {
      degrade(ETAT.MANQUANT);
      raisons.push(
        prix.origine === 'total_sans_quantite'
          ? 'Prix total annoncé sans quantité'
          : 'Prix manquant',
      );
    } else if (prix.origine === 'fiche') {
      raisons.push('Prix du stock');
    }

    // R6 : prix inhabituel.
    const prixFiche = fiche ? nombre(fiche.price) : null;
    if (
      prix.valeur != null &&
      prixFiche != null &&
      prixFiche > 0 &&
      prix.origine !== 'fiche' &&
      Math.abs(prix.valeur - prixFiche) / prixFiche > ECART_PRIX_SUSPECT
    ) {
      degrade(ETAT.VERIFIER);
      raisons.push(`Prix inhabituel (fiche : ${texteMontant(prixFiche)})`);
    }

    // R7 : stock insuffisant.
    const dispo = fiche && fiche.is_stockable ? nombre(fiche.current_stock) : null;
    if (quantite && dispo != null && quantite > dispo) {
      degrade(ETAT.VERIFIER);
      raisons.push(`Il reste ${texteMontant(dispo)} ${fiche.name}`);
    }

    // Le doute du modèle (T11).
    if (brute.doute) {
      degrade(ETAT.VERIFIER);
      raisons.push(brute.doute);
    }

    // Section G : cité deux fois.
    if ((occurrences.get(normalise(brute.produit)) || 0) > 1) {
      degrade(ETAT.VERIFIER);
      raisons.push('Cité deux fois : vérifiez la quantité');
    }

    const entryType = source === 'stock' && fiche ? 'stock' : 'service';
    return {
      id: nouvelId(),
      entryType,
      productId: fiche ? fiche.id : null,
      shopId: fiche ? fiche.shop_id || null : null,
      label: fiche ? fiche.name : String(brute.produit || '').trim(),
      qty: quantite ? String(quantite) : '',
      unitPrice: prix.valeur == null ? '' : String(prix.valeur),
      unitCost: fiche && fiche.cost_price != null ? String(fiche.cost_price) : '',
      barcode: (fiche && fiche.barcode) || '',
      serviceMode: entryType === 'service' && fiche ? 'catalog' : 'manual',
      stayStart: null,
      stayEnd: null,
      voice: {
        texteDit: brute.texte_dit || '',
        produitDit: brute.produit || '',
        etat,
        raisons,
        source,
        choix: fiches.map((f) => ({
          id: f.id,
          label: f.name,
          price: nombre(f.price),
          barcode: f.barcode || '',
          isStockable: !!f.is_stockable,
          currentStock: nombre(f.current_stock),
        })),
      },
    };
  });

  return {
    lignes,
    // R8 et R12 : une seule ligne rouge suffit à bloquer la validation.
    bloquant: lignes.some((l) => l.voice.etat === ETAT.MANQUANT),
    document: (comprehension && comprehension.document) || 'vente',
  };
}

/**
 * R5 : le vendeur a choisi une fiche parmi celles proposées.
 * Recalcule la ligne complète, parce que le choix change le prix de
 * référence, le stock disponible et donc la couleur.
 */
export function choisirFiche(ligne, ficheId, produits) {
  const catalogue = Array.isArray(produits) ? produits : [];
  const fiche = catalogue.find((p) => p && p.id === ficheId);
  if (!fiche) return ligne;

  const brute = {
    texte_dit: ligne.voice.texteDit,
    produit: fiche.name,
    quantite: nombre(ligne.qty),
    prix: nombre(ligne.unitPrice),
    type_prix: ligne.unitPrice ? 'unitaire' : 'absent',
    doute: null,
  };
  const { lignes } = buildLinesFromVoice({ lignes: [brute] }, [fiche]);
  return { ...lignes[0], id: ligne.id };
}
