/** Dates AAAA-MM-JJ du calendrier de disponibilité. */
function pad(n) {
  return String(n).padStart(2, '0');
}

export function dayKey(year, monthIndex, day) {
  return `${year}-${pad(monthIndex + 1)}-${pad(day)}`;
}

/** Toutes les dates AAAA-MM-JJ de `start` à `end` inclus. */
export function eachDay(start, end) {
  const days = [];
  const cursor = new Date(`${start}T00:00:00Z`);
  const last = new Date(`${end}T00:00:00Z`);
  let guard = 0;
  while (cursor <= last && guard < 3700) {
    days.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    guard += 1;
  }
  return days;
}
