/**
 * Planning local — version web de koumi-pay/src/utils/planning.js.
 *
 * Comme sur le mobile, le planning ne passe pas par le serveur : il vit dans
 * le navigateur (localStorage au lieu d'AsyncStorage), donc il n'est partagé
 * ni avec le téléphone, ni avec un autre ordinateur.
 *
 * **Pas de rappel** : le mobile programme une notification locale
 * (expo-notifications) avant chaque rendez-vous ; un site ne peut pas
 * réveiller l'ordinateur à l'heure dite, onglet fermé. Le champ
 * `reminderEnabled` est conservé pour garder le même format de données.
 */
const PLANNING_STORAGE_KEY = 'koumi_pay_planning_v1';

function pad2(value) {
  return String(value).padStart(2, '0');
}

/** Date locale AAAA-MM-JJ d'un objet Date (jamais toISOString : UTC). */
export function dateKeyOf(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function todayKey() {
  return dateKeyOf(new Date());
}

function normalizeTime(value, fallback) {
  const match = String(value || fallback || '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return fallback;
  const hours = Math.max(0, Math.min(23, Number(match[1])));
  const minutes = Math.max(0, Math.min(59, Number(match[2])));
  return `${pad2(hours)}:${pad2(minutes)}`;
}

function normalizeDate(value) {
  const raw = String(value || '').trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : todayKey();
}

function toTimestamp(date, time) {
  const [year, month, day] = normalizeDate(date).split('-').map(Number);
  const [hours, minutes] = normalizeTime(time, '09:00').split(':').map(Number);
  return new Date(year, month - 1, day, hours, minutes, 0, 0).getTime();
}

function createPlanningId() {
  return `plan_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function compareEntries(a, b) {
  return toTimestamp(a.date, a.startTime) - toTimestamp(b.date, b.startTime);
}

function normalizeEntry(entry) {
  return {
    id: entry?.id || createPlanningId(),
    title: String(entry?.title || '').trim(),
    date: normalizeDate(entry?.date),
    startTime: normalizeTime(entry?.startTime, '09:00'),
    endTime: normalizeTime(entry?.endTime, '10:00'),
    location: String(entry?.location || '').trim(),
    notes: String(entry?.notes || '').trim(),
    reminderEnabled: Boolean(entry?.reminderEnabled),
    reminderKey: entry?.reminderKey || '30m',
    completed: Boolean(entry?.completed),
    notificationId: null,
    createdAt: entry?.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

function readEntries() {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(PLANNING_STORAGE_KEY) || '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed.map((e) => ({ ...normalizeEntry(e), updatedAt: e?.updatedAt || null })).sort(compareEntries);
  } catch {
    return [];
  }
}

/** `false` si le navigateur refuse d'écrire (navigation privée, quota). */
function writeEntries(entries) {
  try {
    window.localStorage.setItem(PLANNING_STORAGE_KEY, JSON.stringify([...entries].sort(compareEntries)));
    return true;
  } catch {
    return false;
  }
}

export function listPlanningAppointments() {
  return readEntries();
}

export function savePlanningAppointment(input) {
  const entries = readEntries();
  const next = normalizeEntry(input);
  const previous = entries.find((item) => item.id === next.id);
  const merged = { ...next, createdAt: previous?.createdAt || next.createdAt };
  const updated = previous ? entries.map((item) => (item.id === merged.id ? merged : item)) : [...entries, merged];
  return writeEntries(updated);
}

export function removePlanningAppointment(id) {
  return writeEntries(readEntries().filter((item) => item.id !== id));
}

export function setPlanningAppointmentCompleted(id, completed) {
  const entries = readEntries();
  return writeEntries(entries.map((item) => (item.id === id ? normalizeEntry({ ...item, completed }) : item)));
}

export function getWeekDates(anchorKey) {
  const [year, month, day] = normalizeDate(anchorKey).split('-').map(Number);
  const base = new Date(year, month - 1, day);
  const dayIndex = base.getDay();
  const mondayOffset = dayIndex === 0 ? -6 : 1 - dayIndex;
  return Array.from({ length: 7 }, (_, index) => {
    const current = new Date(year, month - 1, day + mondayOffset + index);
    return dateKeyOf(current);
  });
}

export function monthBounds(anchorKey) {
  const [year, month] = normalizeDate(anchorKey).split('-').map(Number);
  const endDate = new Date(year, month, 0);
  return { start: `${year}-${pad2(month)}-01`, end: `${year}-${pad2(month)}-${pad2(endDate.getDate())}` };
}

export function isDateBetween(date, start, end) {
  return date >= start && date <= end;
}

/** Grille du mois (lundi en premier) : semaines de 7 cases, `null` hors mois. */
export function monthGrid(anchorKey) {
  const [year, month] = normalizeDate(anchorKey).split('-').map(Number);
  const first = new Date(year, month - 1, 1);
  const daysInMonth = new Date(year, month, 0).getDate();
  const lead = (first.getDay() + 6) % 7;
  const cells = Array.from({ length: lead }, () => null);
  for (let d = 1; d <= daysInMonth; d += 1) cells.push(`${year}-${pad2(month)}-${pad2(d)}`);
  while (cells.length % 7) cells.push(null);
  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

export function shiftMonth(anchorKey, delta) {
  const [year, month] = normalizeDate(anchorKey).split('-').map(Number);
  return dateKeyOf(new Date(year, month - 1 + delta, 1));
}
