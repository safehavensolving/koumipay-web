/**
 * Retrouver un produit à partir d'un code-barres lu (6 nov. 2026).
 *
 * Retour terrain : le douchette HID envoie **200000100001** (12 chiffres)
 * alors que le riz est enregistré sous **2000001000014** (13 chiffres). Ça
 * « marchait » tant que le sélecteur filtrait en `includes()` — mais une
 * caisse doit faire une correspondance **exacte**, sinon deux produits dont
 * l'un est le préfixe de l'autre se confondent.
 *
 * Le dernier chiffre d'un EAN-13 est une **clé de contrôle** calculée sur
 * les douze premiers : beaucoup de douchettes sont réglées pour ne pas la
 * transmettre. On la recalcule donc au lieu de comparer des morceaux de
 * chaîne — un calcul déterministe ne peut pas rapprocher deux produits par
 * hasard, là où un `startsWith` le ferait.
 *
 * Les variantes sont toujours comparées **en entier** au code enregistré :
 * jamais de correspondance partielle.
 */

const DIGITS_12 = /^\d{12}$/;
const DIGITS_13 = /^\d{13}$/;

/**
 * Clé de contrôle EAN-13 des 12 premiers chiffres.
 * Poids alternés 1, 3 depuis la gauche ; la clé complète la somme à la
 * dizaine supérieure.
 * @param {string} twelve 12 chiffres
 * @returns {string} un chiffre, ou '' si l'entrée n'est pas exploitable
 */
export function ean13CheckDigit(twelve) {
  const raw = String(twelve || '');
  if (!DIGITS_12.test(raw)) return '';
  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    sum += Number(raw[i]) * (i % 2 === 0 ? 1 : 3);
  }
  return String((10 - (sum % 10)) % 10);
}

/**
 * Les écritures sous lesquelles un même article peut être enregistré.
 * Ordre volontaire : le code lu d'abord, les réparations ensuite.
 *
 * @param {string} scanned code lu par la douchette (ou tapé)
 * @returns {string[]} variantes à chercher, sans doublon
 */
export function barcodeCandidates(scanned) {
  const code = String(scanned || '').trim();
  if (!code) return [];
  const out = [code];

  if (DIGITS_12.test(code)) {
    // Douchette réglée sans la clé de contrôle : on la recalcule.
    const key = ean13CheckDigit(code);
    if (key) out.push(code + key);
    // UPC-A (12 chiffres) enregistré en EAN-13, qui le préfixe d'un zéro.
    out.push(`0${code}`);
  } else if (DIGITS_13.test(code)) {
    // Cas inverses : l'article a été saisi sans sa clé, ou en UPC-A.
    out.push(code.slice(0, 12));
    if (code.startsWith('0')) out.push(code.slice(1));
  }

  return Array.from(new Set(out));
}

/**
 * Index des produits par code-barres, pour une recherche exacte en O(1).
 * @param {Array<{barcode?: string}>} products
 * @returns {Map<string, object>}
 */
export function buildBarcodeIndex(products) {
  const index = new Map();
  (products || []).forEach((p) => {
    const code = String(p?.barcode || '').trim();
    // Le premier gagne : deux produits sous le même code sont une erreur de
    // saisie, et en changer l'issue d'un scan à l'autre serait pire.
    if (code && !index.has(code)) index.set(code, p);
  });
  return index;
}

/**
 * Produit correspondant au code lu, ou `null`.
 * @param {string} scanned
 * @param {Map<string, object>} index construit par `buildBarcodeIndex`
 */
export function findByScannedCode(scanned, index) {
  if (!index) return null;
  for (const candidate of barcodeCandidates(scanned)) {
    const found = index.get(candidate);
    if (found) return found;
  }
  return null;
}
