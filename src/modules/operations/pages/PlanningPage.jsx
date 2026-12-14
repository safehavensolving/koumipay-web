/**
 * Planning — portage de koumi-pay/src/screens/PlanningScreen.js.
 *
 * Agenda local : vues Jour / Semaine / Mois, filtres (Aujourd'hui, Cette
 * semaine, Ce mois, Terminés, En attente), ajout / modification /
 * suppression, « Marquer terminé ». Enregistré dans ce navigateur
 * (localStorage), comme le mobile l'enregistre sur le téléphone.
 *
 * Rappels comme sur le mobile (« Activer rappel », 10 min à 1 jour avant) :
 * notification du navigateur, affichée tant qu'un onglet KOUMI PAI est ouvert
 * (voir planningReminders.js).
 */
import { useCallback, useMemo, useState } from 'react';
import { ModulePage, PageHeader, Chip } from '../../../components/layout/ModulePage';
import { AppButton, AppCard, AppModal, AppToast, ConfirmModal, useToast } from '../../../components/ui';
import {
  getWeekDates,
  isDateBetween,
  listPlanningAppointments,
  monthBounds,
  monthGrid,
  REMINDER_OPTIONS,
  removePlanningAppointment,
  savePlanningAppointment,
  setPlanningAppointmentCompleted,
  shiftMonth,
  todayKey,
} from '../planningStore';
import { requestPlanningNotificationPermission } from '../planningReminders';

const VIEW_OPTIONS = [
  { key: 'day', label: 'Jour' },
  { key: 'week', label: 'Semaine' },
  { key: 'month', label: 'Mois' },
];

const FILTER_OPTIONS = [
  { key: 'today', label: "Aujourd'hui" },
  { key: 'week', label: 'Cette semaine' },
  { key: 'month', label: 'Ce mois' },
  { key: 'done', label: 'Terminés' },
  { key: 'pending', label: 'En attente' },
];

const WEEKDAY_LABELS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
const GROUP_PAGE = 20;

const emptyForm = (date) => ({
  id: null,
  title: '',
  date,
  startTime: '09:00',
  endTime: '10:00',
  location: '',
  notes: '',
  reminderEnabled: true,
  reminderKey: '30m',
  completed: false,
});

function formatHeaderDate(dateKey) {
  const d = new Date(`${dateKey}T12:00:00`);
  if (Number.isNaN(d.getTime())) return dateKey;
  return d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
}

function formatMonth(dateKey) {
  const d = new Date(`${dateKey}T12:00:00`);
  return Number.isNaN(d.getTime()) ? dateKey : d.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
}

function SectionCard({ title, subtitle, icon, children }) {
  return (
    <AppCard>
      <p className="flex items-center gap-2 text-[15px] font-semibold text-navy">
        {icon ? <span>{icon}</span> : null}
        {title}
      </p>
      {subtitle ? <p className="text-xs text-muted mt-1 mb-3">{subtitle}</p> : <div className="mb-3" />}
      {children}
    </AppCard>
  );
}

function SummaryTile({ label, value, accent, active, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex-1 rounded-2xl border p-3.5 text-left cursor-pointer transition ${
        active ? 'bg-navy border-navy' : 'bg-white border-border hover:bg-light-gray'
      }`}
    >
      <p className={`text-xs ${active ? 'text-white/70' : 'text-muted'}`}>{label}</p>
      <p className="text-2xl font-bold mt-1" style={{ color: active ? '#FFFFFF' : accent }}>
        {value}
      </p>
    </button>
  );
}

function AppointmentCard({ item, onEdit, onDelete, onToggleDone }) {
  return (
    <div className="rounded-2xl border border-border bg-white p-3.5">
      <div className="flex items-start gap-3">
        <div className="flex-1 min-w-0">
          <p className="text-xs font-semibold text-emerald">
            {item.startTime} - {item.endTime}
          </p>
          <p className="text-[15px] font-semibold text-navy break-words">{item.title}</p>
          <p className="text-xs text-muted capitalize">{formatHeaderDate(item.date)}</p>
        </div>
        <span
          className={`shrink-0 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
            item.completed ? 'bg-success-bg text-emerald' : 'bg-amber-50 text-amber-600'
          }`}
        >
          {item.completed ? '✓ Terminé' : '🕒 En attente'}
        </span>
      </div>
      {item.location ? <p className="text-xs text-muted mt-2">📍 {item.location}</p> : null}
      {item.notes ? <p className="text-xs text-muted mt-1 whitespace-pre-line">📝 {item.notes}</p> : null}
      {item.reminderEnabled ? (
        <p className="text-xs text-muted mt-1">
          🔔 Rappel : {REMINDER_OPTIONS.find((option) => option.key === item.reminderKey)?.label || '30 min avant'}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2 mt-3">
        <button
          type="button"
          onClick={() => onEdit(item)}
          className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-navy hover:bg-light-gray cursor-pointer"
        >
          ✏️ Modifier
        </button>
        <button
          type="button"
          onClick={() => onToggleDone(item)}
          className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-navy hover:bg-light-gray cursor-pointer"
        >
          {item.completed ? '↺ Réactiver' : '✓ Marquer terminé'}
        </button>
        <button
          type="button"
          onClick={() => onDelete(item)}
          className="ml-auto rounded-lg border border-danger/30 px-3 py-1.5 text-xs text-danger hover:bg-danger-bg cursor-pointer"
          aria-label="Supprimer"
        >
          🗑️
        </button>
      </div>
    </div>
  );
}

function MonthCalendar({ selectedDate, onSelect, onShift, marks }) {
  const today = todayKey();
  const weeks = monthGrid(selectedDate);
  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <button type="button" onClick={() => onShift(-1)} className="size-8 rounded-lg hover:bg-light-gray text-emerald cursor-pointer" aria-label="Mois précédent">
          ‹
        </button>
        <p className="text-sm font-bold text-navy capitalize">{formatMonth(selectedDate)}</p>
        <button type="button" onClick={() => onShift(1)} className="size-8 rounded-lg hover:bg-light-gray text-emerald cursor-pointer" aria-label="Mois suivant">
          ›
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center">
        {WEEKDAY_LABELS.map((l) => (
          <span key={l} className="text-[11px] font-semibold text-muted py-1">
            {l}
          </span>
        ))}
        {weeks.flat().map((date, i) =>
          date ? (
            <button
              key={date}
              type="button"
              onClick={() => onSelect(date)}
              className={`relative h-10 rounded-lg text-sm cursor-pointer ${
                date === selectedDate
                  ? 'bg-navy text-white font-semibold'
                  : date === today
                    ? 'text-emerald font-semibold hover:bg-light-gray'
                    : 'text-navy hover:bg-light-gray'
              }`}
            >
              {Number(date.slice(-2))}
              {marks[date] ? (
                <span className="absolute bottom-1 left-1/2 -translate-x-1/2 size-1.5 rounded-full" style={{ backgroundColor: marks[date] }} />
              ) : null}
            </button>
          ) : (
            <span key={`empty-${i}`} />
          )
        )}
      </div>
    </div>
  );
}

const inputClass =
  'w-full rounded-xl border border-border bg-white px-3.5 py-2.5 text-[15px] text-navy placeholder:text-muted outline-none focus:border-emerald';

function Planning({ shop }) {
  const { toast, showToast } = useToast();
  const [appointments, setAppointments] = useState(() => listPlanningAppointments());
  const [viewMode, setViewMode] = useState('day');
  const [filterKey, setFilterKey] = useState('today');
  const [selectedDate, setSelectedDate] = useState(todayKey());
  const [modalVisible, setModalVisible] = useState(false);
  const [form, setForm] = useState(() => emptyForm(todayKey()));
  const [formError, setFormError] = useState('');
  const [toDelete, setToDelete] = useState(null);
  const [visibleGroups, setVisibleGroups] = useState(GROUP_PAGE);

  const reload = useCallback(() => setAppointments(listPlanningAppointments()), []);

  function storageFailed() {
    showToast({ message: "Ce navigateur refuse d'enregistrer le planning (navigation privée ?).", type: 'error', duration: 4500 });
  }

  const weekDates = useMemo(() => getWeekDates(selectedDate), [selectedDate]);
  const monthRange = useMemo(() => monthBounds(selectedDate), [selectedDate]);

  const visibleAppointments = useMemo(() => {
    const today = todayKey();
    return appointments.filter((item) => {
      if (filterKey === 'done') return item.completed;
      if (filterKey === 'pending') return !item.completed;
      if (filterKey === 'today') return item.date === today;
      if (filterKey === 'week') return isDateBetween(item.date, weekDates[0], weekDates[6]);
      if (filterKey === 'month') return isDateBetween(item.date, monthRange.start, monthRange.end);
      return true;
    });
  }, [appointments, filterKey, monthRange.end, monthRange.start, weekDates]);

  const dateScoped = useMemo(() => {
    // Filtres de statut : toutes les dates.
    if (filterKey === 'pending' || filterKey === 'done') return visibleAppointments;
    if (viewMode === 'day') return visibleAppointments.filter((item) => item.date === selectedDate);
    if (viewMode === 'week') return visibleAppointments.filter((item) => weekDates.includes(item.date));
    return visibleAppointments.filter((item) => isDateBetween(item.date, monthRange.start, monthRange.end));
  }, [filterKey, monthRange.end, monthRange.start, selectedDate, viewMode, visibleAppointments, weekDates]);

  const groupedList = useMemo(() => {
    const grouped = new Map();
    dateScoped.forEach((item) => {
      grouped.set(item.date, [...(grouped.get(item.date) || []), item]);
    });
    return Array.from(grouped.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [dateScoped]);

  const marks = useMemo(() => {
    const m = {};
    appointments.forEach((item) => {
      if (!m[item.date] || !item.completed) m[item.date] = item.completed ? '#16A34A' : '#F59E0B';
    });
    return m;
  }, [appointments]);

  const pendingCount = appointments.filter((item) => !item.completed).length;
  const todayCount = appointments.filter((item) => item.date === todayKey()).length;

  function resetWindow(fn) {
    return (...args) => {
      setVisibleGroups(GROUP_PAGE);
      fn(...args);
    };
  }

  function openCreate() {
    setForm(emptyForm(selectedDate));
    setFormError('');
    setModalVisible(true);
  }

  function openEdit(item) {
    setForm({
      id: item.id,
      title: item.title,
      date: item.date,
      startTime: item.startTime,
      endTime: item.endTime,
      location: item.location || '',
      notes: item.notes || '',
      completed: Boolean(item.completed),
      reminderEnabled: item.reminderEnabled,
      reminderKey: item.reminderKey,
      createdAt: item.createdAt,
    });
    setFormError('');
    setModalVisible(true);
  }

  async function handleSave() {
    if (!String(form.title || '').trim()) return setFormError('Ajoutez un titre clair pour ce rendez-vous.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(form.date || ''))) return setFormError('Date invalide : utilisez le format AAAA-MM-JJ.');
    if (!/^\d{2}:\d{2}$/.test(String(form.startTime || '')) || !/^\d{2}:\d{2}$/.test(String(form.endTime || ''))) {
      return setFormError('Heures invalides : utilisez le format HH:MM.');
    }
    if (form.endTime <= form.startTime) return setFormError("L'heure de fin doit être après l'heure de début.");
    if (form.reminderEnabled && !(await requestPlanningNotificationPermission())) {
      showToast({
        message:
          "Le rendez-vous sera enregistré, mais le rappel ne pourra pas être envoyé tant que la permission des notifications n'est pas accordée.",
        type: 'error',
        duration: 6000,
      });
    }
    if (!savePlanningAppointment(form)) return storageFailed();
    reload();
    setModalVisible(false);
    return undefined;
  }

  function confirmDelete() {
    if (!toDelete) return;
    if (!removePlanningAppointment(toDelete.id)) storageFailed();
    setToDelete(null);
    reload();
  }

  function toggleDone(item) {
    if (!setPlanningAppointmentCompleted(item.id, !item.completed)) storageFailed();
    reload();
  }

  const setField = (key) => (e) => setForm((prev) => ({ ...prev, [key]: e.target.value }));

  return (
    <>
      <PageHeader
        title="Planning"
        subtitle={shop.name}
        actions={<AppButton label="Ajouter un rendez-vous" icon="＋" size="sm" onPress={openCreate} />}
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,360px)_1fr] items-start">
        <div className="flex flex-col gap-4 min-w-0">
          <SectionCard title="Aujourd'hui" subtitle="Organisez vos journées, notez vos rendez-vous et évitez les oublis." icon="📅">
            <div className="flex gap-2">
              <SummaryTile
                label="Rendez-vous du jour"
                value={String(todayCount)}
                accent="#16A34A"
                active={filterKey === 'today'}
                onClick={resetWindow(() => setFilterKey('today'))}
              />
              <SummaryTile
                label="En attente"
                value={String(pendingCount)}
                accent="#D97706"
                active={filterKey === 'pending'}
                onClick={resetWindow(() => setFilterKey('pending'))}
              />
            </div>
            <div className="flex gap-2 mt-3">
              {VIEW_OPTIONS.map((o) => (
                <Chip key={o.key} active={viewMode === o.key} onClick={resetWindow(() => setViewMode(o.key))}>
                  {o.label}
                </Chip>
              ))}
            </div>
          </SectionCard>

          <SectionCard title="Rendez-vous & filtres" subtitle="Affichez votre agenda selon la période ou l'état des activités." icon="🎛️">
            <div className="flex flex-wrap gap-2">
              {FILTER_OPTIONS.map((o) => (
                <Chip key={o.key} active={filterKey === o.key} onClick={resetWindow(() => setFilterKey(o.key))}>
                  {o.label}
                </Chip>
              ))}
            </div>
          </SectionCard>

          <SectionCard
            title="Agenda"
            subtitle={viewMode === 'month' ? 'Sélectionnez une date sur le mois.' : formatHeaderDate(selectedDate)}
            icon="🗓️"
          >
            {viewMode === 'month' ? (
              <MonthCalendar
                selectedDate={selectedDate}
                marks={marks}
                onSelect={resetWindow(setSelectedDate)}
                onShift={resetWindow((delta) => setSelectedDate((d) => shiftMonth(d, delta)))}
              />
            ) : (
              <div className="grid grid-cols-7 gap-1">
                {weekDates.map((date, index) => {
                  const active = selectedDate === date;
                  return (
                    <button
                      key={date}
                      type="button"
                      onClick={resetWindow(() => setSelectedDate(date))}
                      className={`relative flex flex-col items-center rounded-xl py-2 cursor-pointer ${
                        active ? 'bg-navy text-white' : 'bg-light-gray text-navy hover:bg-neutral-bg'
                      }`}
                    >
                      <span className={`text-[10px] ${active ? 'text-white/70' : 'text-muted'}`}>{WEEKDAY_LABELS[index]}</span>
                      <span className="text-sm font-bold">{Number(date.slice(-2))}</span>
                      {marks[date] ? <span className="size-1.5 rounded-full mt-0.5" style={{ backgroundColor: marks[date] }} /> : null}
                    </button>
                  );
                })}
              </div>
            )}
          </SectionCard>

          <p className="text-xs text-muted px-1">
            Le planning est enregistré dans ce navigateur uniquement. Les rappels s&apos;affichent tant qu&apos;un onglet KOUMI PAI
            reste ouvert sur cet appareil.
          </p>
        </div>

        <SectionCard
          title="Liste des rendez-vous"
          subtitle={dateScoped.length ? `${dateScoped.length} activité(s) visibles` : 'Aucun rendez-vous sur cette période.'}
          icon="📋"
        >
          {groupedList.length ? (
            <div className="flex flex-col gap-5">
              {groupedList.slice(0, visibleGroups).map(([date, items]) => (
                <div key={date}>
                  <p className="text-xs font-semibold text-muted uppercase tracking-wide mb-2">{formatHeaderDate(date)}</p>
                  <div className="flex flex-col gap-2">
                    {items.map((item) => (
                      <AppointmentCard key={item.id} item={item} onEdit={openEdit} onDelete={setToDelete} onToggleDone={toggleDone} />
                    ))}
                  </div>
                </div>
              ))}
              {groupedList.length > visibleGroups ? (
                <button
                  type="button"
                  onClick={() => setVisibleGroups((n) => n + GROUP_PAGE)}
                  className="self-center px-4 py-2 rounded-xl border border-border bg-white text-sm font-medium text-navy hover:bg-light-gray cursor-pointer"
                >
                  Voir plus ({groupedList.length - visibleGroups} journées restantes)
                </button>
              ) : null}
            </div>
          ) : (
            <div className="flex flex-col items-center text-center py-8 gap-2">
              <span className="text-3xl">🗓️</span>
              <p className="text-sm font-semibold text-navy">Aucun rendez-vous trouvé</p>
              <p className="text-xs text-muted max-w-xs">Ajoutez vos rendez-vous personnels, rappels et activités importantes ici.</p>
            </div>
          )}
        </SectionCard>
      </div>

      <AppModal
        visible={modalVisible}
        onClose={() => setModalVisible(false)}
        title={form.id ? 'Modifier le rendez-vous' : 'Nouveau rendez-vous'}
        scrollable
      >
        <div className="flex flex-col gap-3.5">
          <div>
            <label className="block text-sm font-medium text-navy mb-1.5">Titre du rendez-vous</label>
            <input className={inputClass} value={form.title} onChange={setField('title')} placeholder="Rencontre fournisseur" />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-sm font-medium text-navy mb-1.5">Date</label>
              <input type="date" className={inputClass} value={form.date} onChange={setField('date')} />
            </div>
            <div>
              <label className="block text-sm font-medium text-navy mb-1.5">Lieu</label>
              <input className={inputClass} value={form.location} onChange={setField('location')} placeholder="Optionnel" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-sm font-medium text-navy mb-1.5">Heure début</label>
              <input type="time" className={inputClass} value={form.startTime} onChange={setField('startTime')} />
            </div>
            <div>
              <label className="block text-sm font-medium text-navy mb-1.5">Heure fin</label>
              <input type="time" className={inputClass} value={form.endTime} onChange={setField('endTime')} />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-navy mb-1.5">Description / note</label>
            <textarea rows={3} className={inputClass} value={form.notes} onChange={setField('notes')} placeholder="Ajoutez une note utile pour ce rendez-vous" />
          </div>
          <div className="flex items-start gap-3">
            <div className="flex-1">
              <p className="text-sm font-semibold text-navy">Activer rappel</p>
              <p className="text-xs text-muted">Recevoir une notification avant le rendez-vous.</p>
            </div>
            <input
              type="checkbox"
              aria-label="Activer rappel"
              className="mt-1 size-5 accent-emerald cursor-pointer"
              checked={Boolean(form.reminderEnabled)}
              onChange={(e) => setForm((prev) => ({ ...prev, reminderEnabled: e.target.checked }))}
            />
          </div>
          {form.reminderEnabled ? (
            <div className="flex flex-wrap gap-2">
              {REMINDER_OPTIONS.map((option) => (
                <Chip
                  key={option.key}
                  active={form.reminderKey === option.key}
                  onClick={() => setForm((prev) => ({ ...prev, reminderKey: option.key }))}
                >
                  {option.label}
                </Chip>
              ))}
            </div>
          ) : null}
          {formError ? <p className="text-sm text-danger">{formError}</p> : null}
          <div className="flex gap-2 mt-1">
            <AppButton label="Fermer" variant="ghost" className="flex-1" onPress={() => setModalVisible(false)} />
            <AppButton label="Enregistrer" className="flex-1" onPress={handleSave} />
          </div>
        </div>
      </AppModal>

      <ConfirmModal
        visible={Boolean(toDelete)}
        title="Supprimer ce rendez-vous ?"
        message="Cette action est irréversible."
        confirmText="Supprimer"
        destructive
        onConfirm={confirmDelete}
        onClose={() => setToDelete(null)}
      />
      <AppToast {...toast} />
    </>
  );
}

export function PlanningPage() {
  return <ModulePage wide>{(shop) => <Planning shop={shop} />}</ModulePage>;
}
