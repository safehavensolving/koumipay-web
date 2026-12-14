/**
 * Scanner caméra réutilisable — portage web de koumi-pay
 * `src/components/CodeScannerModal.js` (QR + codes-barres, lecture en série).
 *
 *   <CodeScannerModal
 *     visible title subtitle hint
 *     onScanned={(code) => …}   // appelé une fois par lecture (anti-rebond 1,2 s)
 *     onClose={() => …}
 *     footer={<…/>}             // contenu optionnel en bas (dernier produit, compteur…)
 *     paused                    // suspend la lecture (traitement en cours)
 *   />
 *
 * Lecture par l'API `BarcodeDetector` du navigateur quand elle existe
 * (Chrome / Edge sur Android, macOS, ChromeOS) ; sinon par la bibliothèque
 * zxing, chargée seulement à l'ouverture du scanner (Safari, Firefox,
 * Windows). La douchette et la saisie du code restent disponibles partout.
 */
import { useEffect, useRef, useState } from 'react';

const WANTED_FORMATS = [
  'qr_code', 'ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'codabar', 'pdf417', 'data_matrix', 'itf',
];
const SCAN_COOLDOWN_MS = 1200;

/** Vrai si l'appareil peut filmer (le décodage marche alors partout). */
export function isCameraScanSupported() {
  return typeof window !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);
}

/** Détecteur commun : `detect(video)` → texte du code lu, ou null. */
async function createDetector() {
  if ('BarcodeDetector' in window) {
    try {
      const native = await createNativeDetector();
      return {
        async detect(video) {
          const codes = await native.detect(video);
          return codes?.[0]?.rawValue || null;
        },
      };
    } catch {
      // détecteur natif inutilisable : zxing
    }
  }
  return createZxingDetector();
}

async function createZxingDetector() {
  const [{ BrowserMultiFormatReader }, { DecodeHintType }] = await Promise.all([
    import('@zxing/browser'),
    import('@zxing/library'),
  ]);
  const hints = new Map([[DecodeHintType.TRY_HARDER, true]]);
  const reader = new BrowserMultiFormatReader(hints);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  return {
    async detect(video) {
      const w = video.videoWidth;
      const h = video.videoHeight;
      if (!w || !h) return null;
      // Image réduite à 800 px de large : décodage plus rapide, codes lisibles.
      const scale = Math.min(1, 800 / w);
      canvas.width = Math.round(w * scale);
      canvas.height = Math.round(h * scale);
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      try {
        return reader.decodeFromCanvas(canvas)?.getText() || null;
      } catch {
        return null; // aucun code dans cette image
      }
    },
  };
}

async function createNativeDetector() {
  // eslint-disable-next-line no-undef
  const Detector = window.BarcodeDetector;
  let formats = WANTED_FORMATS;
  try {
    const supported = await Detector.getSupportedFormats();
    formats = WANTED_FORMATS.filter((f) => supported.includes(f));
  } catch {
    // liste indisponible : on tente avec tous les formats voulus
  }
  // Chrome sous Windows expose l'API sans aucun format lisible : zxing prend le relais.
  if (!formats.length) throw new Error('BarcodeDetector sans format');
  return new Detector({ formats });
}

export function CodeScannerModal({
  visible,
  title = 'Scanner',
  subtitle = '',
  hint = 'Placez le code dans le cadre',
  onScanned,
  onClose,
  footer = null,
  paused = false,
}) {
  const videoRef = useRef(null);
  const [lastCode, setLastCode] = useState('');
  const [error, setError] = useState('');
  const [starting, setStarting] = useState(true);
  const cooldown = useRef(false);
  const pausedRef = useRef(paused);
  const onScannedRef = useRef(onScanned);
  pausedRef.current = paused;
  onScannedRef.current = onScanned;

  useEffect(() => {
    if (!visible) {
      setLastCode('');
      setError('');
      cooldown.current = false;
      return undefined;
    }
    if (!isCameraScanSupported()) {
      setStarting(false);
      setError(
        "Ce navigateur n'a pas accès à la caméra (le site doit être ouvert en https). Utilisez une douchette : elle tape le code directement dans l'écran.",
      );
      return undefined;
    }
    let stream = null;
    let timer = null;
    let stopped = false;
    setStarting(true);
    setError('');

    (async () => {
      try {
        const detector = await createDetector();
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
        if (stopped) return;
        const video = videoRef.current;
        video.srcObject = stream;
        await video.play();
        setStarting(false);
        const tick = async () => {
          if (stopped) return;
          if (!pausedRef.current && !cooldown.current && video.readyState >= 2) {
            try {
              const value = await detector.detect(video);
              if (value && !stopped) {
                cooldown.current = true;
                setLastCode(String(value));
                onScannedRef.current?.(String(value));
                window.setTimeout(() => {
                  cooldown.current = false;
                }, SCAN_COOLDOWN_MS);
              }
            } catch {
              // image pas encore prête : nouvel essai au tour suivant
            }
          }
          timer = window.setTimeout(tick, 200);
        };
        tick();
      } catch (e) {
        setStarting(false);
        setError(
          e?.name === 'NotAllowedError'
            ? "L'accès à la caméra a été refusé. Autorisez-le dans les réglages du navigateur, ou utilisez la douchette."
            : e?.name === 'NotFoundError'
              ? 'Aucune caméra détectée sur cet appareil. Utilisez la douchette ou saisissez le code.'
              : "La caméra n'a pas pu démarrer. Utilisez la douchette ou saisissez le code.",
        );
      }
    })();

    return () => {
      stopped = true;
      if (timer) window.clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [visible]);

  useEffect(() => {
    if (!visible) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [visible, onClose]);

  if (!visible) return null;

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-black">
      <div className="flex items-center gap-3 bg-navy px-4 py-3">
        <button
          type="button"
          onClick={onClose}
          aria-label="Fermer le scanner"
          className="size-9 rounded-full bg-white/10 text-white flex items-center justify-center cursor-pointer hover:bg-white/20"
        >
          ←
        </button>
        <div className="flex-1 min-w-0">
          <p className="text-white font-semibold truncate">{title}</p>
          {subtitle ? <p className="text-white/70 text-xs truncate">{subtitle}</p> : null}
        </div>
      </div>

      <div className="relative flex-1 flex items-center justify-center overflow-hidden">
        {error ? (
          <div className="max-w-sm mx-4 bg-white rounded-2xl p-6 text-center">
            <div className="text-3xl mb-2">📷</div>
            <p className="font-semibold text-navy">Scanner un code</p>
            <p className="text-sm text-muted mt-1">{error}</p>
            <button
              type="button"
              onClick={onClose}
              className="mt-4 w-full rounded-xl bg-emerald text-white py-2.5 text-sm font-semibold cursor-pointer"
            >
              Fermer
            </button>
          </div>
        ) : (
          <>
            <video ref={videoRef} className="absolute inset-0 w-full h-full object-cover" muted playsInline />
            <div className="relative flex flex-col items-center pointer-events-none">
              <div className="w-64 h-64 max-w-[70vw] max-h-[70vw] rounded-3xl border-4 border-white/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
              <p className="mt-4 rounded-full bg-black/60 px-4 py-1.5 text-sm text-white text-center max-w-[85vw] truncate">
                {starting ? 'Démarrage de la caméra…' : lastCode || hint}
              </p>
            </div>
          </>
        )}
      </div>

      {footer ? <div className="bg-white px-4 py-3">{footer}</div> : null}
    </div>
  );
}
