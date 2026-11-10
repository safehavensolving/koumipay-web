/**
 * Widgets de saisie du formulaire d'un bien (koumi-pay
 * components/realEstate/PropertyFieldWidgets.js). Libellés, options et icônes
 * viennent du catalogue `GET /real-estate/types/`.
 */
import { INPUT, Toggle } from '../../../components/boutique/productForm/FormParts';
import { iconEmoji } from '../constants';

/** Une valeur parmi une liste fermée. */
export function ChoiceChips({ options = [], value, onChange, allowClear = false }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((option) => {
        const active = value === option.value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange?.(active && allowClear ? '' : option.value)}
            className={`px-3.5 py-2 rounded-full text-[13px] font-medium border cursor-pointer transition ${
              active ? 'bg-emerald border-emerald text-white' : 'bg-white border-border text-navy hover:bg-light-gray'
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/** Pièces et espaces : `{ chambre: 3, salon: 1 }`. */
export function RoomsCounter({ options = [], value = {}, onChange }) {
  function setCount(key, count) {
    const next = { ...value };
    if (count > 0) next[key] = count;
    else delete next[key];
    onChange?.(next);
  }
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {options.map((option) => {
        const count = Number(value[option.value] || 0);
        const active = count > 0;
        return (
          <div
            key={option.value}
            className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 ${active ? 'border-emerald bg-success-bg/50' : 'border-border bg-white'}`}
          >
            <button
              type="button"
              role="checkbox"
              aria-checked={active}
              onClick={() => setCount(option.value, active ? 0 : 1)}
              className="flex items-center gap-3 flex-1 min-w-0 text-left cursor-pointer"
            >
              <span className={`size-9 rounded-lg flex items-center justify-center text-lg flex-shrink-0 ${active ? 'bg-white' : 'bg-neutral-bg'}`}>
                {iconEmoji(option.icon, '🚪')}
              </span>
              <span className="min-w-0">
                <span className={`block text-sm truncate ${active ? 'font-semibold text-navy' : 'text-navy'}`}>{option.label}</span>
                {active ? (
                  <span className="block text-xs text-emerald">
                    {count} {option.label.toLowerCase()}
                    {count > 1 ? 's' : ''}
                  </span>
                ) : null}
              </span>
            </button>
            <div className="flex items-center gap-1 flex-shrink-0">
              <button
                type="button"
                aria-label={`Retirer une pièce : ${option.label}`}
                disabled={!active}
                onClick={() => setCount(option.value, Math.max(0, count - 1))}
                className="size-8 rounded-lg border border-border text-navy disabled:text-border cursor-pointer disabled:cursor-not-allowed"
              >
                −
              </button>
              <span className="w-6 text-center text-sm font-semibold text-navy">{count}</span>
              <button
                type="button"
                aria-label={`Ajouter une pièce : ${option.label}`}
                onClick={() => setCount(option.value, Math.min(99, count + 1))}
                className="size-8 rounded-lg border border-border text-navy cursor-pointer"
              >
                +
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Liste à cocher avec icônes (« ce que propose ce bien », documents).
 * `exclusivePairs` : cocher l'un décoche l'autre (meublé / non meublé).
 */
export function IconCheckList({ options = [], values = [], onChange, exclusivePairs = [] }) {
  function toggle(key) {
    if (values.includes(key)) {
      onChange?.(values.filter((v) => v !== key));
      return;
    }
    const excluded = exclusivePairs
      .filter((pair) => pair.includes(key))
      .flat()
      .filter((other) => other !== key);
    onChange?.([...values.filter((v) => !excluded.includes(v)), key]);
  }
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {options.map((option) => {
        const active = values.includes(option.value);
        return (
          <button
            key={option.value}
            type="button"
            role="checkbox"
            aria-checked={active}
            onClick={() => toggle(option.value)}
            className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 text-left cursor-pointer transition ${
              active ? 'border-emerald bg-success-bg/50' : 'border-border bg-white hover:bg-light-gray'
            }`}
          >
            <span
              className={`size-5 rounded-md border-2 flex items-center justify-center text-[11px] flex-shrink-0 ${
                active ? 'bg-emerald border-emerald text-white' : 'border-border'
              }`}
            >
              {active ? '✓' : ''}
            </span>
            <span className="text-lg flex-shrink-0" aria-hidden>
              {iconEmoji(option.icon)}
            </span>
            <span className="min-w-0">
              <span className={`block text-sm ${active ? 'font-semibold text-navy' : 'text-navy'}`}>{option.label}</span>
              {option.description ? <span className="block text-xs text-muted line-clamp-2">{option.description}</span> : null}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function SwitchRow({ label, hint, value, onChange }) {
  return <Toggle checked={Boolean(value)} onChange={onChange} label={label} sub={hint} />;
}

const PLACEHOLDERS = {
  brand: 'Ex : Toyota',
  model: 'Ex : Corolla',
  year: 'Ex : 2019',
  seats: 'Ex : 5',
  capacity: 'Ex : 4',
  capacity_adults: 'Ex : 2',
  capacity_children: 'Ex : 2',
  beds: 'Ex : 1 lit double, 2 lits simples',
  check_in_time: 'Ex : 14:00',
  check_out_time: 'Ex : 12:00',
  area: 'Ex : 250',
  area_unit: 'm²',
  room_type: 'Ex : Suite Deluxe',
  transmission: 'Manuelle ou automatique',
};

/** Saisie d'une caractéristique selon son type (`int|decimal|str|time|bool|choice`). */
export function CharacteristicInput({ spec, value, onChange, error, id }) {
  if (spec.type === 'bool') return <SwitchRow label={spec.label} value={value} onChange={onChange} />;
  if (spec.type === 'choice') {
    return <ChoiceChips options={spec.options || []} value={value || ''} onChange={onChange} allowClear={!spec.required} />;
  }
  const numeric = spec.type === 'int' || spec.type === 'decimal';
  return (
    <input
      id={id}
      value={value == null ? '' : String(value)}
      onChange={(e) => {
        const text = e.target.value;
        if (spec.type === 'int') onChange?.(text.replace(/[^0-9]/g, ''));
        else if (spec.type === 'decimal') onChange?.(text.replace(/[^0-9.,]/g, ''));
        else onChange?.(text);
      }}
      placeholder={PLACEHOLDERS[spec.key] || spec.label}
      inputMode={numeric ? 'decimal' : 'text'}
      className={`${INPUT} ${error ? 'border-danger' : ''}`}
    />
  );
}
