/**
 * Calendrier mensuel (lundi en premier) avec marquage de périodes — remplace
 * `react-native-calendars` (markingType="period") de l'écran mobile.
 */
import { useState } from 'react';
import { dayKey } from '../calendarDays';

const WEEKDAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

const KIND_CLASSES = {
  booked: 'bg-navy text-white',
  blocked: 'bg-[#F87171] text-white',
  selected: 'bg-emerald text-white',
};

/**
 * @param {{ marks: Record<string, 'booked'|'blocked'|'selected'>, minKey: string, todayKey: string, onDayPress: (key: string) => void }} props
 */
export function MonthCalendar({ marks, minKey, todayKey, onDayPress }) {
  const [cursor, setCursor] = useState(() => {
    const [y, m] = todayKey.split('-').map(Number);
    return { year: y, month: m - 1 };
  });
  const { year, month } = cursor;
  const first = new Date(Date.UTC(year, month, 1));
  const offset = (first.getUTCDay() + 6) % 7; // lundi = 0
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const label = first.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' });

  const cells = [];
  for (let i = 0; i < offset; i += 1) cells.push(null);
  for (let d = 1; d <= daysInMonth; d += 1) cells.push(d);

  function shift(delta) {
    setCursor(({ year: y, month: m }) => {
      const next = m + delta;
      return { year: y + Math.floor(next / 12), month: ((next % 12) + 12) % 12 };
    });
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <button type="button" onClick={() => shift(-1)} aria-label="Mois précédent" className="size-9 rounded-xl hover:bg-light-gray text-navy cursor-pointer">
          ‹
        </button>
        <p className="text-[15px] font-bold text-navy capitalize">{label}</p>
        <button type="button" onClick={() => shift(1)} aria-label="Mois suivant" className="size-9 rounded-xl hover:bg-light-gray text-navy cursor-pointer">
          ›
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center">
        {WEEKDAYS.map((d, i) => (
          <span key={`${d}-${i}`} className="text-[11px] font-semibold text-muted py-1">
            {d}
          </span>
        ))}
        {cells.map((d, i) => {
          if (!d) return <span key={`empty-${i}`} />;
          const key = dayKey(year, month, d);
          const kind = marks[key];
          const disabled = key < minKey;
          const isToday = key === todayKey;
          return (
            <button
              key={key}
              type="button"
              disabled={disabled}
              onClick={() => onDayPress(key)}
              className={`aspect-square max-h-12 rounded-lg text-sm font-medium cursor-pointer disabled:cursor-not-allowed transition ${
                kind ? KIND_CLASSES[kind] : disabled ? 'text-border' : `text-navy hover:bg-light-gray ${isToday ? 'ring-1 ring-emerald text-emerald' : ''}`
              }`}
            >
              {d}
            </button>
          );
        })}
      </div>
    </div>
  );
}
