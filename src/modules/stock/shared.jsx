/**
 * Composants communs du module Stock : champ de recherche, encadré d'erreur,
 * pastille de statut, badge d'occupation des chambres, pied de liste paginée.
 */
export function SearchField({ value, onChange, placeholder, onEnter, inputRef, autoFocus }) {
  return (
    <div className="flex items-center gap-2 bg-white border border-border rounded-xl px-3 py-2.5 focus-within:border-emerald">
      <span className="text-muted">🔍</span>
      <input
        ref={inputRef}
        value={value}
        autoFocus={autoFocus}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && onEnter) {
            e.preventDefault();
            onEnter(e.currentTarget.value);
          }
        }}
        placeholder={placeholder}
        className="flex-1 min-w-0 outline-none text-sm bg-transparent"
      />
      {value ? (
        <button type="button" onClick={() => onChange('')} className="text-muted cursor-pointer" aria-label="Effacer">
          ✕
        </button>
      ) : null}
    </div>
  );
}

export function ErrorBox({ title = 'Chargement impossible', message, onRetry }) {
  if (!message) return null;
  return (
    <div className="bg-danger-bg-soft border border-danger-border rounded-2xl p-4 mb-4">
      <p className="text-sm font-semibold text-danger">{title}</p>
      <p className="text-sm text-danger-text mt-1">{message}</p>
      {onRetry ? (
        <button type="button" onClick={onRetry} className="text-sm font-medium text-danger mt-2 cursor-pointer">
          Réessayer
        </button>
      ) : null}
    </div>
  );
}

export function StatusPill({ status }) {
  if (status === 'rupture') {
    return <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-danger-bg text-danger-text">Rupture</span>;
  }
  if (status === 'low') {
    return <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-warning-bg text-warning-text">Stock bas</span>;
  }
  return null;
}

const OCCUPANCY_TONES = {
  available: 'bg-success-bg text-success-text',
  occupied: 'bg-danger-bg text-danger-text',
  soon_free: 'bg-warning-bg text-warning-text',
};
const OCCUPANCY_DOTS = { available: 'bg-success-bright', occupied: 'bg-danger', soon_free: 'bg-warning-bright' };

/** Hôtel (Master 1 §4.1) : statut temps réel d'une chambre, rien hors secteur hôtel. */
export function OccupancyBadge({ occupancy }) {
  if (!occupancy?.status) return null;
  const tone = OCCUPANCY_TONES[occupancy.status] || OCCUPANCY_TONES.available;
  const dot = OCCUPANCY_DOTS[occupancy.status] || OCCUPANCY_DOTS.available;
  return (
    <span className={`inline-flex items-center gap-1.5 text-[11px] font-medium px-2 py-0.5 rounded-full ${tone}`}>
      <span className={`size-1.5 rounded-full ${dot}`} />
      {occupancy.display || occupancy.label}
    </span>
  );
}

/** Pied de liste paginée : progression, « Voir plus », total affiché. */
export function ListFooter({ loadingMore, hasMore, remaining, shown, onShowMore, noun = 'produits' }) {
  if (loadingMore) {
    return <p className="text-center text-sm text-muted py-4">Chargement…</p>;
  }
  if (hasMore) {
    return (
      <div className="flex justify-center py-4">
        <button
          type="button"
          onClick={onShowMore}
          className="text-sm font-medium text-emerald border border-emerald rounded-xl px-4 py-2 hover:bg-success-bg cursor-pointer"
        >
          Voir plus{remaining > 0 ? ` (${remaining} restant${remaining > 1 ? 's' : ''})` : ''}
        </button>
      </div>
    );
  }
  if (shown > 0) {
    return (
      <p className="text-center text-xs text-muted py-4">
        {shown} {noun} affiché{shown > 1 ? 's' : ''}
      </p>
    );
  }
  return null;
}
