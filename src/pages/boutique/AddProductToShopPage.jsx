/**
 * Ajouter à la boutique depuis le stock : produits actifs pas encore
 * publiés ; « Publier » ouvre le formulaire produit prérempli.
 */
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BoutiqueLayout, CenterMessage, PageHeader, Spinner } from '../../components/boutique/BoutiqueLayout';
import { ApiError, extractPagedResults, resolveApiAssetUrl } from '../../api/client';
import { listUnlistedStockProducts } from '../../api/partnerDomain';
import { formatGnf } from '../../utils/money';

function StockList({ shop }) {
  const navigate = useNavigate();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const json = await listUnlistedStockProducts({ shop_id: shop.id, search: debounced || undefined, page_size: 100 });
      setProducts(extractPagedResults(json).results);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Impossible de charger les produits.');
    } finally {
      setLoading(false);
    }
  }, [shop.id, debounced]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <>
      <PageHeader title="Ajouter à la boutique" subtitle="Depuis le stock" backTo="/boutique" />
      <div className="flex items-center gap-2 bg-white border border-border rounded-xl px-3 py-2.5 mb-3 focus-within:border-emerald">
        <span className="text-muted">🔍</span>
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Rechercher un produit…"
          className="flex-1 outline-none text-sm bg-transparent"
        />
      </div>
      <p className="text-xs text-info-text bg-info-bg/50 rounded-xl px-3 py-2.5 mb-4">
        Ces produits sont dans votre stock mais pas encore visibles dans la boutique. Cliquez sur « Publier » pour les y ajouter.
      </p>
      {loading ? (
        <Spinner />
      ) : error ? (
        <CenterMessage message={error} />
      ) : !products.length ? (
        <CenterMessage
          title={debounced ? 'Aucun produit trouvé' : 'Tout est déjà publié'}
          message={debounced ? 'Modifiez la recherche.' : 'Aucun produit actif du stock n’attend d’être publié.'}
        />
      ) : (
        <div className="flex flex-col gap-2">
          {products.map((item) => (
            <div key={item.id} className="flex items-center gap-3 bg-white border border-border rounded-2xl p-3">
              {item.image_url ? (
                <img src={resolveApiAssetUrl(item.image_url)} alt="" className="size-14 rounded-xl object-cover bg-neutral-bg" />
              ) : (
                <div className="size-14 rounded-xl bg-neutral-bg flex items-center justify-center text-xl">
                  {item.is_stockable ? '📦' : '⚡'}
                </div>
              )}
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-navy truncate">{item.name}</p>
                <p className="text-xs text-muted truncate">{item.category_name ?? 'Sans catégorie'}</p>
                <p className="text-sm">
                  <span className="font-bold text-emerald">{formatGnf(item.price)}</span>
                  {item.is_stockable ? (
                    <span className={`text-xs ml-2 ${Number(item.current_stock) === 0 ? 'text-danger' : 'text-muted'}`}>
                      Stock : {Math.round(Number(item.current_stock) || 0)}
                    </span>
                  ) : null}
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate(`/boutique/produits/${item.id}/modifier?intent=publish`)}
                className="px-4 py-2 rounded-xl bg-emerald text-white text-sm font-semibold hover:bg-emerald/90 cursor-pointer"
              >
                Publier
              </button>
            </div>
          ))}
        </div>
      )}
      <div className="mt-6 border-t border-border pt-4 flex flex-col items-center gap-2">
        <p className="text-xs text-muted">Le produit n’est pas encore dans votre stock ?</p>
        <button
          type="button"
          onClick={() => navigate('/boutique/produits/nouveau')}
          className="w-full sm:w-auto px-5 py-2.5 rounded-xl border border-emerald text-emerald text-sm font-semibold hover:bg-success-bg cursor-pointer"
        >
          + Créer un nouveau produit
        </button>
      </div>
    </>
  );
}

export function AddProductToShopPage() {
  return <BoutiqueLayout>{(shop) => <StockList shop={shop} />}</BoutiqueLayout>;
}
