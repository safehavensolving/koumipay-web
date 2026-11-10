/** Briques d'affichage communes aux écrans Biens / Hôtel. */
import { Link } from 'react-router-dom';
import { AppButton, AppModal } from '../../../components/ui';
import { Chip } from '../../../components/layout/ModulePage';
import { resolveApiAssetUrl } from '../../../api/client';
import { formatViews } from '../../../utils/format';
import { AVAILABILITY_TONES, MODERATION_TONES } from '../constants';

export function Tag({ className = 'bg-neutral-bg text-muted', children }) {
  return <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${className}`}>{children}</span>;
}

export function StatChip({ icon, value, label, valueClass = 'text-navy' }) {
  return (
    <div className="bg-white border border-border rounded-2xl px-3 py-3 flex flex-col items-center text-center min-w-0">
      <span className="text-lg" aria-hidden>
        {icon}
      </span>
      <span className={`text-xl font-bold ${valueClass}`}>{value}</span>
      <span className="text-xs text-muted truncate max-w-full">{label}</span>
    </div>
  );
}

export function Shortcut({ icon, label, to }) {
  return (
    <Link
      to={to}
      className="bg-white border border-border rounded-2xl px-3 py-3 flex items-center gap-2 text-sm font-medium text-navy hover:bg-light-gray min-w-0"
    >
      <span aria-hidden>{icon}</span>
      <span className="truncate">{label}</span>
    </Link>
  );
}

/** Statut temps réel d'une chambre : Disponible · Occupée jusqu'au … · Bientôt libre. */
const OCCUPANCY_TONES = {
  available: { dot: 'bg-[#16A34A]', box: 'bg-[#ECFDF5] text-[#166534]' },
  occupied: { dot: 'bg-[#DC2626]', box: 'bg-[#FEF2F2] text-[#991B1B]' },
  soon_free: { dot: 'bg-[#F97316]', box: 'bg-[#FFF7ED] text-[#9A3412]' },
};

export function RoomOccupancyBadge({ occupancy }) {
  if (!occupancy?.status) return null;
  const tone = OCCUPANCY_TONES[occupancy.status] || OCCUPANCY_TONES.available;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold w-fit ${tone.box}`}>
      <span className={`size-2 rounded-full ${tone.dot}`} />
      {occupancy.display || occupancy.label}
    </span>
  );
}

/**
 * Carte d'un bien / d'une chambre. Prix formaté par le serveur
 * (`price_display`), jamais reconstruit ici.
 */
export function PropertyCard({ item, to, isHotel, onMore, action }) {
  const photo = item.primary_photo_url ? resolveApiAssetUrl(item.primary_photo_url) : '';
  return (
    <div className="bg-white border border-border rounded-2xl p-3 flex gap-3 items-start hover:shadow-md transition">
      <Link to={to} className="flex gap-3 flex-1 min-w-0">
        {photo ? (
          <img src={photo} alt="" className="size-20 sm:size-24 rounded-xl object-cover bg-neutral-bg flex-shrink-0" />
        ) : (
          <div className="size-20 sm:size-24 rounded-xl bg-neutral-bg flex items-center justify-center text-3xl flex-shrink-0">
            {isHotel ? '🛏️' : '🏠'}
          </div>
        )}
        <div className="flex-1 min-w-0 flex flex-col gap-1">
          <p className="text-[15px] font-semibold text-navy truncate">{item.title}</p>
          <p className="text-xs text-muted truncate">{item.type_label}</p>
          <p className="text-sm font-bold text-emerald">{item.price_display}</p>
          {item.city && !isHotel ? <p className="text-xs text-muted truncate">📍 {item.city}</p> : null}
          {isHotel && item.occupancy ? <RoomOccupancyBadge occupancy={item.occupancy} /> : null}
          <div className="flex flex-wrap gap-1.5 mt-0.5">
            <Tag className={AVAILABILITY_TONES[item.availability]}>{item.availability_label}</Tag>
            <Tag className={MODERATION_TONES[item.moderation_status]}>{item.moderation_label}</Tag>
            {item.requests_count > 0 ? <Tag className="bg-info-bg text-info-text">📥 {item.requests_count}</Tag> : null}
            <Tag>👁 {formatViews(item.views_count)}</Tag>
          </div>
        </div>
      </Link>
      <div className="flex flex-col items-end gap-2 flex-shrink-0">
        {onMore ? (
          <button
            type="button"
            onClick={onMore}
            aria-label="Changer la disponibilité"
            className="size-8 rounded-lg text-muted hover:bg-light-gray cursor-pointer"
          >
            ⋮
          </button>
        ) : null}
        {action}
      </div>
    </div>
  );
}

export function SearchBar({ value, onChange, onSubmit, placeholder }) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit?.();
      }}
      className="flex items-center gap-2 bg-white border border-border rounded-xl px-3 py-2.5 focus-within:border-emerald"
    >
      <span className="text-muted" aria-hidden>
        🔍
      </span>
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="flex-1 min-w-0 outline-none bg-transparent text-sm text-navy placeholder:text-muted"
      />
      {value ? (
        <button
          type="button"
          onClick={() => {
            onChange('');
            onSubmit?.('');
          }}
          className="text-muted text-sm cursor-pointer"
          aria-label="Effacer"
        >
          ✕
        </button>
      ) : null}
    </form>
  );
}

export function FilterChips({ filters, value, onChange }) {
  return (
    <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
      {filters.map((f) => (
        <Chip key={f.key || 'all'} active={f.key === value} onClick={() => onChange(f.key)}>
          {f.label}
        </Chip>
      ))}
    </div>
  );
}

export function LoadMore({ hasMore, loading, onPress }) {
  if (!hasMore) return null;
  return (
    <div className="flex justify-center py-3">
      <button
        type="button"
        onClick={onPress}
        disabled={loading}
        className="px-4 py-2 rounded-xl border border-border bg-white text-sm text-navy font-medium cursor-pointer hover:bg-light-gray disabled:opacity-60"
      >
        {loading ? 'Chargement…' : 'Voir plus'}
      </button>
    </div>
  );
}

export function ErrorState({ message, onRetry }) {
  return (
    <div className="bg-white border border-border rounded-2xl p-8 text-center">
      <p className="text-3xl">📡</p>
      <p className="text-base font-semibold text-navy mt-2">Connexion impossible</p>
      <p className="text-sm text-muted mt-1">{message}</p>
      {onRetry ? (
        <button type="button" onClick={onRetry} className="mt-4 px-4 py-2 rounded-xl bg-emerald text-white text-sm font-medium cursor-pointer">
          Réessayer
        </button>
      ) : null}
    </div>
  );
}

/** Choix d'une valeur dans une liste (remplace la feuille d'actions mobile). */
export function OptionsModal({ visible, title, subtitle, options, current, busy, onSelect, onClose }) {
  return (
    <AppModal visible={visible} onClose={onClose} title={title}>
      {subtitle ? <p className="text-sm text-muted mb-3">{subtitle}</p> : null}
      <div className="flex flex-col gap-2">
        {options.map((opt) => (
          <button
            key={opt.value}
            type="button"
            disabled={busy}
            onClick={() => onSelect(opt.value)}
            className={`text-left px-4 py-3 rounded-xl border text-sm font-medium cursor-pointer disabled:opacity-60 ${
              opt.value === current ? 'border-emerald bg-success-bg text-emerald' : 'border-border text-navy hover:bg-light-gray'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </AppModal>
  );
}

export function InfoRow({ label, value }) {
  if (value === null || value === undefined || value === '') return null;
  return (
    <div className="flex justify-between gap-4 py-2 text-sm border-t border-border first:border-t-0">
      <span className="text-muted">{label}</span>
      <span className="text-navy text-right break-words min-w-0">{String(value)}</span>
    </div>
  );
}

export function Section({ title, hint, children, className = '' }) {
  return (
    <section className={`bg-white border border-border rounded-2xl p-4 ${className}`}>
      {title ? <h2 className="text-[15px] font-semibold text-navy">{title}</h2> : null}
      {hint ? <p className="text-xs text-muted mt-0.5">{hint}</p> : null}
      <div className={title ? 'mt-2' : ''}>{children}</div>
    </section>
  );
}

/** Confirmation (ConfirmModal partagé + libellé du bouton « Retour » configurable). */
export function ConfirmDialog({ visible, title, message, confirmText = 'Confirmer', cancelText = 'Annuler', destructive, busy, onConfirm, onClose }) {
  return (
    <AppModal visible={visible} onClose={onClose} title={title}>
      <p className="text-sm text-muted">{message}</p>
      <div className="flex gap-2 mt-5">
        <AppButton label={cancelText} variant="ghost" className="flex-1" onPress={onClose} disabled={busy} />
        <AppButton label={confirmText} variant={destructive ? 'danger' : 'primary'} className="flex-1" loading={busy} onPress={onConfirm} />
      </div>
    </AppModal>
  );
}
