/**
 * Bibliothèque de modèles — portage de koumi-pay/src/screens/DocumentTemplatesScreen.js.
 *
 * Seuls Élite, Pro, Classique et Signature sont proposés (Horizon, Nova,
 * Executive retirés : une sélection ancienne est ramenée à Élite par
 * `normalizeReceiptPrefs` puis réenregistrée au chargement).
 *
 * Les miniatures sont les rendus du serveur, même moteur que les vraies
 * factures : `GET /invoices/template-preview-image/` (A4) et
 * `GET /invoices/receipts/template-preview-image/` (reçus). Pas de
 * DocumentTemplatePreview.js côté client.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppButton, AppModal, AppToast, useToast } from '../../../components/ui';
import { Chip, ModulePage, PageHeader, Spinner } from '../../../components/layout/ModulePage';
import { binaryPaths } from '../api';
import {
  DOCUMENT_TEMPLATE_TYPE_CHOICES,
  getTemplatesForDocumentType,
  resolveTemplateColors,
} from '../lib/documentTemplates';
import {
  GENERAL_OBSERVATION_KEY,
  PAYMENT_DUE_OPTIONS,
  getGeneralObservation,
  loadReceiptPrefs,
  saveReceiptPrefs,
} from '../lib/documentPrefs';
import { fetchAuthBlob } from '../lib/binary';
import { receiptPaperWidth } from '../lib/invoicePdf';
import { AuthImage, FieldLabel, INPUT_CLASS } from '../components/common';
import { TemplateColorPicker } from '../components/TemplateColorPicker';

function TemplateCard({ template, active, accent, imagePath, onOpen, receipt }) {
  return (
    <div className="flex flex-col">
      <button
        type="button"
        onClick={onOpen}
        className={`relative rounded-2xl overflow-hidden bg-white border-2 transition cursor-pointer hover:shadow-lg ${
          active ? '' : 'border-border'
        }`}
        style={active ? { borderColor: accent } : undefined}
      >
        <AuthImage
          path={imagePath}
          alt={`Modèle ${template.label}`}
          className={receipt ? 'w-full h-auto max-h-[520px] object-contain object-top bg-white' : 'w-full aspect-[1/1.414] object-cover object-top'}
        />
        {active ? (
          <span
            className="absolute top-2 right-2 size-7 rounded-full flex items-center justify-center text-white text-sm"
            style={{ backgroundColor: accent }}
          >
            ✓
          </span>
        ) : null}
      </button>
      <div className="flex items-center gap-2 mt-2">
        <div className="flex-1 min-w-0">
          <p className="font-semibold text-navy truncate">{template.label}</p>
          {template.tagline ? <p className="text-xs text-muted truncate">{template.tagline}</p> : null}
        </div>
        {active ? (
          <span className="text-[11px] font-semibold text-white rounded-full px-2 py-0.5" style={{ backgroundColor: accent }}>
            Actif
          </span>
        ) : null}
      </div>
    </div>
  );
}

function DocumentTemplates({ shop }) {
  const shopId = shop.id;
  const { toast, showToast } = useToast();
  const [prefs, setPrefs] = useState(null);
  const [activeType, setActiveType] = useState('invoice');
  const [paperMm, setPaperMm] = useState(receiptPaperWidth());
  const [modalTemplate, setModalTemplate] = useState(null);
  const [draftColors, setDraftColors] = useState(null);
  const [draftTexts, setDraftTexts] = useState(null);
  const [previewObservation, setPreviewObservation] = useState('');
  const [openingPdf, setOpeningPdf] = useState(false);
  // Révision des miniatures : change avec la boutique (logo, signature) et à chaque enregistrement.
  const [thumbRev, setThumbRev] = useState(0);
  const shopRev = `${shop.updated_at || ''}_${thumbRev}`;

  const persist = useCallback(
    async (next) => {
      try {
        await saveReceiptPrefs(shopId, next);
        // Clé locale lue par la caisse (même nom que le mobile).
        const tplId = next?.templateSelections?.receipt;
        if (tplId) {
          try {
            window.localStorage.setItem('koumi:printer:receiptTemplate', tplId);
          } catch {
            // stockage indisponible
          }
        }
      } catch (e) {
        showToast({ message: e?.message || "Ce choix n'a pas pu être enregistré sur le serveur.", type: 'error' });
      }
    },
    [shopId, showToast]
  );

  useEffect(() => {
    let cancelled = false;
    loadReceiptPrefs(shopId).then((loaded) => {
      if (cancelled) return;
      setPrefs(loaded);
      // Réenregistre la sélection normalisée (un modèle retiré redevient Élite).
      persist(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, [shopId, persist]);

  // Ref miroir : l'enregistrement reste hors du setState (pas de double envoi en StrictMode).
  const prefsRef = useRef(null);
  prefsRef.current = prefs;
  const updatePrefs = useCallback(
    (updater) => {
      const next = typeof updater === 'function' ? updater(prefsRef.current) : updater;
      prefsRef.current = next;
      setPrefs(next);
      persist(next);
    },
    [persist]
  );

  const templates = useMemo(() => getTemplatesForDocumentType(activeType), [activeType]);

  // Observation temporisée : chaque frappe régénérerait un rendu serveur.
  const draftObservation = draftTexts?.observation;
  useEffect(() => {
    if (draftObservation === undefined) return undefined;
    const id = window.setTimeout(() => setPreviewObservation(draftObservation), 600);
    return () => window.clearTimeout(id);
  }, [draftObservation]);

  // Couleurs vives de l'aperçu, temporisées elles aussi.
  const [previewColors, setPreviewColors] = useState(null);
  useEffect(() => {
    if (!draftColors) return undefined;
    const id = window.setTimeout(() => setPreviewColors(draftColors), 400);
    return () => window.clearTimeout(id);
  }, [draftColors]);

  function openInvoiceTemplate(template, palette) {
    setPreviewObservation(getGeneralObservation(prefs || {}));
    // Sélection immédiate, comme le mobile.
    updatePrefs((prev) => ({
      ...prev,
      templateSelections: { ...(prev?.templateSelections || {}), invoice: template.id },
    }));
    setModalTemplate(template);
    const colors = { accent: palette.accent, accentSecondary: palette.accentSecondary };
    setDraftColors(colors);
    setPreviewColors(colors);
    setDraftTexts({
      sellerEmail: prefs?.sellerEmail || '',
      footerMessage: prefs?.footerMessage || '',
      paymentDueDays: prefs?.paymentDueDays || 'reception',
      observation: getGeneralObservation(prefs || {}),
    });
  }

  function closeModal() {
    setModalTemplate(null);
    setDraftColors(null);
    setPreviewColors(null);
    setDraftTexts(null);
  }

  function handleColorReset() {
    if (!modalTemplate) return;
    const def = resolveTemplateColors(modalTemplate.id, {
      ...(prefs || {}),
      templateCustomizations: { ...((prefs || {}).templateCustomizations || {}), [modalTemplate.id]: {} },
    });
    setDraftColors({ accent: def.accent, accentSecondary: def.accentSecondary });
  }

  function handleApply({ accent, accentSecondary }) {
    updatePrefs((prev) => ({
      ...prev,
      sellerEmail: draftTexts?.sellerEmail ?? prev?.sellerEmail ?? '',
      footerMessage: draftTexts?.footerMessage ?? prev?.footerMessage ?? '',
      paymentDueDays: draftTexts?.paymentDueDays ?? prev?.paymentDueDays ?? 'reception',
      // Observation générale : paramètre GLOBAL de la boutique, jamais par modèle.
      [GENERAL_OBSERVATION_KEY]: draftTexts?.observation ?? getGeneralObservation(prev || {}),
      templateSelections: { ...(prev?.templateSelections || {}), [activeType]: modalTemplate?.id },
      templateCustomizations: {
        ...(prev?.templateCustomizations || {}),
        ...(modalTemplate ? { [modalTemplate.id]: { accent, accentSecondary } } : {}),
      },
    }));
    // L'observation est commune : toutes les miniatures sont à refaire.
    setThumbRev((r) => r + 1);
    closeModal();
    showToast({ message: 'Modèle enregistré.', type: 'success' });
  }

  async function openFullPdf() {
    if (!modalTemplate || openingPdf) return;
    setOpeningPdf(true);
    // Onglet ouvert tout de suite (sinon bloqué comme popup après l'attente réseau).
    const tab = window.open('', '_blank');
    try {
      const blob = await fetchAuthBlob(
        binaryPaths.invoiceTemplatePdf({
          template: modalTemplate.variant || modalTemplate.id,
          accent: draftColors?.accent,
          accentSecondary: draftColors?.accentSecondary,
          observation: draftTexts?.observation ?? '',
        }),
        { accept: 'application/pdf' }
      );
      const url = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }));
      if (tab) tab.location.href = url;
      else window.open(url, '_blank');
    } catch (e) {
      tab?.close();
      showToast({ message: e?.message || "Impossible d'ouvrir l'aperçu PDF.", type: 'error' });
    } finally {
      setOpeningPdf(false);
    }
  }

  if (!prefs) return <Spinner />;

  return (
    <>
      <PageHeader
        title={activeType === 'receipt' ? 'Choisissez un modèle de reçu' : 'Choisissez un modèle de facture'}
        subtitle="Sélectionnez un modèle qui reflète votre identité professionnelle"
        backTo="/account/documents"
      />

      <div className="flex flex-wrap items-center gap-2 mb-4">
        {DOCUMENT_TEMPLATE_TYPE_CHOICES.map((choice) => (
          <Chip key={choice.value} active={activeType === choice.value} onClick={() => setActiveType(choice.value)}>
            {choice.value === 'invoice' ? '📄' : '🧾'} {choice.label}
          </Chip>
        ))}
        {activeType === 'invoice' ? (
          <span className="text-xs text-warning-text bg-warning-bg rounded-full px-2.5 py-1 ml-auto">
            ★ {templates.length} modèles disponibles · Format A4
          </span>
        ) : (
          <span className="flex items-center gap-1 ml-auto text-xs text-muted">
            Papier :
            {['58', '80'].map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setPaperMm(w)}
                className={`rounded-full px-2 py-0.5 border cursor-pointer ${
                  paperMm === w ? 'border-emerald text-emerald bg-success-bg' : 'border-border'
                }`}
              >
                {w} mm
              </button>
            ))}
          </span>
        )}
      </div>

      <div className={`grid gap-4 ${activeType === 'receipt' ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4' : 'grid-cols-2 lg:grid-cols-4'}`}>
        {templates.map((template) => {
          const palette = resolveTemplateColors(template.id, prefs);
          const active = prefs?.templateSelections?.[activeType] === template.id;
          if (template.documentType === 'invoice') {
            return (
              <TemplateCard
                key={template.id}
                template={template}
                active={active}
                accent={palette.accent}
                imagePath={binaryPaths.invoiceTemplatePng({
                  template: template.variant || template.id,
                  accent: palette.accent,
                  accentSecondary: palette.accentSecondary,
                  rev: shopRev,
                })}
                onOpen={() => openInvoiceTemplate(template, palette)}
              />
            );
          }
          return (
            <TemplateCard
              key={template.id}
              template={template}
              active={active}
              receipt
              accent="#16a34a"
              imagePath={binaryPaths.receiptTemplatePng({
                template: template.variant || template.id,
                paperWidth: paperMm,
                rev: shopRev,
              })}
              onOpen={() =>
                updatePrefs((prev) => ({
                  ...prev,
                  templateSelections: { ...(prev?.templateSelections || {}), receipt: template.id },
                }))
              }
            />
          );
        })}
      </div>

      <AppModal
        visible={Boolean(modalTemplate)}
        onClose={closeModal}
        title={modalTemplate?.label || ''}
        scrollable
        className="sm:max-w-3xl!"
      >
        {modalTemplate ? (
          <div className="grid md:grid-cols-2 gap-4">
            <div className="flex flex-col gap-3 min-w-0">
              <p className="text-sm font-semibold text-navy">En-tête</p>
              <div>
                <FieldLabel>Email</FieldLabel>
                <input
                  type="email"
                  className={INPUT_CLASS}
                  value={draftTexts?.sellerEmail ?? ''}
                  onChange={(e) => setDraftTexts((p) => ({ ...p, sellerEmail: e.target.value }))}
                  placeholder="Ex : contact@monentreprise.com"
                />
              </div>
              <div>
                <FieldLabel>Échéance de paiement</FieldLabel>
                <div className="flex flex-wrap gap-2">
                  {PAYMENT_DUE_OPTIONS.map((opt) => (
                    <Chip
                      key={opt.value}
                      active={(draftTexts?.paymentDueDays ?? 'reception') === opt.value}
                      onClick={() => setDraftTexts((p) => ({ ...p, paymentDueDays: opt.value }))}
                    >
                      {opt.label}
                    </Chip>
                  ))}
                </div>
              </div>
              <div>
                <p className="text-sm font-semibold text-navy">Pied de page (texte légal)</p>
                <p className="text-xs text-muted mb-1.5">Capital social, NIF, TVA, RCCM, email…</p>
                <textarea
                  className={`${INPUT_CLASS} min-h-20`}
                  value={draftTexts?.footerMessage ?? ''}
                  onChange={(e) => setDraftTexts((p) => ({ ...p, footerMessage: e.target.value }))}
                  placeholder="Ex : Au capital de 10 000 000 GNF · NIF : 256471269 · RCCM/GN.TCC.2019"
                />
              </div>
              <div>
                <p className="text-xs text-muted mb-1.5">
                  Texte libre affiché sur la facture (conditions, délais…). Laissez vide pour masquer.
                </p>
                <textarea
                  className={`${INPUT_CLASS} min-h-24`}
                  value={draftTexts?.observation ?? ''}
                  onChange={(e) => setDraftTexts((p) => ({ ...p, observation: e.target.value }))}
                  placeholder="Ex : Livraison sous 5 jours ouvrables. Tout retard de paiement entraîne des pénalités."
                />
              </div>
              <TemplateColorPicker
                colorA={draftColors?.accent}
                colorB={draftColors?.accentSecondary}
                onChange={setDraftColors}
                onReset={handleColorReset}
                onApply={handleApply}
              />
            </div>
            <div className="min-w-0">
              <div className="rounded-xl overflow-hidden border border-border bg-white">
                <AuthImage
                  path={binaryPaths.invoiceTemplatePng({
                    template: modalTemplate.variant || modalTemplate.id,
                    accent: previewColors?.accent,
                    accentSecondary: previewColors?.accentSecondary,
                    observation: previewObservation,
                    rev: shopRev,
                  })}
                  alt={`Aperçu ${modalTemplate.label}`}
                  className="w-full aspect-[1/1.414] object-contain bg-white"
                />
              </div>
              <AppButton
                label="Ouvrir l'aperçu PDF"
                variant="ghost"
                size="sm"
                className="w-full mt-2"
                loading={openingPdf}
                onPress={openFullPdf}
              />
            </div>
          </div>
        ) : null}
      </AppModal>
      <AppToast {...toast} />
    </>
  );
}

export function DocumentTemplatesPage() {
  return <ModulePage wide>{(shop) => <DocumentTemplates shop={shop} />}</ModulePage>;
}
