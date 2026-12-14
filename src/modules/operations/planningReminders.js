/**
 * Rappels du planning — pendant web des notifications locales programmées par
 * koumi-pay (`scheduleReminder` dans src/utils/planning.js).
 *
 * Le mobile confie l'heure au système ; un navigateur ne sait pas programmer
 * une notification à l'avance. Tant qu'un onglet KOUMI PAI est ouvert (même
 * en arrière-plan), on vérifie chaque minute les rendez-vous à venir et on
 * affiche la notification à l'heure du rappel — même titre et même texte que
 * le mobile. Un rappel n'est affiché qu'une fois, même avec plusieurs onglets.
 */
import {
  PLANNING_CHANGED_EVENT,
  REMINDER_OPTIONS,
  appointmentTimestamp,
  listPlanningAppointments,
} from './planningStore';

const FIRED_KEY = 'koumi:planning:remindersFired';
const FIRED_MAX = 200;
const CHECK_EVERY_MS = 30 * 1000;

export function notificationsSupported() {
  return typeof window !== 'undefined' && 'Notification' in window;
}

/** Demande la permission (à appeler depuis un clic). Renvoie true si accordée. */
export async function requestPlanningNotificationPermission() {
  if (!notificationsSupported()) return false;
  if (Notification.permission === 'granted') return true;
  if (Notification.permission === 'denied') return false;
  try {
    return (await Notification.requestPermission()) === 'granted';
  } catch {
    return false;
  }
}

function readFired() {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(FIRED_KEY) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** Marque le rappel comme affiché ; `false` s'il l'était déjà (autre onglet). */
function claim(key) {
  const fired = readFired();
  if (fired.includes(key)) return false;
  try {
    window.localStorage.setItem(FIRED_KEY, JSON.stringify([key, ...fired].slice(0, FIRED_MAX)));
  } catch {
    // stockage plein : au pire un rappel en double
  }
  return true;
}

async function showNotification(title, body, tag) {
  const options = { body, tag, lang: 'fr', icon: '/logo.png', data: { url: '/planning' } };
  try {
    const registration = await navigator.serviceWorker?.getRegistration?.();
    if (registration?.showNotification) {
      await registration.showNotification(title, options);
      return;
    }
  } catch {
    // pas de service worker : notification de page
  }
  try {
    const n = new Notification(title, options);
    n.onclick = () => {
      window.focus();
      if (!window.location.pathname.startsWith('/planning')) window.location.assign('/planning');
      n.close();
    };
  } catch {
    // navigateur qui refuse les notifications de page (Android) : rien à faire
  }
}

function checkReminders() {
  if (!notificationsSupported() || Notification.permission !== 'granted') return;
  const now = Date.now();
  for (const entry of listPlanningAppointments()) {
    if (!entry.reminderEnabled || entry.completed) continue;
    const reminder = REMINDER_OPTIONS.find((o) => o.key === entry.reminderKey) || REMINDER_OPTIONS[1];
    const eventAt = appointmentTimestamp(entry.date, entry.startTime);
    const triggerAt = eventAt - reminder.minutes * 60 * 1000;
    if (now < triggerAt || now >= eventAt) continue;
    const key = `${entry.id}|${entry.date}T${entry.startTime}|${reminder.key}`;
    if (!claim(key)) continue;
    showNotification(
      entry.title,
      `Rendez-vous dans ${reminder.label.replace(' avant', '')}${entry.location ? ` · ${entry.location}` : ''}`,
      `planning-${entry.id}`,
    );
  }
}

/** Démarre la surveillance des rappels ; renvoie la fonction d'arrêt. */
export function startPlanningReminders() {
  if (!notificationsSupported()) return () => {};
  checkReminders();
  const timer = window.setInterval(checkReminders, CHECK_EVERY_MS);
  const onChange = () => checkReminders();
  window.addEventListener(PLANNING_CHANGED_EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.clearInterval(timer);
    window.removeEventListener(PLANNING_CHANGED_EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}
