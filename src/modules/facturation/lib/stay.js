/** Dates de séjour (hôtel) — copie de components/hotel/StayPeriodPicker.js (bornes incluses). */
export function isoDate(date) {
  const d = date instanceof Date ? date : new Date(date);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function nightsBetween(start, end) {
  if (!start || !end) return 0;
  const a = new Date(`${start}T00:00:00`);
  const b = new Date(`${end}T00:00:00`);
  return Math.max(1, Math.round((b - a) / 86400000) + 1);
}

export function formatStay(start, end) {
  if (!start) return '';
  const fmt = (iso) => {
    const [y, m, d] = String(iso).split('-');
    return `${d}/${m}/${y}`;
  };
  return end && end !== start ? `${fmt(start)} → ${fmt(end)}` : fmt(start);
}
