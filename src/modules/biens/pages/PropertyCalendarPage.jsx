/**
 * Calendrier de disponibilité d'un bien réservé sur dates (koumi-pay
 * PropertyCalendarScreen). Le vendeur bloque / débloque des dates ; les
 * réservations actives s'affichent mais ne se débloquent qu'en traitant la
 * demande. Le contrôle de chevauchement reste serveur.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { AppButton, AppToast, useToast } from '../../../components/ui';
import { PageHeader, Spinner } from '../../../components/layout/ModulePage';
import { INPUT } from '../../../components/boutique/productForm/FormParts';
import { toApiDate } from '../../../utils/format';
import { BiensPage } from '../BiensPage';
import { blockPropertyPeriod, getProperty, getPropertyBlockedPeriods, getPropertyRequests, unblockPropertyPeriod } from '../api';
import { errorMessage, formatDay, modulePaths, pageOf } from '../constants';
import { ConfirmDialog, Section } from '../components/Common';
import { MonthCalendar } from '../components/MonthCalendar';
import { eachDay } from '../calendarDays';

const ACTIVE_REQUEST_STATUSES = ['pending', 'confirmed', 'in_progress'];
const MAX_PAGES = 30;

/** Toutes les demandes du bien (pages de 100, on suit `next`). */
async function fetchAllRequests(propertyId) {
  const rows = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const { results, next } = pageOf(await getPropertyRequests({ propertyId, page, pageSize: 100 }));
    rows.push(...results);
    if (!next) break;
  }
  return rows;
}

function Legend({ className, label }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted">
      <span className={`size-3 rounded ${className}`} />
      {label}
    </span>
  );
}

function PropertyCalendar({ propertyId, variant }) {
  const P = modulePaths(variant);
  const { toast, showToast } = useToast();
  const todayKey = toApiDate(new Date());
  const [title, setTitle] = useState('');
  const [blocked, setBlocked] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [range, setRange] = useState({ start: null, end: null });
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [toUnblock, setToUnblock] = useState(null);
  const [unblocking, setUnblocking] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      const [periodsRes, requests, propRes] = await Promise.all([
        getPropertyBlockedPeriods(propertyId),
        fetchAllRequests(propertyId),
        getProperty(propertyId).catch(() => null),
      ]);
      const periods = periodsRes?.data ?? periodsRes;
      setBlocked(Array.isArray(periods) ? periods : []);
      setBookings(requests.filter((r) => r.start_date && r.end_date && ACTIVE_REQUEST_STATUSES.includes(r.status)));
      const prop = propRes?.data ?? propRes;
      if (prop?.title) setTitle(prop.title);
    } catch (e) {
      setError(errorMessage(e, 'Impossible de charger le calendrier.'));
    } finally {
      setLoading(false);
    }
  }, [propertyId]);

  useEffect(() => {
    load();
  }, [load]);

  const marks = useMemo(() => {
    const next = {};
    bookings.forEach((b) => eachDay(b.start_date, b.end_date).forEach((d) => (next[d] = 'booked')));
    blocked.forEach((p) => eachDay(p.start_date, p.end_date).forEach((d) => (next[d] = 'blocked')));
    if (range.start) eachDay(range.start, range.end || range.start).forEach((d) => (next[d] = 'selected'));
    return next;
  }, [blocked, bookings, range]);

  function onDayPress(key) {
    setRange((prev) => {
      if (!prev.start || prev.end) return { start: key, end: null };
      if (key < prev.start) return { start: key, end: null };
      return { start: prev.start, end: key };
    });
  }

  async function handleBlock() {
    if (!range.start || saving) return;
    setSaving(true);
    try {
      await blockPropertyPeriod(propertyId, { startDate: range.start, endDate: range.end || range.start, reason: reason.trim() });
      setRange({ start: null, end: null });
      setReason('');
      showToast({ message: 'Dates bloquées.', type: 'success' });
      await load();
    } catch (e) {
      showToast({ message: errorMessage(e, 'Cette période ne peut pas être bloquée.'), type: 'error', duration: 6000 });
    } finally {
      setSaving(false);
    }
  }

  async function handleUnblock() {
    setUnblocking(true);
    try {
      await unblockPropertyPeriod(propertyId, toUnblock.id);
      setToUnblock(null);
      await load();
    } catch (e) {
      setToUnblock(null);
      showToast({ message: errorMessage(e, 'Déblocage impossible.'), type: 'error', duration: 5000 });
    } finally {
      setUnblocking(false);
    }
  }

  if (loading) {
    return (
      <>
        <PageHeader title="Calendrier de disponibilité" backTo={P.detail(propertyId)} />
        <Spinner />
      </>
    );
  }

  return (
    <>
      <PageHeader title="Calendrier de disponibilité" subtitle={title} backTo={P.detail(propertyId)} />
      {error ? <p className="text-sm text-danger bg-danger-bg-soft border border-danger-border rounded-xl px-3 py-2.5 mb-4">{error}</p> : null}

      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-start">
        <Section>
          <MonthCalendar marks={marks} minKey={todayKey} todayKey={todayKey} onDayPress={onDayPress} />
          <div className="flex flex-wrap gap-4 mt-4">
            <Legend className="bg-[#F87171]" label="Bloqué par vous" />
            <Legend className="bg-navy" label="Réservé" />
            <Legend className="bg-emerald" label="Sélection" />
          </div>
        </Section>

        <div className="flex flex-col gap-4">
          <Section title="Bloquer des dates">
            <p className="text-sm text-muted">
              {range.start
                ? range.end
                  ? `Du ${formatDay(range.start)} au ${formatDay(range.end)}`
                  : `Le ${formatDay(range.start)} — cliquez une date de fin pour étendre`
                : 'Cliquez une date de début puis une date de fin dans le calendrier.'}
            </p>
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Motif (optionnel) : travaux, usage personnel…"
              className={`${INPUT} mt-3`}
            />
            <div className="flex gap-2 mt-3">
              <AppButton
                className="flex-1"
                label="Bloquer ces dates"
                icon={<span>🚫</span>}
                disabled={!range.start}
                loading={saving}
                onPress={handleBlock}
              />
              {range.start ? <AppButton variant="ghost" label="Effacer" onPress={() => setRange({ start: null, end: null })} /> : null}
            </div>
          </Section>

          <Section title="Périodes bloquées">
            {!blocked.length ? (
              <p className="text-sm text-muted">Aucune période bloquée : toutes les dates libres sont réservables.</p>
            ) : (
              blocked.map((period) => (
                <div key={period.id} className="flex items-center gap-3 py-2 border-t border-border first:border-t-0">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-navy">
                      {formatDay(period.start_date)} → {formatDay(period.end_date)}
                    </p>
                    {period.reason ? <p className="text-xs text-muted">{period.reason}</p> : null}
                  </div>
                  <AppButton size="sm" variant="ghost" label="Débloquer" onPress={() => setToUnblock(period)} />
                </div>
              ))
            )}
          </Section>

          {bookings.length ? (
            <Section title="Réservations en cours">
              {bookings.map((b) => (
                <div key={b.id} className="py-2 border-t border-border first:border-t-0">
                  <p className="text-sm font-semibold text-navy">
                    {formatDay(b.start_date)} → {formatDay(b.end_date)}
                  </p>
                  <p className="text-xs text-muted">
                    {b.customer_name} · {b.status_label || b.status}
                  </p>
                </div>
              ))}
            </Section>
          ) : null}
        </div>
      </div>

      <ConfirmDialog
        visible={Boolean(toUnblock)}
        title="Débloquer ces dates"
        message={
          toUnblock
            ? `Du ${formatDay(toUnblock.start_date)} au ${formatDay(toUnblock.end_date)} : les clients pourront à nouveau réserver.`
            : ''
        }
        confirmText="Débloquer"
        destructive
        busy={unblocking}
        onConfirm={handleUnblock}
        onClose={() => !unblocking && setToUnblock(null)}
      />
      <AppToast {...toast} />
    </>
  );
}

export function PropertyCalendarPage({ variant = 'biens' }) {
  const { propertyId } = useParams();
  return <BiensPage variant={variant}>{() => <PropertyCalendar propertyId={propertyId} variant={variant} />}</BiensPage>;
}
