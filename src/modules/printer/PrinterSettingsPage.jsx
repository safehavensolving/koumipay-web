/**
 * Paramètres › Imprimantes — portage de koumi-pay PrinterSettingsScreen.
 *
 * Imprimante Caisse (reçus) et, pour un restaurant, imprimante Cuisine (bons
 * de cuisine) : affectation, reconnexion, ticket test, format du papier,
 * impression automatique, catégories envoyées en cuisine, jeu de caractères.
 * Bluetooth via Web Bluetooth (Chrome / Edge, ordinateur ou Android).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AppShell } from '../../components/layout/AppShell';
import { AppCard, AppModal } from '../../components/ui';
import { Toggle } from '../../components/boutique/productForm/FormParts';
import { useShop } from '../../contexts/ShopContext';
import { listProductCategories } from '../../api/partnerDomain';
import { extractPagedResults } from '../../api/client';
import { isRestaurantSector } from '../restaurant/utils';
import { usePrinter } from './PrinterContext';
import {
  PAPER,
  PRINTER_PREF_KEYS,
  PRINTER_ROLES,
  buildTestPrintBytes,
  loadPrinterPrefs,
  printerPrefKeys,
  saveKitchenCategories,
  writePref,
} from './thermalPrinter';

function Notice({ tone = 'info', children }) {
  const cls = tone === 'error' ? 'bg-danger-bg text-danger' : tone === 'muted' ? 'bg-neutral-bg text-muted' : 'bg-info-bg/50 text-info-text';
  return <p className={`text-xs rounded-xl px-3 py-2.5 mt-3 ${cls}`}>{children}</p>;
}

function PaperSelector({ paperWidth, onChange }) {
  return (
    <div className="flex flex-wrap gap-2">
      {Object.entries(PAPER).map(([key, { label }]) => {
        const active = paperWidth === key;
        return (
          <button
            key={key}
            type="button"
            onClick={() => onChange(key)}
            className={`px-3.5 py-2 rounded-full text-[13px] font-medium border cursor-pointer ${
              active ? 'bg-emerald border-emerald text-white' : 'bg-white border-border text-navy hover:bg-light-gray'
            }`}
          >
            🖨️ {label}
          </button>
        );
      })}
    </div>
  );
}

function SmallButton({ children, onClick, disabled, tone = 'secondary' }) {
  const cls = {
    primary: 'bg-emerald text-white hover:bg-emerald/90',
    secondary: 'bg-white border border-border text-navy hover:bg-light-gray',
    danger: 'text-danger hover:underline',
  }[tone];
  return (
    <button type="button" onClick={onClick} disabled={disabled} className={`px-3.5 py-2 rounded-xl text-sm font-semibold cursor-pointer disabled:opacity-50 ${cls}`}>
      {children}
    </button>
  );
}

function PrinterCard({
  role, state, bleOn, paperWidth, autoPrint, onPaperChange, onAutoPrintToggle,
  onReconnect, onDisconnect, onForget, onTestPrint, isPrinting, isNew, children,
}) {
  const meta = PRINTER_ROLES[role];
  const device = state.connectedDevice || state.savedDevice;
  const chip = role === 'cuisine' ? 'bg-orange-50 text-orange-800' : 'bg-success-bg text-emerald';
  return (
    <AppCard className="p-5 mb-4">
      <div className="flex items-center justify-between gap-2">
        <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${chip}`}>
          {meta.icon} {meta.label}
        </span>
        {isNew ? (
          <span className="text-[10px] font-bold tracking-wide bg-navy text-white rounded-full px-2 py-0.5">NOUVEAU</span>
        ) : (
          <span className="text-xs text-muted">{state.isReady ? 'Connectée' : state.savedDevice ? 'Hors ligne' : 'Non configurée'}</span>
        )}
      </div>

      {device ? (
        <>
          <p className="text-base font-semibold text-navy mt-3">{device.name}</p>
          <div className="flex items-center gap-2 text-xs mt-1">
            <span className={state.isReady ? 'text-emerald font-medium' : 'text-muted'}>
              {state.isConnecting ? 'Reconnexion en cours…' : state.isReady ? '● Connectée' : '○ Non connectée'}
            </span>
            <span className="ml-auto text-muted">{paperWidth === '80mm' ? '80 mm' : '58 mm'}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 mt-3">
            {state.isReady ? (
              <SmallButton onClick={onDisconnect}>Déconnecter</SmallButton>
            ) : (
              <SmallButton tone="primary" onClick={onReconnect} disabled={state.isConnecting || !bleOn}>
                {state.isConnecting ? 'Connexion…' : 'Reconnecter'}
              </SmallButton>
            )}
            {state.isReady ? (
              <SmallButton onClick={onTestPrint} disabled={isPrinting}>
                {isPrinting ? 'Impression…' : 'Ticket test'}
              </SmallButton>
            ) : null}
            <SmallButton tone="danger" onClick={onForget}>Oublier</SmallButton>
          </div>
        </>
      ) : (
        <Notice>
          Aucune imprimante affectée. Lancez une recherche ci-dessous puis choisissez « {meta.short} » sur l’appareil.
        </Notice>
      )}

      <div className="mt-4">
        <p className="text-xs font-medium text-muted mb-2">Format du papier</p>
        <PaperSelector paperWidth={paperWidth} onChange={onPaperChange} />
      </div>
      <div className="mt-4">
        <Toggle
          checked={autoPrint}
          onChange={onAutoPrintToggle}
          label="Impression automatique"
          sub={
            role === 'cuisine'
              ? 'Le bon de cuisine part dès qu’une commande est validée. Désactivé : un bouton « Imprimer le bon de cuisine » reste disponible sur la commande.'
              : 'Le reçu s’imprime dès qu’une vente est enregistrée, sans appuyer sur « Imprimer ».'
          }
        />
      </div>
      {children}
    </AppCard>
  );
}

function DeviceRow({ device, printers, roles, onAssign }) {
  const roleOf = Object.keys(PRINTER_ROLES).find((r) => printers[r].savedDevice?.id === device.id);
  const connectingHere = roleOf ? printers[roleOf].isConnecting : false;
  const connectedHere = roleOf ? printers[roleOf].connectedDevice?.id === device.id : false;
  return (
    <div className={`flex items-center gap-3 rounded-2xl border p-3 ${connectedHere ? 'bg-emerald border-emerald text-white' : 'bg-white border-border'}`}>
      <span className={`size-10 rounded-xl flex items-center justify-center ${connectedHere ? 'bg-white/20' : 'bg-success-bg'}`}>🖨️</span>
      <div className="flex-1 min-w-0">
        <p className={`text-sm font-semibold truncate ${connectedHere ? 'text-white' : 'text-navy'}`}>{device.name}</p>
        <p className={`text-xs truncate ${connectedHere ? 'text-white/80' : 'text-muted'}`}>
          {roleOf ? `${PRINTER_ROLES[roleOf].label} · ${connectedHere ? 'connectée' : 'mémorisée'}` : 'Choisissez son rôle'}
        </p>
      </div>
      {connectingHere ? (
        <span className="text-xs">Connexion…</span>
      ) : (
        <div className="flex gap-1.5">
          {Object.entries(roles).map(([role, meta]) => {
            const isThis = roleOf === role;
            return (
              <button
                key={role}
                type="button"
                onClick={() => !isThis && onAssign(device, role)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border cursor-pointer ${
                  isThis
                    ? 'bg-navy border-navy text-white'
                    : connectedHere
                      ? 'border-white/60 text-white'
                      : 'bg-white border-border text-navy hover:bg-light-gray'
                }`}
              >
                {meta.icon} {meta.short}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function PrinterSettingsPage() {
  const { activeShopId, activeShop } = useShop();
  const hasKitchen = isRestaurantSector(activeShop);
  const availableRoles = hasKitchen ? PRINTER_ROLES : { caisse: PRINTER_ROLES.caisse };
  const {
    supported, bleState, isScanning, scanError, scannedDevices, printers,
    startScan, connect, reconnect, disconnect, forgetDevice, print,
  } = usePrinter();

  const initial = useMemo(() => loadPrinterPrefs(activeShopId), [activeShopId]);
  const [paperWidth, setPaperWidth] = useState({ caisse: initial.paperWidth, cuisine: initial.cuisine.paperWidth });
  const [autoPrint, setAutoPrint] = useState({ caisse: initial.autoPrint, cuisine: initial.cuisine.autoPrint });
  const [charset, setCharset] = useState(initial.charset);
  const [kitchenSelected, setKitchenSelected] = useState(initial.cuisine.categories);
  const [kitchenChoices, setKitchenChoices] = useState([]);
  const [kitchenLoading, setKitchenLoading] = useState(false);
  const [printingRole, setPrintingRole] = useState(null);
  const [alert, setAlert] = useState(null);

  useEffect(() => {
    setKitchenSelected(loadPrinterPrefs(activeShopId).cuisine.categories);
  }, [activeShopId]);

  const loadKitchenCategoryChoices = useCallback(async () => {
    if (!activeShopId || !hasKitchen) return;
    setKitchenLoading(true);
    try {
      const json = await listProductCategories({ page_size: 200, is_active: 'true', category_type: 'service', shop_id: activeShopId });
      setKitchenChoices(extractPagedResults(json).results.filter((c) => c.category_type === 'service'));
    } catch {
      setKitchenChoices([]);
    } finally {
      setKitchenLoading(false);
    }
  }, [activeShopId, hasKitchen]);

  useEffect(() => {
    loadKitchenCategoryChoices();
  }, [loadKitchenCategoryChoices]);

  const toggleKitchenCategory = (id) => {
    const key = String(id);
    const next = kitchenSelected.includes(key) ? kitchenSelected.filter((x) => x !== key) : [...kitchenSelected, key];
    setKitchenSelected(saveKitchenCategories(activeShopId, next));
  };

  const handlePaperChange = (role, w) => {
    setPaperWidth((prev) => ({ ...prev, [role]: w }));
    writePref(printerPrefKeys(role).paperWidth, w);
  };

  const handleAutoPrintToggle = (role, value) => {
    setAutoPrint((prev) => ({ ...prev, [role]: value }));
    writePref(printerPrefKeys(role).autoPrint, value ? 'true' : 'false');
  };

  const handleCharsetToggle = (accents) => {
    const next = accents ? 'cp437' : 'ascii';
    setCharset(next);
    writePref(PRINTER_PREF_KEYS.charset, next);
  };

  const handleAssign = async (device, role) => {
    const { ok, error } = await connect(device, role);
    if (!ok) setAlert({ title: 'Connexion échouée', message: error ?? 'Impossible de connecter cette imprimante.' });
  };

  const handleReconnect = async (role) => {
    const { ok, error } = await reconnect(role);
    if (!ok && error !== 'Aucune imprimante choisie.') {
      setAlert({ title: 'Connexion échouée', message: error ?? 'Impossible de connecter cette imprimante.' });
    }
  };

  const handleTestPrint = async (role) => {
    if (!printers[role].isReady) return;
    setPrintingRole(role);
    try {
      const { ok, error } = await print(buildTestPrintBytes(paperWidth[role], { charset, role }), role);
      if (!ok) setAlert({ title: "Erreur d'impression", message: error ?? "L'impression a échoué." });
    } finally {
      setPrintingRole(null);
    }
  };

  const bleOn = bleState === 'PoweredOn';
  const selectedSet = new Set(kitchenSelected);
  const common = (role) => ({
    role,
    state: printers[role],
    bleOn,
    paperWidth: paperWidth[role],
    autoPrint: autoPrint[role],
    onPaperChange: (w) => handlePaperChange(role, w),
    onAutoPrintToggle: (v) => handleAutoPrintToggle(role, v),
    onReconnect: () => handleReconnect(role),
    onDisconnect: () => disconnect(role),
    onForget: () => forgetDevice(role),
    onTestPrint: () => handleTestPrint(role),
    isPrinting: printingRole === role,
  });

  const guide = [
    'Allumez vos imprimantes thermiques Bluetooth.',
    'Cliquez sur « Lancer la recherche » ci-dessous et choisissez l’imprimante dans la fenêtre du navigateur.',
    hasKitchen ? 'Sur chaque appareil trouvé, choisissez « Caisse » ou « Cuisine ».' : 'Sur l’appareil trouvé, cliquez sur « Caisse ».',
    'Imprimez un ticket test pour valider la connexion et le format.',
    hasKitchen
      ? 'Les imprimantes sont mémorisées — elles se reconnectent automatiquement.'
      : "L'imprimante est mémorisée — elle se reconnecte automatiquement.",
  ];

  return (
    <AppShell>
      <div className="max-w-2xl">
        <Link to="/account" className="text-sm text-muted hover:text-navy">← Paramètres</Link>
        <h1 className="text-2xl font-bold text-navy mt-2">Imprimantes</h1>
        <p className="text-sm text-muted mb-4">
          {hasKitchen ? 'Caisse (reçus) et Cuisine — Bluetooth' : 'Caisse (reçus) — Bluetooth'}
        </p>

        <div
          className={`flex items-center gap-2 rounded-2xl px-4 py-3 mb-4 text-sm font-medium ${
            bleOn ? 'bg-success-bg text-emerald' : 'bg-danger-bg text-danger'
          }`}
        >
          <span>{bleOn ? '🔵' : '⚪'}</span>
          {!supported
            ? 'Ce navigateur ne gère pas le Bluetooth. Ouvrez KOUMI PAI dans Google Chrome ou Microsoft Edge (ordinateur ou Android).'
            : bleOn
              ? 'Bluetooth activé'
              : bleState === 'PoweredOff'
                ? 'Bluetooth désactivé — activez-le dans les réglages de l’appareil'
                : 'Bluetooth : vérification…'}
        </div>

        <PrinterCard {...common('caisse')} />

        {hasKitchen ? (
          <PrinterCard {...common('cuisine')} isNew>
            <div className="mt-4 border-t border-border pt-4">
              <p className="text-sm font-medium text-navy">Catégories à imprimer en cuisine</p>
              <p className="text-xs text-muted">
                Ventes sur place uniquement : catégories de produits non stockables. Les commandes en ligne partent
                toujours en cuisine, sans réglage.
              </p>
              {kitchenLoading && kitchenChoices.length === 0 ? (
                <p className="text-sm text-muted mt-3">Chargement…</p>
              ) : kitchenChoices.length === 0 ? (
                <Notice>
                  Aucune catégorie de produits non stockables (services, plats préparés) pour cette boutique. Créez-en
                  dans Stock › Catégories. Les commandes en ligne partent toujours en cuisine.
                </Notice>
              ) : (
                <>
                  <p className="text-xs font-semibold text-muted mt-3 mb-1">Ventes sur place — produits non stockables</p>
                  <div className="flex flex-col gap-1">
                    {kitchenChoices.map((cat) => (
                      <label key={cat.id} className="flex items-center gap-3 py-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          className="size-4 accent-emerald"
                          checked={selectedSet.has(String(cat.id))}
                          onChange={() => toggleKitchenCategory(cat.id)}
                        />
                        <span className="text-sm text-navy">{cat.name}</span>
                      </label>
                    ))}
                  </div>
                  {kitchenSelected.length === 0 ? (
                    <p className="text-xs text-warning-text mt-2">
                      Aucune catégorie cochée : aucun bon de cuisine ne sera imprimé pour les ventes sur place.
                    </p>
                  ) : null}
                </>
              )}
            </div>
          </PrinterCard>
        ) : null}

        <AppCard className="p-5 mb-4">
          <p className="text-sm font-semibold text-navy">📡 Rechercher une imprimante</p>
          {!supported ? (
            <Notice>Le Bluetooth n’est pas disponible dans ce navigateur.</Notice>
          ) : !bleOn && bleState === 'PoweredOff' ? (
            <Notice>Activez le Bluetooth sur cet appareil pour rechercher des imprimantes.</Notice>
          ) : (
            <button
              type="button"
              onClick={startScan}
              disabled={isScanning}
              className="mt-3 w-full flex items-center justify-center gap-2 rounded-xl bg-navy text-white py-3 text-sm font-semibold cursor-pointer disabled:opacity-70"
            >
              {isScanning ? 'Recherche en cours…' : '📡 Lancer la recherche'}
            </button>
          )}
          {scanError ? <Notice tone="error">{scanError}</Notice> : null}
          {scannedDevices.length > 0 ? (
            <div className="flex flex-col gap-2 mt-3">
              {scannedDevices.map((d) => (
                <DeviceRow key={d.id} device={d} printers={printers} roles={availableRoles} onAssign={handleAssign} />
              ))}
            </div>
          ) : supported && !isScanning && !scanError ? (
            <Notice tone="muted">
              Aucune imprimante détectée. Vérifiez que votre imprimante est allumée et à portée, puis lancez la recherche.
            </Notice>
          ) : null}
        </AppCard>

        <AppCard className="p-5 mb-4">
          <p className="text-sm font-semibold text-navy mb-3">⚙️ Réglages communs</p>
          <Toggle
            checked={charset === 'cp437'}
            onChange={handleCharsetToggle}
            label="Caractères accentués"
            sub="Désactivez si le ticket test affiche des symboles étranges à la place des accents (é, è, à…)."
          />
        </AppCard>

        <AppCard className="p-5 mb-4">
          <p className="text-sm font-semibold text-navy mb-3">❓ Comment connecter</p>
          <ol className="flex flex-col gap-2">
            {guide.map((t, i) => (
              <li key={t} className="flex items-start gap-3 text-sm text-navy">
                <span className="size-6 shrink-0 rounded-full bg-success-bg text-emerald text-xs font-bold flex items-center justify-center">
                  {i + 1}
                </span>
                {t}
              </li>
            ))}
          </ol>
        </AppCard>
      </div>

      <AppModal visible={Boolean(alert)} onClose={() => setAlert(null)} title={alert?.title}>
        <p className="text-sm text-navy">{alert?.message}</p>
        <button
          type="button"
          onClick={() => setAlert(null)}
          className="mt-4 w-full rounded-xl bg-emerald text-white py-2.5 text-sm font-semibold cursor-pointer"
        >
          OK
        </button>
      </AppModal>
    </AppShell>
  );
}
