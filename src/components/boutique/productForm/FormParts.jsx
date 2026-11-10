/** Briques de mise en page du formulaire produit (équivalent de BoutiqueFormSection mobile). */
export const INPUT =
  'w-full border border-border rounded-xl px-3 py-2.5 text-sm text-navy bg-white outline-none focus:border-emerald placeholder:text-muted/70';

export function FormSection({ id, title, subtitle, required, complete, hasError, collapsible, open = true, onToggle, summary, children }) {
  return (
    <section
      id={id}
      className={`bg-white rounded-2xl border p-4 sm:p-5 scroll-mt-4 ${hasError ? 'border-danger' : 'border-border'}`}
    >
      <button
        type="button"
        onClick={collapsible ? onToggle : undefined}
        className={`w-full flex items-start gap-3 text-left ${collapsible ? 'cursor-pointer' : 'cursor-default'}`}
        aria-expanded={collapsible ? open : undefined}
      >
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-[15px] font-semibold text-navy">{title}</h2>
            {hasError ? (
              <span className="text-[11px] font-semibold text-danger bg-danger-bg px-2 py-0.5 rounded-full">À corriger</span>
            ) : complete ? (
              <span className="text-[11px] font-semibold text-emerald bg-success-bg px-2 py-0.5 rounded-full">✓</span>
            ) : required ? (
              <span className="text-[11px] font-semibold text-warning-text bg-warning-bg px-2 py-0.5 rounded-full">Requis</span>
            ) : null}
          </div>
          <p className="text-xs text-muted mt-0.5">{collapsible && !open && summary ? summary : subtitle}</p>
        </div>
        {collapsible ? <span className="text-muted text-sm mt-1">{open ? '▲' : '▼'}</span> : null}
      </button>
      {!collapsible || open ? <div className="mt-4 flex flex-col gap-4">{children}</div> : null}
    </section>
  );
}

export function Field({ label, required, error, helper, children, htmlFor }) {
  return (
    <div>
      <label htmlFor={htmlFor} className="block text-xs font-semibold text-navy mb-1.5">
        {label}
        {required ? <span className="text-danger"> *</span> : null}
      </label>
      {children}
      {error ? <p className="text-xs text-danger mt-1">{error}</p> : helper ? <p className="text-xs text-muted mt-1">{helper}</p> : null}
    </div>
  );
}

/** Montant en GNF : chiffres seulement, affichés avec séparateur de milliers. */
export function AmountInput({ id, value, onChange, placeholder = '0' }) {
  const shown = value ? Number(value).toLocaleString('fr-FR').replace(/[  ]/g, ' ') : '';
  return (
    <div className="relative">
      <input
        id={id}
        inputMode="numeric"
        value={shown}
        onChange={(e) => onChange(e.target.value.replace(/[^0-9]/g, ''))}
        placeholder={placeholder}
        className={`${INPUT} pr-14`}
      />
      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted">GNF</span>
    </div>
  );
}

export function Toggle({ checked, onChange, label, sub }) {
  return (
    <label className="flex items-center gap-3 cursor-pointer">
      <span className="flex-1">
        <span className="block text-sm font-medium text-navy">{label}</span>
        {sub ? <span className="block text-xs text-muted">{sub}</span> : null}
      </span>
      <input type="checkbox" className="sr-only peer" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="relative w-11 h-6 rounded-full bg-border peer-checked:bg-emerald transition after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:size-5 after:rounded-full after:bg-white after:shadow after:transition peer-checked:after:translate-x-5 peer-focus-visible:ring-2 peer-focus-visible:ring-emerald/40" />
    </label>
  );
}

export function InfoBox({ children, tone = 'info' }) {
  const cls = tone === 'info' ? 'bg-info-bg/50 text-info-text' : 'bg-neutral-bg text-navy';
  return <p className={`text-xs rounded-xl px-3 py-2.5 ${cls}`}>{children}</p>;
}
