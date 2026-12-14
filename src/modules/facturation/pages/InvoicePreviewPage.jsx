/**
 * Aperçu d'un document — portage web de koumi-pay/src/screens/InvoicePreviewScreen.js.
 *
 * Le mobile embarque PDF.js (Android) ; ici le PDF servi par le serveur
 * (`GET /invoices/<id>/pdf/meta/` puis `…/pdf/download/?rev=<document_updated_at>`)
 * est affiché tel quel par le visualiseur du navigateur dans un <iframe>, avec
 * téléchargement, impression et ouverture dans un nouvel onglet. Un reçu
 * thermique montre son aperçu PNG serveur (`…/receipt/preview-image/`) et
 * s'imprime en Bluetooth (ESC/POS) quand l'imprimante Caisse est connectée.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AppButton, AppModal, AppToast, useToast } from '../../../components/ui';
import { usePrinter } from '../../printer/PrinterContext';
import { loadPrinterPrefs, printInvoiceDoc } from '../../printer/thermalPrinter';
import { ModulePage, PageHeader, Spinner } from '../../../components/layout/ModulePage';
import { getInvoice } from '../api';
import { documentTypeLabel } from '../lib/documents';
import { loadDocumentRender, printBlob, receiptPaperWidth, safeFileName, saveBlobAs } from '../lib/invoicePdf';

function InvoicePreview({ invoiceId }) {
  const { toast, showToast } = useToast();
  const [doc, setDoc] = useState(null);
  const [render, setRender] = useState(null); // { blob, url, kind, ext, pageCount }
  const [loadState, setLoadState] = useState('loading');
  const [errorMsg, setErrorMsg] = useState('');
  const urlRef = useRef('');
  const navigate = useNavigate();
  const { isReady: printerReady, print: printerPrint } = usePrinter();
  const [printerDialog, setPrinterDialog] = useState(false);
  const [printing, setPrinting] = useState(false);

  const load = useCallback(async () => {
    setLoadState('loading');
    setErrorMsg('');
    try {
      // Toujours relire le document : son type ou son numéro a pu changer
      // (proforma transformé) et la révision du PDF en dépend.
      const json = await getInvoice(invoiceId);
      const fresh = json?.data ?? json;
      setDoc(fresh);
      const r = await loadDocumentRender(fresh);
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      const url = URL.createObjectURL(r.blob);
      urlRef.current = url;
      setRender({ ...r, url });
      setLoadState('ready');
    } catch (e) {
      setLoadState('error');
      setErrorMsg(e?.message || 'Impossible de charger ce document. Veuillez réessayer.');
    }
  }, [invoiceId]);

  useEffect(() => {
    load();
    return () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      urlRef.current = '';
    };
  }, [load]);

  const isReceipt = doc?.document_type === 'receipt';
  const fileName = safeFileName(doc?.number || invoiceId, render?.ext || 'pdf');

  const printWithBrowser = () => printBlob(render.blob, { kind: render.kind, paperWidth: receiptPaperWidth() });

  // koumi-pay InvoicePreviewScreen.handlePrint : reçu → imprimante thermique.
  const handlePrint = async () => {
    if (!isReceipt) {
      printWithBrowser();
      return;
    }
    if (!printerReady) {
      setPrinterDialog(true);
      return;
    }
    setPrinting(true);
    try {
      const prefs = loadPrinterPrefs(doc?.shop_id);
      const result = await printInvoiceDoc(doc, { print: printerPrint, paperWidth: prefs.paperWidth, charset: prefs.charset });
      if (!result?.ok) showToast({ message: result?.error || "Erreur lors de l'envoi à l'imprimante.", type: 'error' });
    } finally {
      setPrinting(false);
    }
  };

  const actions =
    loadState === 'ready' && render ? (
      <>
        <AppButton
          label="Télécharger"
          variant="secondary"
          size="sm"
          onPress={() => {
            saveBlobAs(render.blob, fileName);
            showToast({ message: 'Document téléchargé.', type: 'success' });
          }}
        />
        <AppButton label={printing ? 'Impression…' : 'Imprimer'} size="sm" disabled={printing} onPress={handlePrint} />
        <a
          href={render.url}
          target="_blank"
          rel="noopener noreferrer"
          className="py-2 px-3.5 text-[13px] rounded-[10px] border border-border text-muted hover:bg-light-gray font-medium"
        >
          Nouvel onglet ↗
        </a>
      </>
    ) : null;

  return (
    <>
      <PageHeader
        title={doc?.number || 'Aperçu'}
        subtitle={
          doc
            ? `${documentTypeLabel(doc)}${render?.kind === 'pdf' && render.pageCount ? ` · ${render.pageCount} page${render.pageCount > 1 ? 's' : ''}` : ''}`
            : ''
        }
        backTo={`/facturation/${invoiceId}`}
        actions={actions}
      />

      {loadState === 'loading' ? (
        <div className="bg-white border border-border rounded-2xl p-8 text-center">
          <Spinner />
          <p className="text-sm text-muted">{isReceipt ? "Génération de l'aperçu reçu…" : 'Chargement du PDF…'}</p>
        </div>
      ) : loadState === 'error' ? (
        <div className="bg-white border border-border rounded-2xl p-8 text-center">
          <p className="text-3xl">⚠️</p>
          <p className="font-semibold text-navy mt-2">Impossible d'afficher l'aperçu</p>
          <p className="text-sm text-muted mt-1 whitespace-pre-line">{errorMsg}</p>
          <div className="mt-4 flex justify-center">
            <AppButton label="Réessayer" variant="secondary" size="sm" onPress={load} />
          </div>
        </div>
      ) : render?.kind === 'png' ? (
        <div className="bg-neutral-bg rounded-2xl p-4 flex justify-center">
          <img src={render.url} alt={`Reçu ${doc?.number || ''}`} className="w-full max-w-[380px] h-auto bg-white shadow" />
        </div>
      ) : render ? (
        <div className="bg-neutral-bg rounded-2xl overflow-hidden border border-border">
          <iframe
            key={render.url}
            title={`Aperçu ${doc?.number || ''}`}
            src={render.url}
            className="w-full h-[75vh] min-h-[480px] bg-white"
          />
          <p className="text-xs text-muted text-center py-2 px-3 sm:hidden">
            Si l'aperçu ne s'affiche pas sur ce téléphone, utilisez « Nouvel onglet » ou « Télécharger ».
          </p>
        </div>
      ) : null}
      <AppModal visible={printerDialog} onClose={() => setPrinterDialog(false)} title="Imprimante thermique requise">
        <p className="text-sm text-muted whitespace-pre-line">
          {'Ce reçu est conçu pour une imprimante thermique 58mm/80mm.\n\nConnectez votre imprimante dans les Paramètres.'}
        </p>
        <div className="flex flex-wrap gap-2 mt-5">
          <AppButton label="Annuler" variant="ghost" className="flex-1" onPress={() => setPrinterDialog(false)} />
          <AppButton label="Paramètres" className="flex-1" onPress={() => navigate('/account/imprimantes')} />
          <AppButton
            label="Imprimer via le navigateur"
            variant="secondary"
            className="w-full"
            onPress={() => {
              setPrinterDialog(false);
              printWithBrowser();
            }}
          />
        </div>
      </AppModal>
      <AppToast {...toast} />
    </>
  );
}

export function InvoicePreviewPage() {
  const { invoiceId } = useParams();
  return <ModulePage wide>{() => <InvoicePreview key={invoiceId} invoiceId={invoiceId} />}</ModulePage>;
}
