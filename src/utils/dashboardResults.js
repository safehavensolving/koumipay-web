// Lecture des six appels de l'accueil vendeur, qui sont indépendants.
//
// **Aucun import ici**, délibérément : ce module doit tourner tel quel sous
// Node pour `npm test`, sans Metro ni React Native — même règle que
// `voiceSale.js` et `barcode.js`. Ne jamais y ajouter d'import.
//
// L'accueil appelait ses six routes avec `Promise.all`, qui rejette au
// **premier** refus : un seul 500 côté serveur vidait tout le tableau de bord
// alors que cinq routes sur six avaient répondu — et `analytics` repassait à
// null, ce qui fermait l'application avant le correctif du 17 décembre 2026.
// On garde donc ce qui a répondu, et on ne remet à zéro que ce qui a échoué.

export function emptyDashboardData(sections) {
  const data = {};
  for (const section of sections) {
    data[section.key] = section.empty();
  }
  return data;
}

export function splitDashboardResults(sections, settled) {
  const data = {};
  const failures = [];
  sections.forEach((section, index) => {
    const result = settled[index];
    if (result && result.status === 'fulfilled') {
      data[section.key] = section.read(result.value);
    } else {
      // Une entrée absente compte comme un échec : mieux vaut une section
      // vide et signalée qu'une valeur `undefined` rendue telle quelle.
      data[section.key] = section.empty();
      failures.push({ section, reason: result ? result.reason : undefined });
    }
  });
  return { data, failures };
}

// Tout est tombé : inutile d'énumérer les six sections, l'accueil est vide et
// cela se voit. Une panne partielle, elle, doit se nommer — lire des chiffres
// incomplets sans savoir lesquels manquent est pire que de les voir vides.
export function describeFailures(failures, total, message) {
  if (!failures.length) return null;
  if (failures.length >= total) return message;
  const labels = failures.map(({ section }) => section.label).join(', ');
  return `${message} Sections non chargées : ${labels}.`;
}
