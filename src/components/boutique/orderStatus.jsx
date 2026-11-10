import { SHOP_ORDER_STATUSES } from '../../api/boutiqueOnline';

export const STATUS_LABELS = Object.fromEntries(SHOP_ORDER_STATUSES.map((s) => [s.key, s.label]));

export const STATUS_TONES = {
  received: '#2563EB',
  preparing: '#F59E0B',
  ready: '#8B5CF6',
  delivering: '#0EA5E9',
  delivered: '#16a34a',
  cancelled: '#dc2626',
};

export function StatusPill({ status }) {
  const tone = STATUS_TONES[status] || '#64748b';
  return (
    <span
      className="text-xs font-semibold px-2.5 py-1 rounded-full whitespace-nowrap"
      style={{ color: tone, backgroundColor: `${tone}1A` }}
    >
      {STATUS_LABELS[status] || status}
    </span>
  );
}
