/**
 * Catégorie officielle KOUMI + sous-catégories (plusieurs) d'une boutique —
 * comme koumi-pay SellerSetupScreen / PartnerOnboardingScreen. Le référentiel
 * vient du serveur (`/meta/boutique-categories/`), les identifiants partent
 * tels quels dans `boutique_category` / `boutique_subcategories`.
 */
import { useEffect, useState } from 'react';
import { getBoutiqueCategories } from '../../api/meta';

/** Charge le référentiel quand `enabled` (secteur Boutique). */
export function useBoutiqueCategories(enabled) {
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!enabled) return undefined;
    let cancelled = false;
    setLoading(true);
    setError('');
    getBoutiqueCategories()
      .then((json) => {
        if (!cancelled) setCategories(json?.data?.categories || []);
      })
      .catch(() => {
        if (!cancelled) setError('Impossible de charger les catégories boutique.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  return { categories, loading, error };
}

export function BoutiqueCategoryFields({ categories, loading, error, categoryId, subcategoryIds, onChange }) {
  const current = categories.find((c) => String(c.id) === String(categoryId));
  const subs = current?.subcategories || [];

  function toggle(id) {
    const next = subcategoryIds.includes(id) ? subcategoryIds.filter((v) => v !== id) : [...subcategoryIds, id];
    onChange({ categoryId, subcategoryIds: next });
  }

  return (
    <div className="flex flex-col gap-3">
      <div>
        <label className="block text-sm font-medium text-navy mb-1.5">Catégorie principale</label>
        <select
          value={categoryId}
          disabled={loading}
          onChange={(e) => onChange({ categoryId: e.target.value, subcategoryIds: [] })}
          className="w-full rounded-xl border border-border px-3.5 py-3 bg-white text-[15px] text-navy"
        >
          <option value="">{loading ? 'Chargement…' : 'Sélectionnez une catégorie'}</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
        {error ? <p className="text-xs text-danger mt-1">{error}</p> : null}
      </div>
      {subs.length ? (
        <div>
          <label className="block text-sm font-medium text-navy mb-1.5">
            Sous-catégories <span className="text-muted font-normal">(une ou plusieurs)</span>
          </label>
          <div className="flex flex-wrap gap-2">
            {subs.map((s) => {
              const on = subcategoryIds.includes(s.id);
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => toggle(s.id)}
                  className={`text-[13px] px-3 py-1.5 rounded-full border cursor-pointer ${
                    on ? 'bg-emerald border-emerald text-white' : 'bg-white border-border text-navy hover:bg-light-gray'
                  }`}
                >
                  {on ? '✓ ' : ''}
                  {s.label}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}
