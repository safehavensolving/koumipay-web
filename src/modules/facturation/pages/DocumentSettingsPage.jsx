/**
 * Personnaliser les documents — portage de koumi-pay/src/screens/DocumentSettingsScreen.js.
 * Modèles (lien vers la bibliothèque), logo et nom affiché, cachet & signature,
 * notifications SMS de la boutique.
 *
 * Sur le web, une image choisie part directement au serveur (`PATCH /shops/<id>/`
 * multipart) : il n'y a jamais d'image « locale en attente », donc pas de
 * bouton « Synchroniser avec le serveur ».
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AppToast, useToast } from '../../../components/ui';
import { ModulePage, PageHeader, Spinner } from '../../../components/layout/ModulePage';
import { resolveApiAssetUrl } from '../../../api/client';
import { getShopSmsSettings, patchShop, patchShopSmsSettings } from '../api';
import { DEFAULT_RECEIPT_PREFS, loadReceiptPrefs, saveReceiptPrefs } from '../lib/documentPrefs';
import { getDocumentTemplateById } from '../lib/documentTemplates';
import { INPUT_CLASS } from '../components/common';

const DEFAULT_SMS_PREFS = {
  notify_on_creation: false,
  notify_on_settlement: false,
  extra_message: '',
  facebook: '',
  whatsapp: '',
  instagram: '',
  tiktok: '',
  website: '',
};
const SMS_EXTRA_MESSAGE_MAX = 100;
const SOCIAL_FIELDS = [
  { key: 'facebook', label: 'Facebook', placeholder: 'facebook.com/monshop ou monshop' },
  { key: 'whatsapp', label: 'WhatsApp', placeholder: 'wa.me/224620000000' },
  { key: 'instagram', label: 'Instagram', placeholder: 'instagram.com/monshop ou monshop' },
  { key: 'tiktok', label: 'TikTok', placeholder: 'tiktok.com/@monshop ou @monshop' },
  { key: 'website', label: 'Site web', placeholder: 'www.monshop.gn' },
];

function SectionHeader({ title, subtitle }) {
  return (
    <div className="mt-6 mb-2">
      <p className="text-[11px] font-semibold text-muted uppercase tracking-wider">{title}</p>
      {subtitle ? <p className="text-xs text-muted mt-1">{subtitle}</p> : null}
    </div>
  );
}

function ToggleRow({ icon, title, subtitle, value, onChange, disabled }) {
  return (
    <label className="flex items-center gap-3 py-2 cursor-pointer">
      <span className="size-9 rounded-xl bg-success-bg flex items-center justify-center flex-shrink-0">{icon}</span>
      <span className="flex-1 min-w-0">
        <span className="block text-sm font-semibold text-navy">{title}</span>
        {subtitle ? <span className="block text-xs text-muted">{subtitle}</span> : null}
      </span>
      <input
        type="checkbox"
        role="switch"
        checked={Boolean(value)}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="size-5 accent-emerald cursor-pointer"
      />
    </label>
  );
}

function ImageBlock({ title, emptyIcon, uri, filledText, emptyText, pickLabel, busy, onPick, onRemove }) {
  const inputRef = useRef(null);
  return (
    <div className="rounded-xl border border-border p-3 mt-2">
      <div className="flex items-center gap-3">
        <div className="size-16 rounded-xl bg-light-gray border border-border flex items-center justify-center overflow-hidden flex-shrink-0">
          {uri ? <img src={uri} alt={title} className="w-full h-full object-contain" /> : <span className="text-2xl">{emptyIcon}</span>}
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-navy">{title}</p>
          <p className="text-xs text-muted">{uri ? filledText : emptyText}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 mt-3">
        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) onPick(file);
          }}
        />
        <button
          type="button"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
          className="rounded-xl border border-border px-3 py-2 text-sm font-semibold text-navy hover:bg-light-gray cursor-pointer disabled:opacity-50"
        >
          {busy ? 'Envoi…' : `🖼️ ${pickLabel}`}
        </button>
        {uri ? (
          <button
            type="button"
            onClick={onRemove}
            className="rounded-xl border border-danger-border px-3 py-2 text-sm font-semibold text-danger hover:bg-danger-bg-soft cursor-pointer"
          >
            🗑️ Retirer
          </button>
        ) : null}
      </div>
    </div>
  );
}

function DocumentSettings({ shop }) {
  const shopId = shop.id;
  const { toast, showToast } = useToast();
  const [prefs, setPrefs] = useState(DEFAULT_RECEIPT_PREFS);
  const [hydrated, setHydrated] = useState(false);
  const [uploading, setUploading] = useState(null); // 'logo' | 'signature'
  const [smsPrefs, setSmsPrefs] = useState(DEFAULT_SMS_PREFS);
  const [savingSmsField, setSavingSmsField] = useState(null);
  const smsPrefsRef = useRef(smsPrefs);
  useEffect(() => {
    smsPrefsRef.current = smsPrefs;
  }, [smsPrefs]);

  useEffect(() => {
    let cancelled = false;
    loadReceiptPrefs(shopId)
      .then((loaded) => !cancelled && setPrefs((prev) => ({ ...prev, ...loaded, fallbackShopName: shop.name || '' })))
      .finally(() => !cancelled && setHydrated(true));
    getShopSmsSettings(shopId)
      .then((res) => {
        const data = res?.data ?? res;
        if (!cancelled && data && typeof data === 'object') setSmsPrefs((prev) => ({ ...prev, ...data }));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [shopId, shop.name]);

  // Enregistrement automatique, temporisé (le nom affiché se tape lettre par lettre).
  const skipFirstSave = useRef(true);
  useEffect(() => {
    if (!hydrated) return undefined;
    if (skipFirstSave.current) {
      skipFirstSave.current = false;
      return undefined;
    }
    const id = window.setTimeout(() => {
      saveReceiptPrefs(shopId, prefs)
        .then(() => {
          const tplId = prefs?.templateSelections?.receipt || (prefs?.showLogo ? 'receipt-avec-logo' : 'receipt-sans-logo');
          try {
            window.localStorage.setItem('koumi:printer:receiptTemplate', tplId);
          } catch {
            // stockage indisponible
          }
        })
        .catch(() => showToast({ message: "Cette modification n'a pas pu être enregistrée. Vérifiez votre connexion.", type: 'error' }));
    }, 600);
    return () => window.clearTimeout(id);
  }, [hydrated, prefs, shopId, showToast]);

  const templateSummary = useMemo(() => {
    const invoiceTemplate = getDocumentTemplateById(prefs.templateSelections?.invoice);
    const receiptTemplate = getDocumentTemplateById(prefs.templateSelections?.receipt);
    return `Factures : ${invoiceTemplate?.label || 'Élite'} • Reçus : ${receiptTemplate?.label || 'Non défini'}`;
  }, [prefs.templateSelections]);

  const uploadImage = useCallback(
    async (kind, file) => {
      setUploading(kind);
      try {
        const fd = new FormData();
        fd.append(kind, file, file.name);
        const json = await patchShop(shopId, fd);
        const updated = json?.data ?? json;
        const url = resolveApiAssetUrl(updated?.[kind]) || URL.createObjectURL(file);
        setPrefs((prev) =>
          kind === 'logo'
            ? { ...prev, logoUri: url, showLogo: true }
            : { ...prev, signatureUri: url, showSignatureStamp: true }
        );
        showToast({
          message:
            kind === 'logo'
              ? 'Logo enregistré : il apparaîtra sur vos documents et le lien public de vos factures.'
              : 'Cachet et signature enregistrés.',
          type: 'success',
        });
      } catch (e) {
        showToast({ message: e?.message || "Impossible d'enregistrer l'image sélectionnée.", type: 'error' });
      } finally {
        setUploading(null);
      }
    },
    [shopId, showToast]
  );

  const toggleSmsPref = useCallback(
    async (key, value) => {
      setSmsPrefs((prev) => ({ ...prev, [key]: value }));
      setSavingSmsField(key);
      try {
        await patchShopSmsSettings(shopId, { [key]: value });
      } catch {
        setSmsPrefs((prev) => ({ ...prev, [key]: !value }));
        showToast({ message: "Cette modification n'a pas pu être enregistrée. Vérifiez votre connexion.", type: 'error' });
      } finally {
        setSavingSmsField(null);
      }
    },
    [shopId, showToast]
  );

  const commitSmsField = useCallback(
    async (key) => {
      setSavingSmsField(key);
      try {
        await patchShopSmsSettings(shopId, { [key]: smsPrefsRef.current[key] });
      } catch {
        showToast({ message: "Cette modification n'a pas pu être synchronisée. Vérifiez votre connexion.", type: 'error' });
      } finally {
        setSavingSmsField(null);
      }
    },
    [shopId, showToast]
  );

  if (!hydrated) return <Spinner />;

  const card = 'bg-white border border-border rounded-2xl p-4';

  return (
    <>
      <PageHeader title="Personnalisation des documents" subtitle="Factures, reçus et proformas" backTo="/account" />

      <div className="grid lg:grid-cols-2 gap-x-6">
        <div>
          <SectionHeader title="Modèles de documents" subtitle="Choisissez des modèles distincts pour les factures, reçus et proformas." />
          <div className={card}>
            <Link to="/account/documents/modeles" className="flex items-center gap-3 rounded-xl hover:bg-light-gray p-1 -m-1">
              <span className="size-9 rounded-xl bg-success-bg flex items-center justify-center">🎨</span>
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-semibold text-navy">Ouvrir la bibliothèque de modèles</span>
                <span className="block text-xs text-muted">Gérez les modèles de factures, reçus et proformas dans un écran dédié.</span>
              </span>
              <span className="text-muted">›</span>
            </Link>
            <div className="mt-3 rounded-xl bg-light-gray p-3">
              <p className="text-xs font-semibold text-muted">Sélections actuelles</p>
              <p className="text-sm text-navy mt-0.5">{templateSummary}</p>
            </div>
          </div>

          <SectionHeader title="Identité visuelle" subtitle="Logo et nom affichés sur vos documents." />
          <div className={card}>
            <ToggleRow
              icon="🖼️"
              title="Afficher le logo"
              subtitle="Inclure l'identité visuelle de la boutique sur le reçu et la facture."
              value={prefs.showLogo}
              onChange={(v) => setPrefs((p) => ({ ...p, showLogo: v }))}
            />
            <ImageBlock
              title="Logo de facture"
              emptyIcon="🖼️"
              uri={prefs.logoUri}
              filledText="Le logo sélectionné sera affiché dans l'en-tête."
              emptyText="Aucun logo personnalisé pour le moment."
              pickLabel="Choisir le logo"
              busy={uploading === 'logo'}
              onPick={(f) => uploadImage('logo', f)}
              onRemove={() => setPrefs((p) => ({ ...p, logoUri: '', showLogo: false }))}
            />
            <label className="block text-sm font-medium text-navy mt-4 mb-1.5">Nom affiché dans l'en-tête de facture</label>
            <input
              className={INPUT_CLASS}
              value={prefs.businessDisplayName || ''}
              onChange={(e) => setPrefs((p) => ({ ...p, businessDisplayName: e.target.value }))}
              placeholder={prefs.fallbackShopName || 'Nom de la boutique'}
            />
          </div>

          <SectionHeader
            title="Cachet & signature"
            subtitle="Importez une image combinant votre cachet et votre signature : elle remplace les mentions « pour acquit » / « le prestataire » sur toutes vos factures."
          />
          <div className={card}>
            <ToggleRow
              icon="✍️"
              title="Afficher cachet & signature"
              subtitle="Inclure le cachet et la signature sur les factures générées."
              value={prefs.showSignatureStamp}
              onChange={(v) => setPrefs((p) => ({ ...p, showSignatureStamp: v }))}
            />
            <ImageBlock
              title="Cachet et signature"
              emptyIcon="✍️"
              uri={prefs.signatureUri}
              filledText="Le cachet et la signature sélectionnés seront affichés sur la facture."
              emptyText="Aucun cachet / signature importé pour le moment."
              pickLabel="Choisir le cachet et signature"
              busy={uploading === 'signature'}
              onPick={(f) => uploadImage('signature', f)}
              onRemove={() => setPrefs((p) => ({ ...p, signatureUri: '' }))}
            />
          </div>
        </div>

        <div>
          <SectionHeader
            title="Notifications SMS"
            subtitle="Vos clients reçoivent un SMS automatique à la création de leur facture/reçu, et une fois lorsqu'elle est totalement soldée."
          />
          <div className={card}>
            <ToggleRow
              icon="💬"
              title="SMS à la création"
              subtitle="Envoyé dès qu'une facture ou un reçu est enregistré, si le client a un numéro."
              value={smsPrefs.notify_on_creation}
              disabled={savingSmsField === 'notify_on_creation'}
              onChange={(v) => toggleSmsPref('notify_on_creation', v)}
            />
            <ToggleRow
              icon="✅"
              title="SMS facture soldée"
              subtitle="Envoyé une seule fois, au moment où le reste à payer atteint 0 GNF."
              value={smsPrefs.notify_on_settlement}
              disabled={savingSmsField === 'notify_on_settlement'}
              onChange={(v) => toggleSmsPref('notify_on_settlement', v)}
            />
            <label className="block text-sm font-medium text-navy mt-3 mb-1.5">Message supplémentaire (optionnel)</label>
            <input
              className={INPUT_CLASS}
              value={smsPrefs.extra_message || ''}
              maxLength={SMS_EXTRA_MESSAGE_MAX}
              onChange={(e) => setSmsPrefs((p) => ({ ...p, extra_message: e.target.value.slice(0, SMS_EXTRA_MESSAGE_MAX) }))}
              onBlur={() => commitSmsField('extra_message')}
              placeholder="Ex : Livraison possible à domicile."
            />
            <p className="text-right text-xs text-muted mt-1">
              {(smsPrefs.extra_message || '').length}/{SMS_EXTRA_MESSAGE_MAX}
            </p>

            <div className="mt-3 rounded-xl bg-light-gray p-3">
              <p className="text-sm font-semibold text-navy">Réseaux sociaux à ajouter aux SMS</p>
              <p className="text-xs text-muted">Facultatif — seuls les réseaux renseignés apparaissent dans le SMS.</p>
              <div className="flex flex-col gap-2 mt-3">
                {SOCIAL_FIELDS.map((f) => (
                  <div key={f.key}>
                    <label className="block text-xs font-medium text-navy mb-1">{f.label}</label>
                    <input
                      className={INPUT_CLASS}
                      value={smsPrefs[f.key] || ''}
                      autoCapitalize="none"
                      autoCorrect="off"
                      onChange={(e) => setSmsPrefs((p) => ({ ...p, [f.key]: e.target.value }))}
                      onBlur={() => commitSmsField(f.key)}
                      placeholder={f.placeholder}
                    />
                  </div>
                ))}
              </div>
            </div>
            {savingSmsField ? <p className="text-xs text-muted mt-2">Enregistrement…</p> : null}
          </div>
        </div>
      </div>
      <AppToast {...toast} />
    </>
  );
}

export function DocumentSettingsPage() {
  return <ModulePage wide>{(shop) => <DocumentSettings key={shop.id} shop={shop} />}</ModulePage>;
}
