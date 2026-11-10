/**
 * Fichiers du formulaire produit côté navigateur : mêmes règles que
 * koumi-pay/src/utils/videoPicker.js (le serveur revalide tout).
 */
export const MAX_PRODUCT_PHOTOS = 8;
export const MAX_VIDEO_DURATION_SECONDS = 60;
export const MAX_VIDEO_SIZE_BYTES = 50 * 1024 * 1024;
export const PRODUCT_VIDEO_EXTENSIONS = ['mp4', 'mov', 'm4v', 'avi'];

const VIDEO_LINK_HOSTS = {
  'youtube.com': 'youtube',
  'youtu.be': 'youtube',
  'youtube-nocookie.com': 'youtube',
  'tiktok.com': 'tiktok',
  'vm.tiktok.com': 'tiktok',
  'vt.tiktok.com': 'tiktok',
};

export function videoLinkProvider(url) {
  const match = /^https?:\/\/([^/?#]+)/i.exec(String(url || '').trim());
  if (!match) return null;
  let host = match[1].toLowerCase().split('@').pop().split(':')[0];
  for (const prefix of ['www.', 'm.', 'mobile.']) {
    if (host.startsWith(prefix)) host = host.slice(prefix.length);
  }
  if (VIDEO_LINK_HOSTS[host]) return VIDEO_LINK_HOSTS[host];
  const known = Object.keys(VIDEO_LINK_HOSTS).find((h) => host.endsWith(`.${h}`));
  return known ? VIDEO_LINK_HOSTS[known] : null;
}

export function isValidVideoUrl(url) {
  return ['youtube', 'tiktok'].includes(videoLinkProvider(url));
}

export function toDecimalString(value) {
  const n = Number(String(value).replace(',', '.'));
  return Number.isFinite(n) ? n.toFixed(2) : '0.00';
}

/**
 * Lit la durée d'une vidéo et en tire une miniature (image à 1 s).
 * Rejette avec un message en français si le fichier est refusé.
 * @param {File} file
 * @returns {Promise<{ file: File, durationSeconds: number, thumbnail: Blob|null, previewUrl: string }>}
 */
export function inspectVideoFile(file) {
  return new Promise((resolve, reject) => {
    const ext = String(file.name || '').split('.').pop().toLowerCase();
    if (!PRODUCT_VIDEO_EXTENSIONS.includes(ext)) {
      reject(new Error('Format refusé : MP4, MOV ou AVI uniquement.'));
      return;
    }
    if (file.size > MAX_VIDEO_SIZE_BYTES) {
      reject(new Error('Vidéo trop lourde : 50 Mo maximum.'));
      return;
    }
    const previewUrl = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    video.src = previewUrl;
    let duration = 0;
    const done = (thumbnail) => resolve({ file, durationSeconds: duration, thumbnail, previewUrl });
    video.onerror = () => {
      // Format que le navigateur ne lit pas (AVI…) : le serveur tranchera sur la durée.
      URL.revokeObjectURL(previewUrl);
      reject(new Error('Impossible de lire cette vidéo dans le navigateur. Essayez un MP4.'));
    };
    video.onloadedmetadata = () => {
      duration = Number(video.duration) || 0;
      if (duration > MAX_VIDEO_DURATION_SECONDS + 0.5) {
        URL.revokeObjectURL(previewUrl);
        reject(new Error(`Vidéo trop longue : ${MAX_VIDEO_DURATION_SECONDS} secondes maximum.`));
        return;
      }
      video.currentTime = Math.min(1, duration / 2);
    };
    video.onseeked = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = video.videoWidth || 640;
        canvas.height = video.videoHeight || 360;
        canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((blob) => done(blob), 'image/jpeg', 0.8);
      } catch {
        done(null);
      }
    };
  });
}
