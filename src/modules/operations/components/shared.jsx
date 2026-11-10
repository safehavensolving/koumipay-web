/**
 * Petites briques partagées par les écrans du module Opérations.
 */

/** Statuts d'une demande de livraison — libellés de DeliveryRequestListScreen / DetailScreen. */
const DELIVERY_REQUEST_STATUS = {
  draft: { label: 'Brouillon', className: 'bg-cyan-100 text-cyan-700' },
  pending: { label: 'En attente', detailLabel: "En attente d'assignation", className: 'bg-amber-100 text-amber-700' },
  assigned: { label: 'Assignée', className: 'bg-sky-100 text-sky-700' },
  picked_up: { label: 'Colis récupéré', className: 'bg-violet-100 text-violet-700' },
  in_transit: { label: 'En cours', detailLabel: 'En cours de livraison', className: 'bg-indigo-100 text-indigo-700' },
  delivered: { label: 'Livrée', className: 'bg-green-100 text-green-700' },
  cancelled: { label: 'Annulée', className: 'bg-slate-100 text-slate-500' },
};

export function DeliveryStatusPill({ status, detail = false }) {
  const meta = DELIVERY_REQUEST_STATUS[status] || DELIVERY_REQUEST_STATUS.pending;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${meta.className}`}>
      🛵 {(detail && meta.detailLabel) || meta.label}
    </span>
  );
}

export function ErrorBanner({ message, action }) {
  if (!message) return null;
  return (
    <div className="flex items-center gap-2 rounded-xl bg-danger-bg px-3 py-2.5 text-sm font-medium text-danger-text mb-4">
      <span>⚠️</span>
      <span className="flex-1">{message}</span>
      {action}
    </div>
  );
}

export function SectionTitle({ children }) {
  return (
    <div className="flex items-center gap-2 mb-3">
      <span className="w-1 h-4 rounded bg-emerald" />
      <p className="text-xs font-semibold tracking-wider text-muted uppercase">{children}</p>
    </div>
  );
}

export function InfoRow({ label, value }) {
  if (value == null || value === '') return null;
  return (
    <div className="flex justify-between gap-4 py-1.5 text-sm">
      <span className="text-muted">{label}</span>
      <span className="text-navy font-medium text-right break-words min-w-0">{value}</span>
    </div>
  );
}

/**
 * Moyens acceptés par ChapChap Pay — copie de
 * koumi-pay/src/components/payments/PaymentChannels.js (même liste).
 */
const CHAPCHAP_CHANNELS = [
  { key: 'orange_money', label: 'Orange Money', short: 'OM', color: '#FF7900', ink: '#FFFFFF' },
  { key: 'mtn_momo', label: 'MTN MoMo', short: 'MoMo', color: '#FFCB05', ink: '#1F1300' },
  { key: 'paycard', label: 'PayCard', short: 'PC', color: '#111111', ink: '#FFFFFF' },
  { key: 'cc', label: 'Carte bancaire', short: 'VISA', color: '#1A1F71', ink: '#FFFFFF' },
  { key: 'soutra_money', label: 'Soutra Money', short: 'SM', color: '#1E9BE9', ink: '#FFFFFF' },
  { key: 'kulu', label: 'Kulu', short: 'K', color: '#5BA4E6', ink: '#FFFFFF' },
  { key: 'akiba', label: 'Akiba', short: 'A', color: '#D7262E', ink: '#FFFFFF' },
];

export function PaymentChannels({ title = 'Moyens acceptés', note, className = '' }) {
  return (
    <div className={`flex flex-col gap-2 ${className}`}>
      {title ? <p className="text-xs font-medium text-muted">{title}</p> : null}
      <div className="flex flex-wrap gap-2">
        {CHAPCHAP_CHANNELS.map((item) => (
          <span
            key={item.key}
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-white py-1 pl-1 pr-2.5"
          >
            <span
              className="min-w-6.5 h-5 px-1 rounded-full text-[9px] font-bold flex items-center justify-center"
              style={{ backgroundColor: item.color, color: item.ink }}
            >
              {item.short}
            </span>
            <span className="text-xs text-navy">{item.label}</span>
          </span>
        ))}
      </div>
      {note ? <p className="text-xs text-muted">{note}</p> : null}
    </div>
  );
}

/** Bouton « Voir plus » des listes paginées par le serveur. */
export function LoadMoreButton({ hasMore, loading, onPress }) {
  if (!hasMore) return null;
  return (
    <div className="flex justify-center mt-4">
      <button
        type="button"
        onClick={onPress}
        disabled={loading}
        className="px-4 py-2 rounded-xl border border-border bg-white text-sm font-medium text-navy hover:bg-light-gray disabled:opacity-50 cursor-pointer"
      >
        {loading ? 'Chargement…' : 'Voir plus'}
      </button>
    </div>
  );
}
