/**
 * Hôtel / Résidence (Document Master 1 §4.1) — portage de
 * components/hotel/StayPeriodPicker.js et RoomOccupancyBadge.js, plus la modale
 * « Choisir une chambre » de QuickInvoiceScreen.
 *
 * Sur le web, le calendrier react-native-calendars devient deux champs date
 * (début / fin, bornes incluses) ; les périodes déjà réservées sont listées et
 * un chevauchement bloque la validation, avec la prochaine date libre.
 */
import { useEffect, useMemo, useState } from 'react';
import { AppButton, AppModal } from '../../../components/ui';
import { getProductOccupations } from '../api';
import { formatGnf } from '../../../utils/money';
import { FieldLabel, INPUT_CLASS } from './common';
import { formatStay, isoDate, nightsBetween } from '../lib/stay';

const TONES = {
  available: { dot: '#16A34A', bg: '#ECFDF5', text: '#166534' },
  occupied: { dot: '#DC2626', bg: '#FEF2F2', text: '#991B1B' },
  soon_free: { dot: '#F97316', bg: '#FFF7ED', text: '#9A3412' },
};

export function RoomOccupancyBadge({ occupancy }) {
  if (!occupancy?.status) return null;
  const tone = TONES[occupancy.status] || TONES.available;
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold"
      style={{ backgroundColor: tone.bg, color: tone.text }}
    >
      <span className="size-2 rounded-full" style={{ backgroundColor: tone.dot }} />
      {occupancy.display || occupancy.label}
    </span>
  );
}

export function StayPeriodModal({ visible, productId, productName, initialStart, initialEnd, onClose, onConfirm }) {
  const [startDay, setStartDay] = useState(initialStart || '');
  const [endDay, setEndDay] = useState(initialEnd || '');
  const [occupations, setOccupations] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!visible) return undefined;
    setStartDay(initialStart || '');
    setEndDay(initialEnd || '');
    if (!productId) return undefined;
    let alive = true;
    setLoading(true);
    getProductOccupations(productId)
      .then((res) => {
        const data = res?.data ?? res;
        if (alive) setOccupations(Array.isArray(data?.occupations) ? data.occupations : []);
      })
      .catch(() => {})
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [visible, productId, initialStart, initialEnd]);

  const end = endDay && endDay >= startDay ? endDay : startDay;

  const conflict = useMemo(() => {
    if (!startDay) return null;
    return occupations.find((o) => o.start_date <= end && o.end_date >= startDay) || null;
  }, [occupations, startDay, end]);

  const nextAvailable = useMemo(() => {
    if (!conflict) return null;
    const occupied = new Set();
    occupations.forEach((o) => {
      const cur = new Date(`${o.start_date}T00:00:00`);
      const last = new Date(`${o.end_date}T00:00:00`);
      while (cur <= last) {
        occupied.add(isoDate(cur));
        cur.setDate(cur.getDate() + 1);
      }
    });
    const candidate = new Date(`${conflict.end_date}T00:00:00`);
    candidate.setDate(candidate.getDate() + 1);
    for (let i = 0; i < 366 && occupied.has(isoDate(candidate)); i += 1) {
      candidate.setDate(candidate.getDate() + 1);
    }
    return isoDate(candidate);
  }, [conflict, occupations]);

  const upcoming = useMemo(() => {
    const today = isoDate(new Date());
    return occupations.filter((o) => o.end_date >= today).sort((a, b) => (a.start_date < b.start_date ? -1 : 1));
  }, [occupations]);

  const nights = nightsBetween(startDay, end);
  const canConfirm = Boolean(startDay) && !conflict;

  return (
    <AppModal visible={visible} onClose={onClose} title="Dates de séjour" scrollable>
      <p className="text-sm text-muted mb-3 truncate">{productName}</p>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <FieldLabel>Début</FieldLabel>
          <input
            type="date"
            className={INPUT_CLASS}
            value={startDay}
            onChange={(e) => {
              setStartDay(e.target.value);
              if (endDay && e.target.value > endDay) setEndDay('');
            }}
          />
        </div>
        <div>
          <FieldLabel>Fin (incluse)</FieldLabel>
          <input
            type="date"
            className={INPUT_CLASS}
            value={endDay}
            min={startDay || undefined}
            onChange={(e) => setEndDay(e.target.value)}
          />
        </div>
      </div>

      {startDay ? (
        <p className="text-sm text-navy mt-3">
          {formatStay(startDay, end)} · <strong>{nights}</strong> nuit{nights > 1 ? 's' : ''}
        </p>
      ) : null}

      {conflict ? (
        <div className="mt-3 rounded-xl border border-danger-border bg-danger-bg-soft p-3 text-sm text-danger-text">
          Chambre déjà réservée du {formatStay(conflict.start_date, conflict.end_date)}.
          {nextAvailable ? <> Prochaine date libre : {formatStay(nextAvailable)}.</> : null}
        </div>
      ) : null}

      <div className="mt-4">
        <p className="text-xs font-semibold text-muted uppercase tracking-wide mb-2">Périodes déjà réservées</p>
        {loading ? (
          <p className="text-sm text-muted">Chargement…</p>
        ) : upcoming.length ? (
          <ul className="flex flex-col gap-1.5">
            {upcoming.map((o, i) => (
              <li
                key={`${o.start_date}-${o.end_date}-${i}`}
                className="text-sm rounded-lg bg-danger-bg-soft text-danger-text px-3 py-1.5"
              >
                {formatStay(o.start_date, o.end_date)}
                {o.customer_name ? ` · ${o.customer_name}` : ''}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">Aucune réservation à venir.</p>
        )}
      </div>

      <div className="flex gap-2 mt-5">
        <AppButton label="Annuler" variant="ghost" className="flex-1" onPress={onClose} />
        <AppButton
          label="Valider le séjour"
          className="flex-1"
          disabled={!canConfirm}
          onPress={() => {
            onConfirm?.({ start: startDay, end, nights });
            onClose?.();
          }}
        />
      </div>
    </AppModal>
  );
}

export function RoomPickerModal({ visible, rooms, loading, onClose, onSelect, onReload }) {
  const [search, setSearch] = useState('');
  useEffect(() => {
    if (visible) setSearch('');
  }, [visible]);
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? rooms.filter((r) => String(r.name || '').toLowerCase().includes(q)) : rooms;
  }, [rooms, search]);

  return (
    <AppModal visible={visible} onClose={onClose} title="Choisir une chambre" scrollable>
      <p className="text-sm text-muted -mt-1 mb-3">Chambres et résidences du catalogue</p>
      <input
        className={INPUT_CLASS}
        placeholder="Rechercher une chambre…"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      <div className="mt-3 flex flex-col gap-2">
        {filtered.map((room) => (
          <button
            key={room.id}
            type="button"
            onClick={() => onSelect(room)}
            className="flex items-center gap-3 rounded-xl border border-border bg-white p-3 text-left hover:bg-light-gray cursor-pointer"
          >
            <span className="size-9 rounded-lg bg-success-bg flex items-center justify-center">🛏️</span>
            <span className="flex-1 min-w-0">
              <span className="block text-sm font-semibold text-navy truncate">{room.name}</span>
              {room.occupancy ? <RoomOccupancyBadge occupancy={room.occupancy} /> : null}
            </span>
            <span className="text-sm font-semibold text-emerald whitespace-nowrap">{formatGnf(Number(room.price))} / nuit</span>
          </button>
        ))}
        {!filtered.length ? (
          <div className="text-center py-6">
            <p className="font-semibold text-navy">{loading ? 'Chargement…' : 'Aucune chambre trouvée'}</p>
            <p className="text-sm text-muted mt-1">
              {search.trim()
                ? 'Essayez un autre terme de recherche.'
                : 'Créez vos chambres comme services (non stockables) dans le module Stock.'}
            </p>
            {!loading && onReload ? (
              <button type="button" onClick={onReload} className="mt-3 text-sm font-semibold text-emerald cursor-pointer">
                Actualiser
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </AppModal>
  );
}
