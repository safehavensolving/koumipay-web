/** Briques d'interface partagées par les écrans Finance / Dépenses. */
import { useState } from 'react';
import { AppButton } from '../../components/ui';
import { INPUT } from '../../components/boutique/productForm/FormParts';
import { PRESET_COLORS, iconEmoji, isoDay, tint } from './expenseUtils';

export { INPUT };

export function SectionCard({ title, subtitle, icon, children, className = '' }) {
  return (
    <section className={`bg-white rounded-2xl border border-border p-4 sm:p-5 ${className}`}>
      {title ? (
        <h2 className="text-[15px] font-semibold text-navy flex items-center gap-2">
          {icon ? <span aria-hidden>{icon}</span> : null}
          {title}
        </h2>
      ) : null}
      {subtitle ? <p className="text-xs text-muted mt-0.5">{subtitle}</p> : null}
      <div className={title || subtitle ? 'mt-4' : ''}>{children}</div>
    </section>
  );
}

/** Puce de filtre / choix, colorée quand active. */
export function FilterChip({ label, icon, active, color = '#16A34A', onClick, small }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={active ? { backgroundColor: color, borderColor: color, color: '#fff' } : undefined}
      className={`whitespace-nowrap flex-shrink-0 inline-flex items-center gap-1.5 rounded-full border font-medium transition cursor-pointer ${
        small ? 'px-3 py-1.5 text-xs' : 'px-3.5 py-2 text-[13px]'
      } ${active ? '' : 'bg-white border-border text-navy hover:bg-light-gray'}`}
    >
      {icon ? <span aria-hidden>{icon}</span> : null}
      {label}
    </button>
  );
}

export function CategoryBadge({ category, size = 'sm' }) {
  if (!category) return null;
  const color = category.color || '#475569';
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-medium max-w-full ${
        size === 'md' ? 'text-[13px] px-2.5 py-1' : 'text-[11px] px-2 py-0.5'
      }`}
      style={{ borderColor: tint(color, '60'), backgroundColor: tint(color, '14'), color }}
    >
      <span className="size-2 rounded-full flex-shrink-0" style={{ backgroundColor: color }} />
      <span className="truncate">{category.name}</span>
    </span>
  );
}

export function CategoryIcon({ category, size = 40 }) {
  const color = category?.color || '#475569';
  return (
    <span
      className="rounded-xl flex items-center justify-center flex-shrink-0"
      style={{ width: size, height: size, backgroundColor: tint(color, '22'), fontSize: size * 0.45 }}
      aria-hidden
    >
      {iconEmoji(category?.icon)}
    </span>
  );
}

export function ColorPicker({ value, onChange }) {
  return (
    <div className="flex flex-wrap gap-2.5">
      {PRESET_COLORS.map((c) => (
        <button
          key={c}
          type="button"
          aria-label={`Couleur ${c}`}
          onClick={() => onChange(c)}
          className={`size-8 rounded-full cursor-pointer transition ${value === c ? 'ring-2 ring-offset-2 ring-navy' : ''}`}
          style={{ backgroundColor: c }}
        />
      ))}
    </div>
  );
}

export function IconPicker({ icons, value, onChange, color }) {
  return (
    <div className="flex flex-wrap gap-2">
      {icons.map((ic) => {
        const active = value === ic;
        return (
          <button
            key={ic}
            type="button"
            onClick={() => onChange(ic)}
            className="size-10 rounded-xl border flex items-center justify-center text-lg cursor-pointer"
            style={
              active
                ? { backgroundColor: tint(color, '22'), borderColor: color }
                : { borderColor: 'var(--color-border)', filter: 'grayscale(0.6)', opacity: 0.75 }
            }
          >
            {iconEmoji(ic)}
          </button>
        );
      })}
    </div>
  );
}

/** Formulaire nom / (description) / couleur / icône + aperçu — partagé par les trois créations de catégorie. */
export function CategoryFormFields({ name, onName, description, onDescription, color, onColor, icon, onIcon, icons, namePlaceholder }) {
  return (
    <div className="flex flex-col gap-4">
      <div>
        <label className="block text-xs font-semibold text-navy mb-1.5">Nom *</label>
        <input className={INPUT} value={name} onChange={(e) => onName(e.target.value)} placeholder={namePlaceholder} autoFocus />
      </div>
      {onDescription ? (
        <div>
          <label className="block text-xs font-semibold text-navy mb-1.5">Description</label>
          <textarea
            className={`${INPUT} min-h-16`}
            value={description}
            onChange={(e) => onDescription(e.target.value)}
            placeholder="Optionnel"
          />
        </div>
      ) : null}
      <div>
        <p className="text-xs font-semibold text-navy mb-2">Couleur</p>
        <ColorPicker value={color} onChange={onColor} />
      </div>
      <div>
        <p className="text-xs font-semibold text-navy mb-2">Icône</p>
        <IconPicker icons={icons} value={icon} onChange={onIcon} color={color} />
      </div>
      <div className="flex items-center gap-2">
        <span className="text-xs text-muted">Aperçu :</span>
        <span
          className="inline-flex items-center gap-1.5 rounded-full border text-xs font-medium px-2.5 py-1"
          style={{ borderColor: color, backgroundColor: tint(color, '22'), color }}
        >
          <span aria-hidden>{iconEmoji(icon)}</span>
          {name || 'Nom catégorie'}
        </span>
      </div>
    </div>
  );
}

/**
 * Choix d'un intervalle de dates (remplace le calendrier react-native-calendars) :
 * deux champs date, jamais au-delà d'aujourd'hui. `onApply(from, to)` reçoit des
 * chaînes AAAA-MM-JJ ; sans date de fin, « Ce jour uniquement ».
 */
export function DateRangeFields({ initialFrom, initialTo, onApply, onCancel }) {
  const today = isoDay(new Date());
  const [from, setFrom] = useState(initialFrom || '');
  const [to, setTo] = useState(initialTo || '');
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="block text-xs font-semibold text-navy mb-1.5">Date début</span>
          <input
            type="date"
            className={INPUT}
            max={today}
            value={from}
            onChange={(e) => {
              setFrom(e.target.value);
              if (to && e.target.value > to) setTo('');
            }}
          />
        </label>
        <label className="block">
          <span className="block text-xs font-semibold text-navy mb-1.5">Date fin</span>
          <input
            type="date"
            className={INPUT}
            min={from || undefined}
            max={today}
            value={to}
            disabled={!from}
            onChange={(e) => setTo(e.target.value)}
          />
        </label>
      </div>
      <div className="flex gap-2">
        <AppButton label="Annuler" variant="ghost" size="sm" className="flex-1" onPress={onCancel} />
        <AppButton
          label={from && !to ? 'Ce jour uniquement' : "Appliquer l'intervalle"}
          size="sm"
          className="flex-1"
          disabled={!from}
          onPress={() => onApply(from, to || from)}
        />
      </div>
    </div>
  );
}

export function ErrorCard({ message, onRetry }) {
  return (
    <div className="bg-white rounded-2xl border border-border p-6 text-center">
      <p className="text-sm text-danger">{message}</p>
      {onRetry ? (
        <button type="button" onClick={onRetry} className="mt-3 text-sm font-semibold text-emerald cursor-pointer">
          Réessayer
        </button>
      ) : null}
    </div>
  );
}

/** Pastille colorée (statut de paiement / livraison / moyen). */
export function StatusPill({ meta, className = '' }) {
  if (!meta) return null;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full text-[11px] font-semibold px-2 py-0.5 ${className}`}
      style={{ backgroundColor: meta.bg || tint(meta.color, '18'), color: meta.color }}
    >
      {meta.icon ? <span aria-hidden>{meta.icon}</span> : null}
      {meta.label}
    </span>
  );
}
