/**
 * Mes Menus — portage de MenuCategoriesScreen (Master 3 §2.1, retours du
 * 18 sept. et du 5 oct. 2026) : lien du menu digital à copier, catégories du
 * restaurateur (réordonnables) puis catégories par défaut KOUMI (badge « Par
 * défaut », ordre KOUMI). Un clic sur une catégorie la déplie sur place ;
 * ses plats sont chargés à la première ouverture puis gardés en mémoire.
 */
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppButton, AppToast, useToast } from '../../components/ui';
import { CenterMessage, PageHeader, Spinner } from '../../components/layout/ModulePage';
import { copyToClipboard } from '../../utils/shareLinks';
import { formatGnf } from '../../utils/money';
import { asList, getMenuCategories, getMenuCategoryDetail, getMenuLink, reorderMenuCategories } from './api';
import { DishThumb, LinkField, RestaurantPage, RetryButton } from './shared';
import { errorMessage } from './utils';

const keyOf = (c) => `${c.kind || 'custom'}:${c.id}`;

function Menus({ shop }) {
  const navigate = useNavigate();
  const shopId = shop.id;
  const { toast, showToast } = useToast();
  const [categories, setCategories] = useState([]);
  const [link, setLink] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reordering, setReordering] = useState(false);
  const [savingOrder, setSavingOrder] = useState(false);
  const [expanded, setExpanded] = useState({});
  const [dishes, setDishes] = useState({});
  const [dishesLoading, setDishesLoading] = useState({});

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [rows, linkData] = await Promise.all([
        getMenuCategories({ shopId, includeDefaults: true }),
        getMenuLink({ shopId }).catch(() => null),
      ]);
      setCategories(asList(rows));
      setLink(linkData);
    } catch (e) {
      setError(errorMessage(e, 'Impossible de charger vos menus.'));
    } finally {
      setLoading(false);
    }
  }, [shopId]);

  useEffect(() => {
    load();
  }, [load]);

  async function toggleCategory(category) {
    const key = keyOf(category);
    const willOpen = !expanded[key];
    setExpanded((prev) => ({ ...prev, [key]: willOpen }));
    if (!willOpen || dishes[key] !== undefined) return;
    setDishesLoading((prev) => ({ ...prev, [key]: true }));
    try {
      const data = await getMenuCategoryDetail(category.id, { kind: category.kind === 'default' ? 'default' : 'custom', shopId });
      setDishes((prev) => ({ ...prev, [key]: Array.isArray(data?.items) ? data.items : [] }));
    } catch (e) {
      showToast({ message: errorMessage(e, 'Plats indisponibles. Réessayez.'), type: 'error' });
      setExpanded((prev) => ({ ...prev, [key]: false }));
    } finally {
      setDishesLoading((prev) => ({ ...prev, [key]: false }));
    }
  }

  async function copyLink() {
    if (!link?.url) return;
    showToast(
      (await copyToClipboard(link.url))
        ? { message: 'Lien copié !', type: 'success' }
        : { message: 'Copie impossible — sélectionnez le lien à la main.', type: 'error' }
    );
  }

  // Seules les catégories du restaurateur se réordonnent ; les défauts suivent, dans l'ordre KOUMI.
  const customCount = categories.filter((c) => c.kind !== 'default').length;

  async function move(index, delta) {
    const target = index + delta;
    if (target < 0 || target >= customCount || savingOrder) return;
    const next = [...categories];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    setCategories(next);
    setSavingOrder(true);
    try {
      await reorderMenuCategories({ shopId, categoryIds: next.filter((c) => c.kind !== 'default').map((c) => c.id) });
    } catch (e) {
      showToast({ message: errorMessage(e, 'Ordre non enregistré. Réessayez.'), type: 'error' });
      load();
    } finally {
      setSavingOrder(false);
    }
  }

  const totalDishes = categories.reduce((sum, c) => sum + Number(c.items_count || 0), 0);

  return (
    <>
      <PageHeader title="Mes Menus" subtitle={shop.name} backTo="/restaurant" />

      <section className="bg-white border border-border rounded-2xl p-4 mb-4">
        <p className="text-[15px] font-semibold text-navy">📖 Menu digital</p>
        {link?.url ? <LinkField value={link.url} onCopy={copyLink} /> : <p className="text-sm text-muted mt-1">Lien indisponible</p>}
        {link && !link.is_public ? (
          <p className="text-xs text-warning-text mt-2">Visible par les clients dès validation du restaurant par KOUMI.</p>
        ) : (
          <p className="text-xs text-muted mt-2">Mis à jour en temps réel : chaque plat ajouté ou modifié y apparaît aussitôt.</p>
        )}
      </section>

      <div className="flex gap-2 mb-2">
        <AppButton
          label="Nouvelle catégorie de menu"
          icon={<span>＋</span>}
          className="flex-1 sm:flex-none"
          onPress={() => navigate('/restaurant/menus/nouveau')}
        />
        {customCount > 1 ? (
          <AppButton
            label={reordering ? 'Terminé' : 'Réorganiser'}
            variant={reordering ? 'primary' : 'ghost'}
            icon={<span>{reordering ? '✓' : '⇅'}</span>}
            onPress={() => setReordering((v) => !v)}
          />
        ) : null}
      </div>
      {reordering ? <p className="text-xs text-muted mb-3">Utilisez les flèches pour changer l'ordre des onglets sur KOUMI.</p> : null}

      {loading ? (
        <Spinner />
      ) : error ? (
        <CenterMessage message={error} action={<RetryButton onClick={load} />} />
      ) : !categories.length ? (
        <CenterMessage
          title="Aucune catégorie"
          message="Les catégories par défaut KOUMI et les vôtres (Assiettes, Promos…) deviennent les onglets de votre menu sur KOUMI."
        />
      ) : (
        <div className="flex flex-col gap-2 mt-3">
          <p className="text-sm text-muted">
            {categories.length} catégorie{categories.length > 1 ? 's' : ''} · {totalDishes} plat{totalDishes > 1 ? 's' : ''}
          </p>
          {categories.map((category, index) => {
            const isDefault = category.kind === 'default';
            const key = keyOf(category);
            const isOpen = Boolean(expanded[key]) && !reordering;
            const list = dishes[key];
            const count = Number(category.items_count || 0);
            return (
              <div key={key} className={`bg-white border rounded-2xl overflow-hidden ${isOpen ? 'border-emerald' : 'border-border'}`}>
                <div className="flex items-center gap-3 p-3">
                  <button
                    type="button"
                    onClick={() => toggleCategory(category)}
                    disabled={reordering}
                    aria-expanded={isOpen}
                    className="flex-1 min-w-0 flex items-center gap-3 text-left cursor-pointer disabled:cursor-default"
                  >
                    <span className="size-11 rounded-xl bg-light-gray flex items-center justify-center text-xl flex-shrink-0">
                      {category.emoji || '🍽️'}
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-bold text-navy uppercase truncate">{category.name}</span>
                        {isDefault ? (
                          <span className="text-[10px] font-semibold bg-neutral-bg text-muted px-1.5 py-0.5 rounded">Par défaut</span>
                        ) : null}
                      </span>
                      <span className="block text-xs text-muted">
                        {count} plat{count > 1 ? 's' : ''}
                      </span>
                    </span>
                    {!reordering ? <span className="text-muted text-sm">{isOpen ? '▲' : '▼'}</span> : null}
                  </button>
                  {reordering && !isDefault ? (
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => move(index, -1)}
                        disabled={index === 0 || savingOrder}
                        aria-label="Monter"
                        className="size-9 rounded-lg border border-border text-navy cursor-pointer disabled:opacity-30"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        onClick={() => move(index, 1)}
                        disabled={index === customCount - 1 || savingOrder}
                        aria-label="Descendre"
                        className="size-9 rounded-lg border border-border text-navy cursor-pointer disabled:opacity-30"
                      >
                        ↓
                      </button>
                    </div>
                  ) : null}
                </div>
                {isOpen ? (
                  <div className="border-t border-border bg-light-gray/40 px-3 py-2">
                    {dishesLoading[key] ? (
                      <Spinner />
                    ) : !list?.length ? (
                      <p className="text-sm text-muted py-3 text-center">Aucun plat dans cette catégorie.</p>
                    ) : (
                      list.map((dish) => (
                        <button
                          key={dish.id}
                          type="button"
                          onClick={() => navigate(`/restaurant/plats/${dish.id}`)}
                          className="w-full flex items-center gap-3 py-2 text-left cursor-pointer hover:bg-white rounded-xl px-1"
                        >
                          <DishThumb url={dish.image_url} size="size-10" rounded="rounded-lg" />
                          <span className="flex-1 min-w-0">
                            <span className="block text-sm font-medium text-navy truncate">{dish.name}</span>
                            <span className="block text-xs text-emerald font-semibold">{formatGnf(dish.price)}</span>
                          </span>
                          {dish.status !== 'available' ? <span className="text-xs font-medium text-red-500">Indisponible</span> : null}
                          <span className="text-muted">›</span>
                        </button>
                      ))
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        navigate(`/restaurant/menus/${category.id}${isDefault ? '?kind=default' : ''}`)
                      }
                      className="w-full mt-1 py-2 text-sm font-semibold text-emerald cursor-pointer"
                    >
                      ⚙️ {isDefault ? 'Ajouter un plat' : 'Gérer la catégorie'}
                    </button>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
      <AppToast {...toast} />
    </>
  );
}

export function MenuCategoriesPage() {
  return <RestaurantPage>{(shop) => <Menus shop={shop} />}</RestaurantPage>;
}
