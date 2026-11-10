/** Champs et petits éléments communs aux écrans de la caisse. */
import { formatAmountDisplay, parseAmountInput } from '../helpers';

export const INPUT_CLASS =
  'w-full rounded-xl border border-border bg-white px-3 py-2.5 text-[15px] text-navy placeholder:text-muted outline-none focus:border-emerald';

/** Montant formaté à la saisie (« 20 000 »), valeur brute transmise (« 20000 ») — AmountInput mobile. */
export function AmountField({ value, onChange, className = '', inputClassName = '', ...rest }) {
  return (
    <input
      type="text"
      inputMode="decimal"
      autoComplete="off"
      value={formatAmountDisplay(value)}
      onChange={(e) => onChange(parseAmountInput(e.target.value))}
      onFocus={(e) => e.target.select()}
      className={`${INPUT_CLASS} ${inputClassName} ${className}`}
      {...rest}
    />
  );
}

export function SectionCard({ title, children, className = '' }) {
  return (
    <section className={`bg-white border border-border rounded-2xl p-4 mb-4 ${className}`}>
      {title ? <h2 className="text-[15px] font-semibold text-navy mb-3">{title}</h2> : null}
      {children}
    </section>
  );
}

export function FieldLabel({ children }) {
  return <label className="block text-[13px] font-medium text-muted mb-1">{children}</label>;
}

const OCCUPANCY_TONES = {
  available: { dot: '#16A34A', bg: '#ECFDF5', text: '#166534' },
  occupied: { dot: '#DC2626', bg: '#FEF2F2', text: '#991B1B' },
  soon_free: { dot: '#F97316', bg: '#FFF7ED', text: '#9A3412' },
};

/** Statut temps réel d'une chambre (RoomOccupancyBadge mobile). */
export function RoomOccupancyBadge({ occupancy }) {
  if (!occupancy?.status) return null;
  const tone = OCCUPANCY_TONES[occupancy.status] || OCCUPANCY_TONES.available;
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium max-w-full"
      style={{ backgroundColor: tone.bg, color: tone.text }}
    >
      <span className="size-1.5 rounded-full flex-shrink-0" style={{ backgroundColor: tone.dot }} />
      <span className="truncate">{occupancy.display || occupancy.label}</span>
    </span>
  );
}

/** Panneau plein écran (mobile) / grande fenêtre centrée (ordinateur), pour les sélecteurs. */
export function FullPanel({ visible, onClose, children, maxWidth = 'sm:max-w-3xl' }) {
  if (!visible) return null;
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex sm:items-center justify-center" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className={`bg-light-gray w-full h-full sm:h-[90vh] ${maxWidth} sm:rounded-2xl overflow-hidden flex flex-col`}
      >
        {children}
      </div>
    </div>
  );
}

export function PanelHeader({ title, subtitle, onBack, right }) {
  return (
    <div className="bg-navy text-white flex items-center gap-3 px-4 py-3 flex-shrink-0">
      <button
        type="button"
        onClick={onBack}
        className="size-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
        aria-label="Retour"
      >
        ←
      </button>
      <div className="flex-1 min-w-0">
        <p className="font-semibold truncate">{title}</p>
        {subtitle ? <p className="text-xs text-white/70 truncate">{subtitle}</p> : null}
      </div>
      {right}
    </div>
  );
}
