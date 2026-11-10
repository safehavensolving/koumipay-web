/** Ventes en ligne du restaurant — portage de RestaurantSalesScreen (Master 3 §4), détail par plat. */
import { useCallback, useEffect, useState } from 'react';
import { CenterMessage, PageHeader, PeriodChips, Spinner } from '../../components/layout/ModulePage';
import { formatGnf } from '../../utils/money';
import { getOnlineSalesSummary } from './api';
import { RestaurantPage, RetryButton } from './shared';
import { errorMessage } from './utils';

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
      setSummary(await getOnlineSalesSummary({ shopId: shop.id, period }));
    } catch (e) {
      setError(errorMessage(e, 'Impossible de charger les ventes.'));
    } finally {
      setLoading(false);
    }
  }, [shop.id, period]);

  useEffect(() => {
    load();
  }, [load]);

  const items = summary?.items || [];
  const count = Number(summary?.orders_count || 0);

  return (
    <>
      <PageHeader title="Ventes en ligne" subtitle={shop.name} backTo="/restaurant" />
      <div className="bg-navy text-white rounded-2xl p-5 mb-4">
        <p className="text-sm text-white/70">Total ventes en ligne</p>
        <p className="text-3xl font-bold mt-1">{formatGnf(summary?.total_amount)}</p>
        {summary ? (
          <p className="text-xs text-white/70 mt-2">
            {summary.period_label || ''} · {formatRange(summary)} · {count} commande{count > 1 ? 's' : ''} vendue{count > 1 ? 's' : ''}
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
        <CenterMessage message={error} action={<RetryButton onClick={load} />} />
      ) : !items.length ? (
        <CenterMessage
          title="Aucune vente sur cette période"
          message="Les commandes marquées « Vendu » apparaîtront ici, plat par plat."
        />
      ) : (
        <div className="bg-white border border-border rounded-2xl overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-neutral-bg text-muted">
              <tr>
                <th className="text-left font-semibold px-4 py-2.5">Plat</th>
                <th className="text-right font-semibold px-4 py-2.5 w-16">Qté</th>
                <th className="text-right font-semibold px-4 py-2.5">Montant</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item, i) => (
                <tr key={item.menu_item_id || `${item.name}-${i}`} className={i % 2 ? 'bg-light-gray/60' : ''}>
                  <td className="px-4 py-2.5 text-navy">{item.name}</td>
                  <td className="px-4 py-2.5 text-right text-navy">{item.quantity}</td>
                  <td className="px-4 py-2.5 text-right font-semibold text-navy whitespace-nowrap">{formatGnf(item.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

export function RestaurantSalesPage() {
  return <RestaurantPage>{(shop) => <Sales shop={shop} />}</RestaurantPage>;
}
