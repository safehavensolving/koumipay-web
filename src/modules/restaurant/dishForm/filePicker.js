/** Sélection de fichiers par un `<input type="file">` caché (pas de caméra sur le web). */
import { createElement, useRef } from 'react';

export const IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp';
export function useFilePicker(onFiles, { accept, multiple = false }) {
  const ref = useRef(null);
  const input = createElement('input', {
    ref,
    type: 'file',
    accept,
    multiple,
    className: 'hidden',
    onChange: (e) => {
      const files = Array.from(e.target.files || []);
      e.target.value = '';
      if (files.length) onFiles(files);
    },
  });
  return [input, () => ref.current?.click()];
}
