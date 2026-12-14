/**
 * Dictée dans le navigateur — équivalent web de
 * koumi-pay/src/utils/speechDictation.js (module natif expo-speech-recognition).
 *
 * Le site s'appuie sur la Web Speech API (`SpeechRecognition`), présente dans
 * Chrome, Edge et Safari récents ; Firefox ne l'a pas. Sans elle, l'assistant
 * reste utilisable en **écrivant** la phrase : la compréhension et les calculs
 * sont les mêmes, seule la saisie change.
 *
 * Langue fixée sur `fr-FR`, comme sur le mobile.
 */
export const DICTATION_LANG = 'fr-FR';

function recognitionClass() {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

export function isDictationAvailable() {
  return Boolean(recognitionClass());
}

/** Message lisible pour une erreur du moteur ; `null` quand il n'y a rien à dire. */
export function dictationErrorMessage(code) {
  switch (code) {
    case 'aborted':
      return null;
    case 'no-speech':
      return "Je n'ai rien entendu. Réessayez en parlant plus près du micro, ou écrivez la phrase.";
    case 'audio-capture':
      return "Aucun micro n'a été trouvé. Branchez-en un, ou écrivez la phrase.";
    case 'not-allowed':
    case 'service-not-allowed':
      return "Le micro n'est pas autorisé pour ce site. Autorisez-le dans le navigateur, ou écrivez la phrase.";
    case 'network':
      return 'La dictée a besoin du réseau. Vérifiez la connexion, ou écrivez la phrase.';
    default:
      return "La dictée s'est interrompue. Réessayez, ou écrivez la phrase.";
  }
}

/**
 * Démarre une dictée. Rend une fonction d'arrêt, ou `null` si le navigateur
 * ne sait pas dicter.
 *
 * @param {{ onText: (text: string) => void, onEnd: () => void, onError: (code: string) => void }} handlers
 */
export function startDictation({ onText, onEnd, onError }) {
  const Recognition = recognitionClass();
  if (!Recognition) return null;
  const recognition = new Recognition();
  recognition.lang = DICTATION_LANG;
  recognition.continuous = true;
  recognition.interimResults = true;

  recognition.onresult = (event) => {
    // En mode continu, `event.results` porte toute la session : on la
    // recolle en entier, segments définitifs et provisoires compris.
    let text = '';
    for (let i = 0; i < event.results.length; i += 1) {
      text += `${event.results[i][0]?.transcript || ''} `;
    }
    onText(text.replace(/\s+/g, ' ').trim());
  };
  recognition.onerror = (event) => onError(event?.error || 'unknown');
  recognition.onend = () => onEnd();

  try {
    recognition.start();
  } catch {
    return null;
  }
  return {
    stop: () => recognition.stop(),
    abort: () => {
      recognition.onend = null;
      recognition.onerror = null;
      recognition.onresult = null;
      recognition.abort();
    },
  };
}
