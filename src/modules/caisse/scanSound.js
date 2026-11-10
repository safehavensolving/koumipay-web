/**
 * Bip de la caisse (pendant web de koumi-pay/src/utils/scanSound.js) :
 * succès = note courte et haute (2 kHz, 70 ms) ; erreur = deux notes basses
 * descendantes (440 → 330 Hz). Générés en Web Audio, sans fichier. Rien ici
 * ne doit pouvoir faire échouer une vente : tout est protégé.
 */
let ctx = null;

function audio() {
  try {
    if (!ctx) {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return null;
      ctx = new Ctor();
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  } catch {
    return null;
  }
}

function tone(c, freq, start, duration, gain = 0.12) {
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = 'square';
  osc.frequency.value = freq;
  g.gain.setValueAtTime(gain, c.currentTime + start);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + start + duration);
  osc.connect(g).connect(c.destination);
  osc.start(c.currentTime + start);
  osc.stop(c.currentTime + start + duration + 0.01);
}

/** À appeler à l'ouverture du sélecteur (un geste utilisateur débloque l'audio). */
export function primeScanSounds() {
  audio();
}

export function playScanOk() {
  try {
    const c = audio();
    if (c) tone(c, 2000, 0, 0.07);
  } catch {
    // silencieux
  }
}

export function playScanError() {
  try {
    const c = audio();
    if (!c) return;
    tone(c, 440, 0, 0.11);
    tone(c, 330, 0.14, 0.115);
  } catch {
    // silencieux
  }
}
