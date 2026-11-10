/**
 * Dates de séjour (Master 1 §4.1 — Hôtel & Résidence), pendant web de
 * components/hotel/StayPeriodPicker.js : premier clic = début, second = fin
 * (bornes incluses : du 01/08 au 05/08 = 5 nuits). Les jours déjà occupés
 * (occupations lues sur le serveur) sont grisés ; un chevauchement est
 * signalé avant validation, avec la prochaine date libre.
 */
import { useEffect, useMemo, useState } from 'react';
import { AppModal } from '../../../components/ui';
import { getProductOccupations } from '../api';
import { eachDay, formatStay, isoDate, nightsBetween } from '../helpers';

const WEEKDAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

function monthLabel(year, month) {
  const s = new Date(year, month, 1).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function StayPeriodPicker({ visible, productId, productName, initialStart, initialEnd, onClose, onConfirm }) {
  const [startDay, setStartDay] = useState(initialStart || null);
  const [endDay, setEndDay] = useState(initialEnd || null);
  const [occupations, setOccupations] = useState([]);
  const [loading, setLoading] = useState(false);
  const [cursor, setCursor] = useState(() => {
    const d = initialStart ? new Date(`${initialStart}T00:00:00`) : new Date();
    return { y: d.getFullYear(), m: d.getMonth() };
  });

  useEffect(() => {
    if (!visible) return undefined;
    setStartDay(initialStart || null);
    setEndDay(initialEnd || null);
    const d = initialStart ? new Date(`${initialStart}T00:00:00`) : new Date();
    setCursor({ y: d.getFullYear(), m: d.getMonth() });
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

  const occupiedDays = useMemo(() => {
    const set = new Set();
    occupations.forEach((o) => eachDay(o.start_date, o.end_date, (d) => set.add(d)));
    return set;
  }, [occupations]);

  const conflict = useMemo(() => {
    if (!startDay) return null;
    const end = endDay || startDay;
    return occupations.find((o) => o.start_date <= end && o.end_date >= startDay) || null;
  }, [occupations, startDay, endDay]);

  const nextAvailable = useMemo(() => {
    if (!conflict) return null;
    const candidate = new Date(`${conflict.end_date}T00:00:00`);
    candidate.setDate(candidate.getDate() + 1);
    for (let i = 0; i < 366 && occupiedDays.has(isoDate(candidate)); i += 1) {
      candidate.setDate(candidate.getDate() + 1);
    }
    return isoDate(candidate);
  }, [conflict, occupiedDays]);

  const cells = useMemo(() => {
    const first = new Date(cursor.y, cursor.m, 1);
    const offset = (first.getDay() + 6) % 7; // lundi en premier
    const daysInMonth = new Date(cursor.y, cursor.m + 1, 0).getDate();
    const out = [];
    for (let i = 0; i < offset; i += 1) out.push(null);
    for (let d = 1; d <= daysInMonth; d += 1) out.push(isoDate(new Date(cursor.y, cursor.m, d)));
    return out;
  }, [cursor]);

  function handleDayPress(d) {
    if (!startDay || (startDay && endDay)) {
      setStartDay(d);
      setEndDay(null);
    } else if (d < startDay) {
      setStartDay(d);
      setEndDay(null);
    } else {
      setEndDay(d);
    }
  }

  function shiftMonth(delta) {
    setCursor(({ y, m }) => {
      const d = new Date(y, m + delta, 1);
      return { y: d.getFullYear(), m: d.getMonth() };
    });
  }

  const nights = nightsBetween(startDay, endDay || startDay);
  const canConfirm = Boolean(startDay) && !conflict;
  const today = isoDate(new Date());
  const rangeEnd = endDay || startDay;

  return (
    <AppModal visible={visible} onClose={onClose} title="Dates de séjour" scrollable>
      <p className="text-sm text-muted truncate">
        {productName || 'Chambre'} ·{' '}
        {startDay
          ? `${formatStay(startDay, endDay)} · ${nights} nuit${nights > 1 ? 's' : ''}`
          : 'Choisissez la date de début'}
      </p>
      {loading ? <p className="text-xs text-muted mt-1">Chargement des réservations…</p> : null}

      <div className="flex items-center justify-between mt-3 mb-2">
        <button
          type="button"
          onClick={() => shiftMonth(-1)}
          className="size-8 rounded-lg hover:bg-light-gray text-navy cursor-pointer"
          aria-label="Mois précédent"
        >
          ‹
        </button>
        <p className="font-semibold text-navy text-sm">{monthLabel(cursor.y, cursor.m)}</p>
        <button
          type="button"
          onClick={() => shiftMonth(1)}
          className="size-8 rounded-lg hover:bg-light-gray text-navy cursor-pointer"
          aria-label="Mois suivant"
        >
          ›
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center">
        {WEEKDAYS.map((w, i) => (
          <span key={`${w}-${i}`} className="text-[11px] font-medium text-muted py-1">
            {w}
          </span>
        ))}
        {cells.map((d, i) => {
          if (!d) return <span key={`e-${i}`} />;
          const occupied = occupiedDays.has(d);
          const inRange = startDay && d >= startDay && d <= rangeEnd;
          let cls = 'text-navy hover:bg-light-gray';
          let style;
          if (inRange) {
            cls = 'text-white';
            style = { backgroundColor: occupied ? '#F87171' : '#0F172A' };
          } else if (occupied) {
            cls = 'cursor-not-allowed';
            style = { backgroundColor: '#FEE2E2', color: '#B91C1C' };
          }
          return (
            <button
              key={d}
              type="button"
              disabled={occupied && !inRange}
              onClick={() => handleDayPress(d)}
              className={`h-9 rounded-lg text-[13px] cursor-pointer ${cls} ${d === today && !inRange ? 'font-bold text-emerald' : ''}`}
              style={style}
            >
              {Number(d.slice(8))}
            </button>
          );
        })}
      </div>
      <div className="flex items-center gap-2 mt-3 text-[12px] text-muted">
        <span className="size-3 rounded" style={{ backgroundColor: '#FEE2E2' }} /> Déjà réservée
        <span className="size-3 rounded ml-3 bg-navy" /> Votre séjour
      </div>

      {conflict ? (
        <div className="mt-3 rounded-xl p-3 text-[13px]" style={{ backgroundColor: '#FEF2F2', color: '#B91C1C' }}>
          ⚠️ Conflit détecté : {productName || 'cette chambre'} est déjà réservée du{' '}
          {formatStay(conflict.start_date, conflict.end_date).replace(' → ', ' au ')}.
          {nextAvailable ? ` Dates disponibles les plus proches : à partir du ${formatStay(nextAvailable)}.` : ''}
        </div>
      ) : null}

      <div className="flex gap-2 mt-4">
        <button
          type="button"
          onClick={() => {
            setStartDay(null);
            setEndDay(null);
          }}
          className="flex-1 py-3 rounded-xl border border-border text-muted font-medium cursor-pointer hover:bg-light-gray"
        >
          Effacer
        </button>
        <button
          type="button"
          disabled={!canConfirm}
          onClick={() => {
            onConfirm({ start: startDay, end: endDay || startDay, nights });
            onClose();
          }}
          className="flex-[2] py-3 rounded-xl bg-navy text-white font-semibold disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
        >
          {startDay ? `Valider · ${nights} nuit${nights > 1 ? 's' : ''}` : 'Valider'}
        </button>
      </div>
    </AppModal>
  );
}
