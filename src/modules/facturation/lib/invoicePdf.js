/**
 * Rendus serveur d'un document — portage web de koumi-pay/src/utils/invoicePdf.js
 * et receiptPreview.js. Le serveur est le seul rendu : on ne reconstruit
 * jamais une facture ou un reçu côté client.
 *
 * Cache : un proforma transformé en facture garde son identifiant. La révision
 * du document (`document_updated_at` de `/pdf/meta/`) part donc en query string
 * de l'URL du PDF : l'URL change dès que le document change, le cache HTTP du
 * navigateur (`Cache-Control: private, max-age=300`) ne sert jamais l'ancien rendu.
 * Serveur antérieur sans ce champ : repli sur `pdf_updated_at`.
 */
import { binaryPaths, getInvoicePdfMeta } from '../api';
import { fetchAuthBlob, safeFileName, saveBlobAs } from './binary';

export async function loadInvoicePdf(invoiceId) {
  const json = await getInvoicePdfMeta(invoiceId);
  const meta = json?.data ?? json ?? {};
  const rev = meta.document_updated_at || meta.pdf_updated_at || meta.render_version || '';
  const blob = await fetchAuthBlob(binaryPaths.invoicePdf(invoiceId, rev), { accept: 'application/pdf' });
  const pdf = blob.type === 'application/pdf' ? blob : new Blob([blob], { type: 'application/pdf' });
  return { blob: pdf, meta, pageCount: meta.page_count ?? 1, revision: rev };
}

/** Largeur papier des reçus : même clé que l'imprimante caisse du mobile. */
export function receiptPaperWidth() {
  try {
    const raw = window.localStorage.getItem('koumi:printer:paperWidth');
    return raw && raw.replace('mm', '') === '80' ? '80' : '58';
  } catch {
    return '58';
  }
}

export function receiptCacheTag(doc) {
  return `${doc?.updated_at || ''}_${doc?.status || ''}_${doc?.paid_amount || ''}_${doc?.remaining_amount || ''}`;
}

export async function loadReceiptPng(doc) {
  const blob = await fetchAuthBlob(
    binaryPaths.receiptPng(doc.id, { paperWidth: receiptPaperWidth(), rev: receiptCacheTag(doc) }),
    { accept: 'image/png' }
  );
  return blob.type.startsWith('image/') ? blob : new Blob([blob], { type: 'image/png' });
}

/** Rendu du document : PNG pour un reçu thermique, PDF A4 sinon. */
export async function loadDocumentRender(doc) {
  if (doc?.document_type === 'receipt') {
    const blob = await loadReceiptPng(doc);
    return { blob, kind: 'png', ext: 'png' };
  }
  const { blob, pageCount } = await loadInvoicePdf(doc.id);
  return { blob, kind: 'pdf', ext: 'pdf', pageCount };
}

/**
 * Impression via une iframe cachée (le dialogue du navigateur). Pour un reçu,
 * l'image est mise en page à sa largeur réelle (58 / 80 mm).
 */
export function printBlob(blob, { kind = 'pdf', paperWidth = '58' } = {}) {
  const url = URL.createObjectURL(blob);
  const iframe = document.createElement('iframe');
  iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  const cleanup = () =>
    window.setTimeout(() => {
      iframe.remove();
      URL.revokeObjectURL(url);
    }, 60_000);
  if (kind === 'png') {
    iframe.srcdoc = `<!doctype html><html><head><style>@page{margin:0}body{margin:0}img{width:${paperWidth}mm;display:block}</style></head><body><img src="${url}"></body></html>`;
  } else {
    iframe.src = url;
  }
  iframe.onload = () => {
    try {
      const w = iframe.contentWindow;
      const go = () => {
        w.focus();
        w.print();
      };
      if (kind === 'png') {
        const img = iframe.contentDocument?.querySelector('img');
        if (img && !img.complete) img.onload = go;
        else go();
      } else {
        // Laisse le visualiseur PDF du navigateur finir de charger.
        window.setTimeout(go, 300);
      }
    } catch {
      // Certains navigateurs (Firefox avec pdf.js) refusent : ouvrir dans un onglet.
      window.open(url, '_blank', 'noopener');
    }
    cleanup();
  };
  document.body.appendChild(iframe);
}

/** Partage natif du fichier si le navigateur sait le faire, sinon téléchargement. */
export async function shareOrDownload(blob, filename, title) {
  const type = blob.type || 'application/octet-stream';
  try {
    const file = new File([blob], filename, { type });
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title });
      return 'shared';
    }
  } catch (e) {
    if (e?.name === 'AbortError') return 'cancelled';
  }
  saveBlobAs(blob, filename);
  return 'downloaded';
}

export { safeFileName, saveBlobAs };
