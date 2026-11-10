/**
 * Catégorie et sous-catégorie KOUMI : une ligne qui ouvre une fenêtre avec
 * recherche (la recherche porte sur les sous-catégories : « assiette » trouve
 * Maison & Cuisine › Vaisselle) — comme ProductCategoryPicker mobile.
 */
import { useEffect, useMemo, useState } from 'react';
import { AppModal } from '../../ui';
import { getBoutiqueCategories } from '../../../api/meta';

function norm(text) {
  return String(text || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

export function CategoryPicker({ categoryId, subcategoryId, onChange, error }) {
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [browseId, setBrowseId] = useState(null);

  useEffect(() => {
    let cancelled = false;
    getBoutiqueCategories()
      .then((json) => !cancelled && setCategories(Array.isArray(json?.data?.categories) ? json.data.categories : []))
      .catch(() => !cancelled && setLoadError('Impossible de charger les catégories par défaut.'))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, []);

  const selected = categories.find((c) => c.id === categoryId) || null;
  const selectedSub = (selected?.subcategories || []).find((s) => s.id === subcategoryId) || null;
  const browsing = categories.find((c) => c.id === browseId) || null;

  const results = useMemo(() => {
    const q = norm(search);
    if (!q) return [];
    const rows = [];
    categories.forEach((cat) =>
      (cat.subcategories || []).forEach((sub) => {
        if (norm(sub.label).includes(q) || norm(cat.label).includes(q)) rows.push({ cat, sub });
      })
    );
    return rows.slice(0, 40);
  }, [categories, search]);

  function openSheet() {
    setSearch('');
    setBrowseId(categoryId || null);
    setOpen(true);
  }

  function pick(cat, sub) {
    onChange({ categoryId: cat.id, subcategoryId: sub.id });
    setOpen(false);
  }

  if (loading) return <p className="text-sm text-muted">Chargement des catégories…</p>;
  if (loadError) return <p className="text-sm text-danger">{loadError}</p>;

  const rows = search.trim()
    ? results
    : browsing
      ? (browsing.subcategories || []).map((sub) => ({ cat: browsing, sub }))
      : categories.map((cat) => ({ cat, sub: null }));

  return (
    <div>
      <button
        type="button"
        onClick={openSheet}
        className={`w-full flex items-center gap-3 border rounded-xl px-3 py-3 text-left cursor-pointer hover:bg-light-gray ${
          error ? 'border-danger' : selectedSub ? 'border-emerald bg-success-bg/30' : 'border-border'
        }`}
      >
        <span className="flex-1 min-w-0">
          {selectedSub ? (
            <>
              <span className="block text-sm font-semibold text-navy truncate">{selectedSub.label}</span>
              <span className="block text-xs text-muted truncate">{selected.label}</span>
            </>
          ) : (
            <span className="text-sm text-muted">Choisir la catégorie</span>
          )}
        </span>
        <span className="text-muted">›</span>
      </button>
      {error ? <p className="text-xs text-danger mt-1">{error}</p> : null}

      <AppModal
        visible={open}
        onClose={() => setOpen(false)}
        title={search.trim() ? 'Résultats' : browsing ? browsing.label : 'Catégorie du produit'}
        scrollable
      >
        {browsing && !search.trim() ? (
          <button type="button" onClick={() => setBrowseId(null)} className="text-sm text-emerald font-medium mb-2 cursor-pointer">
            ← Toutes les catégories
          </button>
        ) : null}
        <input
          autoFocus
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Rechercher (ex. assiette, téléphone…)"
          className="w-full border border-border rounded-xl px-3 py-2.5 text-sm outline-none focus:border-emerald mb-3"
        />
        <div className="flex flex-col">
          {rows.length ? (
            rows.map(({ cat, sub }) => {
              const active = sub ? sub.id === subcategoryId && cat.id === categoryId : cat.id === categoryId;
              return (
                <button
                  key={sub ? `${cat.id}:${sub.id}` : cat.id}
                  type="button"
                  onClick={() => (sub ? pick(cat, sub) : setBrowseId(cat.id))}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-left cursor-pointer hover:bg-light-gray ${
                    active ? 'bg-success-bg/60' : ''
                  }`}
                >
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm text-navy">{sub ? sub.label : cat.label}</span>
                    {sub && search.trim() ? <span className="block text-xs text-muted">{cat.label}</span> : null}
                    {!sub ? (
                      <span className="block text-xs text-muted">{(cat.subcategories || []).length} sous-catégories</span>
                    ) : null}
                  </span>
                  {active ? <span className="text-emerald">✓</span> : !sub ? <span className="text-muted">›</span> : null}
                </button>
              );
            })
          ) : (
            <p className="text-sm text-muted py-6 text-center">
              {search.trim() ? 'Aucune catégorie ne correspond.' : 'Aucune catégorie disponible.'}
            </p>
          )}
        </div>
      </AppModal>
    </div>
  );
}
