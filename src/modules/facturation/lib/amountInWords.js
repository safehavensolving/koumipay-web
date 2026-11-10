/** Copie de koumi-pay/src/utils/amountInWords.js (pur JS). */
const UNITS = [
  'zéro',
  'un',
  'deux',
  'trois',
  'quatre',
  'cinq',
  'six',
  'sept',
  'huit',
  'neuf',
  'dix',
  'onze',
  'douze',
  'treize',
  'quatorze',
  'quinze',
  'seize',
  'dix-sept',
  'dix-huit',
  'dix-neuf',
];

function underHundred(value) {
  if (value < 20) {
    return UNITS[value];
  }
  if (value < 70) {
    const tens = Math.floor(value / 10);
    const unit = value % 10;
    const tensWords = ['', '', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante'];
    const base = tensWords[tens];
    if (unit === 0) {
      return base;
    }
    if (unit === 1) {
      return `${base}-et-un`;
    }
    return `${base}-${UNITS[unit]}`;
  }
  if (value < 80) {
    const rest = value - 60;
    if (rest === 11) {
      return 'soixante et onze';
    }
    return `soixante-${underHundred(rest)}`;
  }
  if (value < 100) {
    const rest = value - 80;
    if (rest === 0) {
      return 'quatre-vingts';
    }
    return `quatre-vingt-${underHundred(rest)}`;
  }
  return '';
}

function underThousand(value) {
  if (value < 100) {
    return underHundred(value);
  }
  const hundreds = Math.floor(value / 100);
  const rest = value % 100;
  const hundredWord = hundreds === 1 ? 'cent' : `${UNITS[hundreds]} cent`;
  if (rest === 0) {
    return `${hundredWord}${hundreds > 1 ? 's' : ''}`;
  }
  return `${hundredWord} ${underHundred(rest)}`;
}

function chunkToWords(value, singular, plural) {
  if (value === 0) {
    return '';
  }
  if (value === 1) {
    return singular;
  }
  return `${underThousand(value)} ${plural}`;
}

/**
 * Convertit un entier positif en toutes lettres (français).
 * @param {number|string} amount
 */
export function numberToFrenchWords(amount) {
  const value = Math.floor(Math.abs(Number(amount) || 0));
  if (value === 0) {
    return 'zéro';
  }

  const parts = [];
  const billions = Math.floor(value / 1_000_000_000);
  const millions = Math.floor((value % 1_000_000_000) / 1_000_000);
  const thousands = Math.floor((value % 1_000_000) / 1_000);
  const remainder = value % 1_000;

  const billionPart = chunkToWords(billions, 'un milliard', 'milliards');
  if (billionPart) {
    parts.push(billionPart);
  }
  const millionPart = chunkToWords(millions, 'un million', 'millions');
  if (millionPart) {
    parts.push(millionPart);
  }
  if (thousands === 1) {
    parts.push('mille');
  } else {
    const thousandPart = chunkToWords(thousands, 'mille', 'mille');
    if (thousandPart) {
      parts.push(thousandPart);
    }
  }
  if (remainder > 0) {
    parts.push(underThousand(remainder));
  }

  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

/**
 * Phrase officielle du montant TTC en toutes lettres (GNF).
 * @param {number|string} amount
 * @param {{ documentType?: string }} [options]
 */
export function formatAmountInWordsFr(amount, options = {}) {
  const { documentType = 'receipt' } = options;
  const value = Math.round(Number(amount) || 0);
  const words = numberToFrenchWords(value);
  const currency = value <= 1 ? 'franc guinéen' : 'francs guinéens';
  const docRef =
    documentType === 'invoice'
      ? 'la présente facture'
      : documentType === 'proforma'
        ? 'le présent devis'
        : 'le présent reçu';
  const phrase = `Arrêté ${docRef} à la somme de ${words} ${currency}.`;
  return phrase.charAt(0).toUpperCase() + phrase.slice(1);
}
