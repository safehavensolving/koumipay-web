/** Statistiques boutique (Master 2 §3.2) — activité réelle des acheteurs KOUMI, jamais la caisse. */
import { useCallback, useEffect, useState } from 'react';
import { BoutiqueLayout, CenterMessage, PageHeader, PeriodChips, Spinner } from '../../components/boutique/BoutiqueLayout';
import { getShopInsights } from '../../api/boutiqueOnline';

const INDICATORS = [
  { key: 'products_viewed', label: 'Produits consultés', icon: '👁' },
  { key: 'unique_visitors', label: 'Total visiteurs', icon: '🌐' },
  { key: 'products_sold', label: 'Produits vendus', icon: '📦' },
  { key: 'orders_completed', label: 'Ventes effectuées', icon: '☑️' },
];

function Stats({ shop }) {
  const [period, setPeriod] = useState('today');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await getShopInsights({ shopId: shop.id, period }));
    } catch (e) {
      setError(e?.message || 'Impossible de charger les statistiques.');
    } finally {
      setLoading(false);
    }
  }, [shop.id, period]);

  useEffect(() => {
    load();
  }, [load]);

  const top = Array.isArray(data?.top_products) ? data.top_products : [];

  return (
    <>
      <PageHeader title="Statistiques" subtitle={shop.name} backTo="/boutique/parametres" />
      <div className="mb-4">
        <PeriodChips value={period} onChange={setPeriod} />
      </div>
      {loading ? (
        <Spinner />
      ) : error ? (
        <CenterMessage message={error} />
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {INDICATORS.map((item) => (
              <div key={item.key} className="bg-white border border-border rounded-2xl p-4">
                <div className="flex items-start justify-between">
                  <p className="text-2xl font-bold text-navy">{Number(data?.[item.key] || 0).toLocaleString('fr-FR')}</p>
                  <span>{item.icon}</span>
                </div>
                <p className="text-xs text-muted mt-1">{item.label}</p>
              </div>
            ))}
          </div>
          <p className="text-xs text-muted mt-3">
            {data?.period_label} — données issues de l’activité réelle des acheteurs sur KOUMI (site et application).
            Les ventes en caisse directe ne sont pas comptées ici.
          </p>
          {top.length ? (
            <section className="bg-white border border-border rounded-2xl p-4 mt-4">
              <h2 className="text-[15px] font-semibold text-navy mb-2">Produits les plus consultés</h2>
              {top.map((row, i) => (
                <div key={row.product_id} className="flex items-center gap-3 py-2 border-t border-border first:border-t-0">
                  <span className="size-6 rounded-full bg-neutral-bg text-xs font-bold flex items-center justify-center">{i + 1}</span>
                  <span className="flex-1 text-sm text-navy truncate">{row.name}</span>
                  <span className="text-sm text-muted">
                    {row.views} vue{row.views > 1 ? 's' : ''}
                  </span>
                </div>
              ))}
            </section>
          ) : null}
        </>
      )}
    </>
  );
}

export function BoutiqueStatsPage() {
  return <BoutiqueLayout>{(shop) => <Stats shop={shop} />}</BoutiqueLayout>;
}
