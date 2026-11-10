/** Ventes en ligne (Master 2 §2.3) — commandes KOUMI vendues, détail par produit. */
import { useCallback, useEffect, useState } from 'react';
import { BoutiqueLayout, CenterMessage, PageHeader, PeriodChips, Spinner } from '../../components/boutique/BoutiqueLayout';
import { getShopOnlineSalesSummary } from '../../api/boutiqueOnline';
import { formatGnf } from '../../utils/money';

function formatRange(summary) {
  if (!summary?.date_from) return '';
  const fmt = (iso) => {
    const [y, m, d] = String(iso).split('-');
    return `${d}/${m}/${y}`;
  };
  return summary.date_from === summary.date_to ? fmt(summary.date_from) : `${fmt(summary.date_from)} → ${fmt(summary.date_to)}`;
}

function Sales({ shop }) {
  const [period, setPeriod] = useState('today');
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setSummary(await getShopOnlineSalesSummary({ shopId: shop.id, period }));
    } catch (e) {
      setError(e?.message || 'Impossible de charger les ventes.');
    } finally {
      setLoading(false);
    }
  }, [shop.id, period]);

  useEffect(() => {
    load();
  }, [load]);

  const items = summary?.items || [];
  const count = summary?.orders_count || 0;

  return (
    <>
      <PageHeader title="Ventes en ligne" subtitle={shop.name} backTo="/boutique" />
      <div className="bg-navy text-white rounded-2xl p-5 mb-4">
        <p className="text-sm text-white/70">Total ventes en ligne</p>
        <p className="text-3xl font-bold mt-1">{formatGnf(summary?.total_amount)}</p>
        {summary ? (
          <p className="text-xs text-white/70 mt-2">
            {summary.period_label || ''} · {formatRange(summary)} · {count} commande{count > 1 ? 's' : ''} vendue
            {count > 1 ? 's' : ''}
          </p>
        ) : null}
        {summary && Number(summary.delivery_fees) > 0 ? (
          <p className="text-xs text-white/60 mt-1">
            Hors frais de livraison ({formatGnf(summary.delivery_fees)}), reversés à la livraison KOUMI.
          </p>
        ) : null}
      </div>
      <div className="mb-4">
        <PeriodChips value={period} onChange={setPeriod} />
      </div>
      {loading ? (
        <Spinner />
      ) : error ? (
        <CenterMessage
          message={error}
          action={
            <button type="button" onClick={load} className="text-sm font-semibold text-emerald cursor-pointer">
              Réessayer
            </button>
          }
        />
      ) : !items.length ? (
        <CenterMessage
          title="Aucune vente sur cette période"
          message="Les commandes marquées « Vendu » apparaîtront ici, produit par produit."
        />
      ) : (
        <div className="bg-white border border-border rounded-2xl overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-neutral-bg text-muted">
              <tr>
                <th className="text-left font-semibold px-4 py-2.5">Produit</th>
                <th className="text-right font-semibold px-4 py-2.5 w-20">Qté</th>
                <th className="text-right font-semibold px-4 py-2.5">Montant</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item, i) => (
                <tr key={item.product_id || `${item.name}-${i}`} className={i % 2 ? 'bg-light-gray/60' : ''}>
                  <td className="px-4 py-2.5 text-navy">{item.name}</td>
                  <td className="px-4 py-2.5 text-right text-navy">{item.quantity}</td>
                  <td className="px-4 py-2.5 text-right font-semibold text-navy">{formatGnf(item.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

export function BoutiqueSalesPage() {
  return <BoutiqueLayout>{(shop) => <Sales shop={shop} />}</BoutiqueLayout>;
}
