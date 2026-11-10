/**
 * Écriture du wallet — TransactionRow de WalletScreen (mobile).
 * Un clic déplie la décomposition figée par le serveur ; jamais de ligne de
 * commission ni de calcul côté client.
 */
import { useState } from 'react';
import { formatGnf } from '../../../utils/money';

const TXN_META = {
  credit: { color: '#16A34A', bg: '#DCFCE7', icon: '↓', sign: '+' },
  refund: { color: '#16A34A', bg: '#DCFCE7', icon: '↺', sign: '+' },
  withdrawal: { color: '#D97706', bg: '#FEF3C7', icon: '🏦', sign: '-' },
  // Écritures déjà en base avant le 13 oct. 2026 : couleur et icône gardées.
  commission: { color: '#7C3AED', bg: '#EDE9FE', icon: '%', sign: '-' },
  debit: { color: '#DC2626', bg: '#FEE2E2', icon: '↑', sign: '-' },
};

function txnMeta(type) {
  return TXN_META[type] ?? { color: '#64748B', bg: '#F1F5F9', icon: '⇄', sign: '' };
}

function formatTxnDate(iso, withYear = false) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('fr-FR', {
    day: '2-digit',
    month: 'short',
    ...(withYear ? { year: 'numeric' } : {}),
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Décomposition d'un encaissement, telle que le serveur l'a figée. */
function breakdownOf(item) {
  const meta = item?.metadata || {};
  const customerPaid = Number(meta.customer_paid || 0);
  const koumiFee = Number(meta.koumi_fee || 0);
  const sellerAmount = Number(meta.seller_amount || item?.amount || 0);
  if (customerPaid <= 0 || koumiFee <= 0) return null;
  return { customerPaid, koumiFee, sellerAmount };
}

function DetailLine({ label, value, strong = false }) {
  return (
    <div className="flex justify-between gap-3 text-[12.5px]">
      <span className={strong ? 'font-bold text-emerald' : 'text-muted'}>{label}</span>
      <span className={strong ? 'font-bold text-emerald' : 'font-medium text-navy'}>{formatGnf(value)}</span>
    </div>
  );
}

export function TransactionRow({ item, history = false }) {
  const meta = txnMeta(item.transaction_type);
  const [open, setOpen] = useState(false);
  const detail = breakdownOf(item);

  const body = (
    <div className="flex items-center gap-3 bg-white rounded-[14px] p-3.5 border border-border">
      <span
        className="size-10.5 rounded-[13px] flex items-center justify-center shrink-0 text-lg font-bold"
        style={{ backgroundColor: meta.bg, color: meta.color }}
      >
        {meta.icon}
      </span>
      <div className="flex-1 min-w-0">
        <p className="text-[13px] font-medium text-navy truncate">
          {item.description || item.transaction_type_label || item.transaction_type}
        </p>
        <p className="text-[11px] text-muted mt-0.5 truncate">
          {history && item.reference ? `${item.reference} · ` : ''}
          {formatTxnDate(item.created_at, history)}
        </p>
      </div>
      <div className="text-right shrink-0">
        <p className="text-sm font-bold" style={{ color: meta.color }}>
          {meta.sign}
          {formatGnf(item.amount)}
        </p>
        {!history && item.balance_after != null ? (
          <p className="text-[11px] text-muted mt-0.5">{formatGnf(item.balance_after)}</p>
        ) : null}
      </div>
      {detail ? <span className="text-muted text-xs">{open ? '▴' : '▾'}</span> : null}
    </div>
  );

  return (
    <div>
      {detail ? (
        <button
          type="button"
          className="w-full text-left cursor-pointer hover:opacity-90"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
        >
          {body}
        </button>
      ) : (
        body
      )}
      {open && detail ? (
        <div className="mt-1 ml-13 mr-1 px-3 py-2.5 rounded-xl bg-slate-50 flex flex-col gap-1">
          <DetailLine label="Le client a payé" value={detail.customerPaid} />
          <DetailLine label="Part KOUMI" value={detail.koumiFee} />
          <DetailLine label="Vous recevez" value={detail.sellerAmount} strong />
        </div>
      ) : null}
    </div>
  );
}
