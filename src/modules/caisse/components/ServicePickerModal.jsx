/**
 * « Choisir un service » — choix d'un seul service du catalogue (mode hôtel :
 * choix de la chambre, suivi du calendrier de séjour). Modal secondaire de
 * VenteRapideScreen ; liste limitée à 80 résultats comme sur le mobile.
 */
import { useMemo, useState } from 'react';
import { formatGnf } from '../../../utils/money';
import { FullPanel, PanelHeader, RoomOccupancyBadge } from './fields';

export function ServicePickerModal({ visible, products, loadingProducts, hotelMode, onClose, onSelect }) {
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('all');

  const serviceProducts = useMemo(() => products.filter((p) => !p.is_stockable), [products]);
  const categories = useMemo(() => {
    const cats = new Set();
    serviceProducts.forEach((p) => {
      const name = p.category_name || p.category?.name;
      if (name) cats.add(name);
    });
    return Array.from(cats).sort((a, b) => a.localeCompare(b));
  }, [serviceProducts]);
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = serviceProducts;
    if (catFilter !== 'all') list = list.filter((p) => (p.category_name || p.category?.name) === catFilter);
    if (q) list = list.filter((p) => String(p.name || '').toLowerCase().includes(q));
    return list.slice(0, 80);
  }, [serviceProducts, search, catFilter]);

  function close() {
    setSearch('');
    setCatFilter('all');
    onClose();
  }

  return (
    <FullPanel visible={visible} onClose={close} maxWidth="sm:max-w-xl">
      <PanelHeader title="Choisir un service" subtitle="Catalogue des services enregistrés" onBack={close} />
      <div className="p-3 space-y-2 flex-shrink-0">
        <div className="flex items-center gap-2 rounded-xl border border-border bg-white px-3 py-2 focus-within:border-emerald">
          <span>🔍</span>
          <input
            autoFocus
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher un service…"
            className="flex-1 min-w-0 outline-none bg-transparent text-navy placeholder:text-muted text-[15px]"
          />
          {search ? (
            <button type="button" onClick={() => setSearch('')} className="text-muted cursor-pointer" aria-label="Effacer">
              ✕
            </button>
          ) : null}
        </div>
        {categories.length > 0 ? (
          <div className="flex gap-2 overflow-x-auto pb-1">
            {['all', ...categories].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCatFilter(cat)}
                className={`whitespace-nowrap flex-shrink-0 px-3 py-1.5 rounded-full text-[12px] font-medium border cursor-pointer ${
                  catFilter === cat ? 'bg-navy text-white border-navy' : 'bg-white border-border text-navy'
                }`}
              >
                {cat === 'all' ? 'Tous' : cat}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      <div className="flex-1 overflow-y-auto px-3 pb-3 space-y-2">
        {loadingProducts ? (
          <p className="py-12 text-center text-muted text-sm">⏳ Chargement…</p>
        ) : filtered.length === 0 ? (
          <div className="py-12 text-center">
            <p className="font-semibold text-navy">Aucun service trouvé</p>
            <p className="text-sm text-muted mt-1">
              {search.trim()
                ? 'Essayez un autre terme de recherche.'
                : catFilter !== 'all'
                  ? 'Aucun service dans cette catégorie.'
                  : 'Créez vos services dans le module stock pour les retrouver ici.'}
            </p>
          </div>
        ) : (
          filtered.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setSearch('');
                setCatFilter('all');
                onSelect(item);
              }}
              className="w-full flex items-center gap-3 rounded-xl border border-border bg-white px-3 py-2.5 text-left cursor-pointer hover:bg-light-gray"
            >
              <span className="size-9 rounded-lg flex items-center justify-center flex-shrink-0" style={{ backgroundColor: '#DCFCE7' }}>
                💼
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-[14px] font-medium text-navy truncate">{item.name}</span>
                {item.category_name || item.category?.name ? (
                  <span className="block text-[12px] text-muted truncate">{item.category_name || item.category?.name}</span>
                ) : null}
                {hotelMode && item.occupancy ? <RoomOccupancyBadge occupancy={item.occupancy} /> : null}
              </span>
              <span className="text-[14px] font-semibold text-navy whitespace-nowrap">{formatGnf(Number(item.price))}</span>
              <span className="text-muted">›</span>
            </button>
          ))
        )}
      </div>
    </FullPanel>
  );
}
