/**
 * Export Excel du stock ou des mouvements (portage de StockExportSheet mobile).
 * Le fichier est généré par le serveur et téléchargé par le navigateur.
 */
import { useEffect, useState } from 'react';
import { AppButton, AppModal } from '../../components/ui';
import { Chip } from '../../components/layout/ModulePage';
import { INPUT } from '../../components/boutique/productForm/FormParts';
import { toApiDate } from '../../utils/format';
import { downloadMovementsExport, downloadStockExport, saveBlob } from './api';
import { useStock } from './stockUtils';

const PRESETS = [
  { key: 'today', label: "Aujourd'hui" },
  { key: 'week', label: '7 jours' },
  { key: 'month', label: 'Mois en cours' },
  { key: '3months', label: '3 mois' },
  { key: 'year', label: 'Année en cours' },
  { key: 'all', label: 'Tout' },
  { key: 'custom', label: '📅 Personnalisée' },
];

const STOCK_STATUSES = [
  { key: '', label: 'Tous les statuts' },
  { key: 'ok', label: 'En stock' },
  { key: 'low', label: 'Stock faible' },
  { key: 'rupture', label: 'Rupture' },
];

const MOVEMENT_TYPES = [
  { key: '', label: 'Tous les types' },
  { key: 'initial', label: 'Stock initial' },
  { key: 'purchase', label: 'Achat' },
  { key: 'sale', label: 'Vente' },
  { key: 'adjustment', label: 'Ajustement' },
  { key: 'cancellation', label: 'Annulation' },
];

function SectionLabel({ children }) {
  return <p className="text-xs font-semibold text-muted uppercase tracking-wide mt-4 mb-2">{children}</p>;
}

/**
 * @param {{ visible: boolean, onClose: () => void, mode?: 'stock'|'movements', shopId?: string|null, filters?: object }} props
 */
export function ExportModal({ visible, onClose, mode = 'stock', shopId, filters = {} }) {
  const { showToast } = useStock();
  const [preset, setPreset] = useState('month');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [stockStatus, setStockStatus] = useState('');
  const [movementType, setMovementType] = useState(filters.movement_type || '');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (visible) setMovementType(filters.movement_type || '');
  }, [visible, filters.movement_type]);

  const isCustom = preset === 'custom';
  const customValid = !isCustom || (Boolean(dateFrom) && Boolean(dateTo) && dateFrom <= dateTo);
  const today = toApiDate(new Date());

  async function handleExport() {
    if (loading) return;
    if (!customValid) {
      showToast({ message: 'Vérifiez les dates de début et de fin (début ≤ fin).', type: 'error' });
      return;
    }
    const params = isCustom ? { date_from: dateFrom, date_to: dateTo } : { preset };
    if (shopId) params.shop_id = shopId;
    if (mode === 'stock' && stockStatus) params.stock_status = stockStatus;
    if (mode === 'movements' && movementType) params.movement_type = movementType;
    if (mode === 'movements' && filters.product_id) params.product_id = filters.product_id;

    setLoading(true);
    try {
      const blob = mode === 'movements' ? await downloadMovementsExport(params) : await downloadStockExport(params);
      if (!blob.size) {
        showToast({ message: 'Aucune donnée à exporter pour cette période.', type: 'warning' });
        return;
      }
      const suffix = isCustom ? `${dateFrom}_${dateTo}` : today;
      saveBlob(blob, mode === 'movements' ? `Mouvements_KoumiPay_${suffix}.xlsx` : `Stock_KoumiPay_${suffix}.xlsx`);
      showToast({ message: 'Fichier Excel téléchargé.', type: 'success' });
      onClose();
    } catch (e) {
      showToast({ message: e?.message || "L'export a échoué. Réessayez.", type: 'error', duration: 5000 });
    } finally {
      setLoading(false);
    }
  }

  return (
    <AppModal
      visible={visible}
      onClose={() => !loading && onClose()}
      title={mode === 'movements' ? 'Exporter les mouvements' : 'Exporter le stock'}
      scrollable
    >
      <SectionLabel>Période</SectionLabel>
      <div className="flex flex-wrap gap-2">
        {PRESETS.map((p) => (
          <Chip key={p.key} active={preset === p.key} onClick={() => setPreset(p.key)}>
            {p.label}
          </Chip>
        ))}
      </div>

      {isCustom ? (
        <div className="grid grid-cols-2 gap-3 mt-3">
          <label className="text-xs font-semibold text-navy">
            Début
            <input type="date" max={today} value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className={`${INPUT} mt-1`} />
          </label>
          <label className="text-xs font-semibold text-navy">
            Fin
            <input type="date" max={today} value={dateTo} onChange={(e) => setDateTo(e.target.value)} className={`${INPUT} mt-1`} />
          </label>
        </div>
      ) : null}

      {mode === 'stock' ? (
        <>
          <SectionLabel>Statut du stock</SectionLabel>
          <div className="flex flex-wrap gap-2">
            {STOCK_STATUSES.map((s) => (
              <Chip key={s.key} active={stockStatus === s.key} onClick={() => setStockStatus(s.key)}>
                {s.label}
              </Chip>
            ))}
          </div>
        </>
      ) : (
        <>
          <SectionLabel>Type de mouvement</SectionLabel>
          <div className="flex flex-wrap gap-2">
            {MOVEMENT_TYPES.map((m) => (
              <Chip key={m.key} active={movementType === m.key} onClick={() => setMovementType(m.key)}>
                {m.label}
              </Chip>
            ))}
          </div>
        </>
      )}

      <p className="text-xs text-muted mt-4">
        Le fichier sera généré par Koumi Pay et téléchargé sur votre ordinateur (Excel ou Sheets).
      </p>
      <AppButton
        label="Générer le fichier Excel"
        icon={<span>⬇</span>}
        className="w-full mt-4"
        loading={loading}
        disabled={!customValid}
        onPress={handleExport}
      />
    </AppModal>
  );
}
