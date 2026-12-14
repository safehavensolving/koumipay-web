/**
 * PrinterContext — imprimantes thermiques Bluetooth (BLE) sur le web.
 *
 * Portage de koumi-pay `src/contexts/PrinterContext.js` avec Web Bluetooth
 * (Chrome / Edge sur ordinateur et Android). Même API que le mobile :
 *   - printers : { caisse, cuisine } → { savedDevice, connectedDevice, isConnecting, isReady }
 *   - connect(device, role), disconnect(role), forgetDevice(role),
 *     ensureConnected(role), print(uint8Array, role) — rôle par défaut 'caisse'
 *   - scannedDevices, isScanning, scanError, startScan(), stopScan()
 *   - bleState ('PoweredOn' | 'PoweredOff' | 'Unsupported' | 'Unknown')
 *
 * Différence imposée par le navigateur : la « recherche » ouvre le sélecteur
 * Bluetooth du navigateur (il n'existe pas de scan libre sur le web). Les
 * appareils déjà autorisés sont retrouvés sans dialogue via
 * `navigator.bluetooth.getDevices()` quand le navigateur le permet : les
 * imprimantes mémorisées se reconnectent alors seules, comme sur le mobile.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

export const PRINTER_ROLE_KEYS = ['caisse', 'cuisine'];

const STORAGE_KEYS = {
  caisse: 'koumi:printer:device',
  cuisine: 'koumi:printer:device:cuisine',
};

// Services BLE des imprimantes thermiques courantes (Web Bluetooth n'expose que
// les services déclarés à l'avance).
const PRINTER_SERVICES = [
  '000018f0-0000-1000-8000-00805f9b34fb',
  '0000ff00-0000-1000-8000-00805f9b34fb',
  '0000ffe0-0000-1000-8000-00805f9b34fb',
  '0000ffe5-0000-1000-8000-00805f9b34fb',
  '0000fff0-0000-1000-8000-00805f9b34fb',
  '0000ae30-0000-1000-8000-00805f9b34fb',
  '0000ae00-0000-1000-8000-00805f9b34fb',
  '0000fee7-0000-1000-8000-00805f9b34fb',
  '0000ff12-0000-1000-8000-00805f9b34fb',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
  '6e400001-b5a3-f393-e0a9-e50e24dcca9e',
];

// Taille d'écriture : Chrome négocie le MTU tout seul (souvent 185 à 517) ;
// en cas d'échec on retombe sur 20 octets, garantis sur tout BLE 4.0.
const DEFAULT_CHUNK = 180;
const MIN_CHUNK = 20;
const AUTO_RECONNECT_MAX_ATTEMPTS = 3;
const AUTO_RECONNECT_RETRY_MS = 4000;
const FLAPPING_WINDOW_MS = 15000;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chunkDelay = (size) => (size <= MIN_CHUNK ? 30 : 20);

function normalizeRole(role) {
  return role === 'cuisine' ? 'cuisine' : 'caisse';
}

function emptyPrinterState() {
  return { savedDevice: null, connectedDevice: null, isConnecting: false, isReady: false };
}

function liveState() {
  return {
    savedDevice: null, connectedDevice: null, characteristic: null, chunkSize: DEFAULT_CHUNK,
    connectedAt: 0, connectPromise: null, onDisconnect: null, reconnect: { deviceId: null, attempts: 0 },
  };
}

export function isWebBluetoothSupported() {
  return typeof navigator !== 'undefined' && Boolean(navigator.bluetooth?.requestDevice);
}

function readSaved(role) {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS[role]);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeSaved(role, info) {
  try {
    if (info) window.localStorage.setItem(STORAGE_KEYS[role], JSON.stringify(info));
    else window.localStorage.removeItem(STORAGE_KEYS[role]);
  } catch {
    // stockage indisponible
  }
}

function bleErrorMessage(e) {
  const name = e?.name || '';
  if (name === 'NotFoundError') return 'Aucune imprimante choisie.';
  if (name === 'SecurityError') return 'Le navigateur a refusé l’accès au Bluetooth.';
  if (name === 'NetworkError') return 'Imprimante injoignable : vérifiez qu’elle est allumée et à portée.';
  return e?.message || 'Erreur de connexion Bluetooth.';
}

async function findPrintCharacteristic(server) {
  let services = [];
  try {
    services = await server.getPrimaryServices();
  } catch {
    services = [];
  }
  for (const svc of services) {
    let chars = [];
    try {
      chars = await svc.getCharacteristics();
    } catch {
      continue;
    }
    for (const ch of chars) {
      if (ch.properties?.writeWithoutResponse || ch.properties?.write) return ch;
    }
  }
  return null;
}

const PrinterContext = createContext(null);

export function PrinterProvider({ children }) {
  const supported = isWebBluetoothSupported();
  const [bleState, setBleState] = useState(supported ? 'Unknown' : 'Unsupported');
  const [isScanning, setIsScanning] = useState(false);
  const [scanError, setScanError] = useState('');
  const [scannedDevices, setScannedDevices] = useState([]);
  const [printers, setPrinters] = useState({ caisse: emptyPrinterState(), cuisine: emptyPrinterState() });

  const rolesRef = useRef({ caisse: liveState(), cuisine: liveState() });
  // Objets BluetoothDevice connus (id → device) : indispensables pour se
  // reconnecter sans rouvrir le sélecteur du navigateur.
  const devicesRef = useRef(new Map());

  const publish = useCallback((role, patch = {}) => {
    const live = rolesRef.current[role];
    setPrinters((prev) => ({
      ...prev,
      [role]: {
        savedDevice: live.savedDevice,
        connectedDevice: live.connectedDevice,
        isConnecting: patch.isConnecting ?? prev[role].isConnecting,
        isReady: Boolean(live.connectedDevice && live.characteristic),
      },
    }));
  }, []);

  const clearConnected = useCallback((role) => {
    const live = rolesRef.current[role];
    live.connectedDevice = null;
    live.characteristic = null;
    live.chunkSize = DEFAULT_CHUNK;
    publish(role);
  }, [publish]);

  // Disponibilité du Bluetooth + appareils mémorisés + appareils déjà autorisés.
  useEffect(() => {
    for (const role of PRINTER_ROLE_KEYS) {
      rolesRef.current[role].savedDevice = readSaved(role);
      publish(role);
    }
    if (!supported) return undefined;
    const bt = navigator.bluetooth;
    let cancelled = false;
    const onAvailability = (e) => setBleState(e.value ? 'PoweredOn' : 'PoweredOff');
    (bt.getAvailability ? bt.getAvailability() : Promise.resolve(true))
      .then((ok) => { if (!cancelled) setBleState(ok ? 'PoweredOn' : 'PoweredOff'); })
      .catch(() => { if (!cancelled) setBleState('PoweredOn'); });
    bt.addEventListener?.('availabilitychanged', onAvailability);
    if (bt.getDevices) {
      bt.getDevices()
        .then((list) => {
          if (cancelled) return;
          list.forEach((d) => devicesRef.current.set(d.id, d));
          // Relance la reconnexion automatique maintenant que les appareils sont connus.
          for (const role of PRINTER_ROLE_KEYS) publish(role);
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
      bt.removeEventListener?.('availabilitychanged', onAvailability);
    };
  }, [publish, supported]);

  // ── « Recherche » : sélecteur Bluetooth du navigateur ──────────────────────

  const stopScan = useCallback(() => setIsScanning(false), []);

  const startScan = useCallback(async () => {
    if (!supported) {
      setScanError('Ce navigateur ne gère pas le Bluetooth. Utilisez Google Chrome ou Microsoft Edge (ordinateur ou Android).');
      return;
    }
    setScanError('');
    setIsScanning(true);
    try {
      const device = await navigator.bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: PRINTER_SERVICES,
      });
      devicesRef.current.set(device.id, device);
      setScannedDevices((prev) =>
        prev.find((d) => d.id === device.id) ? prev : [...prev, { id: device.id, name: device.name || 'Imprimante' }],
      );
    } catch (e) {
      if (e?.name !== 'NotFoundError') setScanError(bleErrorMessage(e));
    } finally {
      setIsScanning(false);
    }
  }, [supported]);

  // ── Connexion ──────────────────────────────────────────────────────────────

  const connectCore = useCallback(async (deviceInfo, role) => {
    const live = rolesRef.current[role];
    if (!supported) return { ok: false, error: 'Bluetooth non disponible dans ce navigateur.' };
    if (!deviceInfo?.id) return { ok: false, error: 'Imprimante inconnue.' };
    if (live.connectPromise) return live.connectPromise;
    const device = devicesRef.current.get(deviceInfo.id);
    if (!device) {
      return { ok: false, error: 'Imprimante à autoriser de nouveau : cliquez sur « Reconnecter ».', needsPicker: true };
    }

    const task = (async () => {
      publish(role, { isConnecting: true });
      try {
        // Un même appareil ne tient qu'un rôle.
        const other = role === 'caisse' ? 'cuisine' : 'caisse';
        const otherLive = rolesRef.current[other];
        if (otherLive.savedDevice?.id === deviceInfo.id) {
          otherLive.connectedDevice = null;
          otherLive.characteristic = null;
          otherLive.savedDevice = null;
          otherLive.reconnect = { deviceId: null, attempts: 0 };
          writeSaved(other, null);
          publish(other);
        }
        const previous = live.connectedDevice;
        if (previous && previous.id !== deviceInfo.id) {
          try { devicesRef.current.get(previous.id)?.gatt?.disconnect(); } catch { /* déjà coupée */ }
          clearConnected(role);
        }

        const server = device.gatt.connected ? device.gatt : await device.gatt.connect();
        const characteristic = await findPrintCharacteristic(server);
        if (!characteristic) {
          try { device.gatt.disconnect(); } catch { /* rien */ }
          return { ok: false, error: "Aucune caractéristique d'écriture trouvée sur cet appareil." };
        }

        if (live.onDisconnect) device.removeEventListener('gattserverdisconnected', live.onDisconnect);
        live.onDisconnect = () => {
          const lived = Date.now() - live.connectedAt;
          live.reconnect.attempts = lived < FLAPPING_WINDOW_MS ? live.reconnect.attempts + 1 : 0;
          clearConnected(role);
        };
        device.addEventListener('gattserverdisconnected', live.onDisconnect);

        const info = { id: device.id, name: device.name || deviceInfo.name || 'Imprimante' };
        live.connectedDevice = info;
        live.characteristic = characteristic;
        live.chunkSize = DEFAULT_CHUNK;
        live.connectedAt = Date.now();
        live.savedDevice = info;
        writeSaved(role, info);
        publish(role);
        return { ok: true };
      } catch (e) {
        return { ok: false, error: bleErrorMessage(e) };
      } finally {
        live.connectPromise = null;
        publish(role, { isConnecting: false });
      }
    })();
    live.connectPromise = task;
    return task;
  }, [clearConnected, publish, supported]);

  const connect = useCallback(async (deviceInfo, role = 'caisse') => {
    const r = normalizeRole(role);
    rolesRef.current[r].reconnect = { deviceId: deviceInfo?.id ?? null, attempts: 0 };
    return connectCore(deviceInfo, r);
  }, [connectCore]);

  /**
   * « Reconnecter » demandé par l'utilisateur (clic) : si le navigateur a
   * oublié l'appareil (rechargement de la page), rouvre le sélecteur filtré
   * sur le nom de l'imprimante mémorisée.
   */
  const reconnect = useCallback(async (role = 'caisse') => {
    const r = normalizeRole(role);
    const saved = rolesRef.current[r].savedDevice;
    if (!saved) return { ok: false, error: 'Aucune imprimante mémorisée.' };
    if (!devicesRef.current.has(saved.id) && supported) {
      try {
        const device = await navigator.bluetooth.requestDevice({
          ...(saved.name ? { filters: [{ name: saved.name }] } : { acceptAllDevices: true }),
          optionalServices: PRINTER_SERVICES,
        });
        devicesRef.current.set(device.id, device);
        return connect({ id: device.id, name: device.name || saved.name }, r);
      } catch (e) {
        return { ok: false, error: bleErrorMessage(e) };
      }
    }
    return connect(saved, r);
  }, [connect, supported]);

  const disconnect = useCallback(async (role = 'caisse') => {
    const r = normalizeRole(role);
    const live = rolesRef.current[r];
    live.reconnect = { deviceId: live.savedDevice?.id ?? null, attempts: AUTO_RECONNECT_MAX_ATTEMPTS };
    const dev = live.connectedDevice && devicesRef.current.get(live.connectedDevice.id);
    try { dev?.gatt?.disconnect(); } catch { /* déjà coupée */ }
    clearConnected(r);
  }, [clearConnected]);

  /** Garantit une imprimante prête (reconnexion silencieuse à l'appareil mémorisé). */
  const ensureConnected = useCallback(async (role = 'caisse') => {
    const r = normalizeRole(role);
    const live = rolesRef.current[r];
    if (live.connectedDevice && live.characteristic) return { ok: true };
    if (!supported) return { ok: false, error: 'Bluetooth non disponible dans ce navigateur.' };
    if (!live.savedDevice) return { ok: false, error: 'Aucune imprimante mémorisée.' };
    return connectCore(live.savedDevice, r);
  }, [connectCore, supported]);

  useAutoReconnect('caisse', { bleState, printers, connectCore, rolesRef, devicesRef });
  useAutoReconnect('cuisine', { bleState, printers, connectCore, rolesRef, devicesRef });

  // ── Impression ─────────────────────────────────────────────────────────────

  const print = useCallback(async (bytes, role = 'caisse') => {
    const r = normalizeRole(role);
    const live = rolesRef.current[r];
    const ch = live.characteristic;
    if (!live.connectedDevice || !ch) {
      return { ok: false, error: r === 'cuisine' ? 'Aucune imprimante cuisine connectée.' : 'Aucune imprimante connectée.' };
    }
    const write = (chunk) =>
      ch.properties.writeWithoutResponse && ch.writeValueWithoutResponse
        ? ch.writeValueWithoutResponse(chunk)
        : (ch.writeValueWithResponse ? ch.writeValueWithResponse(chunk) : ch.writeValue(chunk));
    try {
      let offset = 0;
      while (offset < bytes.length) {
        const size = live.chunkSize;
        const chunk = bytes.subarray(offset, offset + size);
        try {
          await write(chunk);
        } catch (e) {
          // MTU plus petit que prévu : on repasse à 20 octets et on renvoie ce morceau.
          if (size > MIN_CHUNK && e?.name !== 'NetworkError') {
            live.chunkSize = MIN_CHUNK;
            continue;
          }
          throw e;
        }
        offset += chunk.length;
        if (offset < bytes.length) await sleep(chunkDelay(size));
      }
      return { ok: true };
    } catch (e) {
      if (e?.name === 'NetworkError' || /disconnect|not connected/i.test(String(e?.message))) clearConnected(r);
      return { ok: false, error: e?.message || "Erreur lors de l'envoi à l'imprimante." };
    }
  }, [clearConnected]);

  const forgetDevice = useCallback(async (role = 'caisse') => {
    const r = normalizeRole(role);
    await disconnect(r);
    const live = rolesRef.current[r];
    const id = live.savedDevice?.id;
    live.savedDevice = null;
    live.reconnect = { deviceId: null, attempts: 0 };
    writeSaved(r, null);
    publish(r);
    // Retire aussi l'autorisation du navigateur quand il le permet.
    const dev = id && devicesRef.current.get(id);
    if (dev?.forget) dev.forget().catch(() => {});
    if (id) devicesRef.current.delete(id);
  }, [disconnect, publish]);

  const caisse = printers.caisse;
  const value = useMemo(() => ({
    supported,
    bleState,
    isScanning,
    scanError,
    scannedDevices,
    printers,
    connectedDevice: caisse.connectedDevice,
    isConnecting: caisse.isConnecting,
    isReady: caisse.isReady,
    savedDevice: caisse.savedDevice,
    startScan,
    stopScan,
    connect,
    reconnect,
    disconnect,
    ensureConnected,
    forgetDevice,
    print,
  }), [
    supported, bleState, isScanning, scanError, scannedDevices, printers, caisse,
    startScan, stopScan, connect, reconnect, disconnect, ensureConnected, forgetDevice, print,
  ]);

  return <PrinterContext.Provider value={value}>{children}</PrinterContext.Provider>;
}

/** Reconnexion automatique d'un rôle : jusqu'à 3 tentatives espacées, sans dialogue. */
function useAutoReconnect(role, { bleState, printers, connectCore, rolesRef, devicesRef }) {
  const { savedDevice, connectedDevice, isConnecting } = printers[role];
  useEffect(() => {
    const live = rolesRef.current[role];
    if (bleState !== 'PoweredOn') {
      live.reconnect.attempts = 0;
      return undefined;
    }
    if (!savedDevice || connectedDevice || isConnecting) return undefined;
    // Sans objet BluetoothDevice (page rechargée, getDevices indisponible),
    // seule une action de l'utilisateur peut rouvrir l'accès.
    if (!devicesRef.current.has(savedDevice.id)) return undefined;
    if (live.reconnect.deviceId !== savedDevice.id) live.reconnect = { deviceId: savedDevice.id, attempts: 0 };
    const attempt = live.reconnect.attempts;
    if (attempt >= AUTO_RECONNECT_MAX_ATTEMPTS) return undefined;
    let cancelled = false;
    const stagger = role === 'cuisine' ? 900 : 300;
    const timer = setTimeout(async () => {
      if (cancelled) return;
      live.reconnect.attempts += 1;
      await connectCore(savedDevice, role);
    }, attempt === 0 ? stagger : AUTO_RECONNECT_RETRY_MS * attempt);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [role, bleState, savedDevice, connectedDevice, isConnecting, connectCore, rolesRef, devicesRef]);
}

export function usePrinter() {
  const ctx = useContext(PrinterContext);
  if (!ctx) throw new Error('usePrinter doit être utilisé dans <PrinterProvider>.');
  return ctx;
}
