/**
 * Détail d'une catégorie de menu — portage de MenuCategoryDetailScreen
 * (Master 3 §2.2) : plats de la catégorie, ajout d'un plat existant, retrait,
 * suppression d'un plat, renommage et suppression de la catégorie.
 * Catégorie par défaut KOUMI (`?kind=default`, id = type de plat) : ni
 * renommage, ni suppression, ni « Retirer » ; l'ajout envoie `dish_type_id`
 * (le plat quitte sa catégorie perso).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { AppButton, AppModal, AppToast, ConfirmModal, useToast } from '../../components/ui';
import { CenterMessage, PageHeader, Spinner } from '../../components/layout/ModulePage';
import { formatGnf } from '../../utils/money';
import { asList, deleteMenuCategory, deleteMenuItem, getMenuCategoryDetail, getMenuItems, setMenuItemCategory } from './api';
import { MenuCategoryForm } from './MenuCategoryForm';
import { DishThumb, RestaurantPage, RetryButton } from './shared';
import { errorMessage } from './utils';

function CategoryDetail({ shop, categoryId, kind }) {
  const navigate = useNavigate();
  const shopId = shop.id;
  const isDefault = kind === 'default';
  const { toast, showToast } = useToast();
  const [category, setCategory] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [allDishes, setAllDishes] = useState([]);
  const [pickerLoading, setPickerLoading] = useState(false);
  const [busyDishId, setBusyDishId] = useState(null);
  const [renaming, setRenaming] = useState(false);
  // { type: 'remove' | 'deleteDish' | 'deleteCategory', dish? }
  const [confirm, setConfirm] = useState(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      setCategory(await getMenuCategoryDetail(categoryId, { kind, shopId }));
    } catch (e) {
      setError(errorMessage(e, 'Impossible de charger cette catégorie.'));
    } finally {
      setLoading(false);
    }
  }, [categoryId, kind, shopId]);

  useEffect(() => {
    load();
  }, [load]);

  const items = useMemo(() => category?.items || [], [category]);
  const currentIds = useMemo(() => new Set(items.map((d) => d.id)), [items]);
  const candidates = allDishes.filter((d) => !currentIds.has(d.id));
  const toastError = (e, fallback) => showToast({ message: errorMessage(e, fallback), type: 'error', duration: 5000 });

  async function openPicker() {
    setPickerOpen(true);
    setPickerLoading(true);
    try {
      setAllDishes(asList(await getMenuItems({ shopId })));
    } catch (e) {
      toastError(e, 'Plats indisponibles. Réessayez.');
      setPickerOpen(false);
    } finally {
      setPickerLoading(false);
    }
  }

  async function assign(dish, targetCategoryId) {
    setBusyDishId(dish.id);
    try {
      await setMenuItemCategory(dish.id, targetCategoryId, { kind: targetCategoryId && isDefault ? 'default' : 'custom' });
      await load();
      return true;
    } catch (e) {
      toastError(e, 'Modification impossible. Réessayez.');
      return false;
    } finally {
      setBusyDishId(null);
    }
  }

  async function runConfirm() {
    if (!confirm) return;
    setConfirmBusy(true);
    try {
      if (confirm.type === 'remove') {
        await assign(confirm.dish, null);
      } else if (confirm.type === 'deleteDish') {
        try {
          await deleteMenuItem(confirm.dish.id);
          await load();
        } catch (e) {
          toastError(e, 'Suppression impossible. Réessayez.');
        }
      } else if (confirm.type === 'deleteCategory') {
        try {
          await deleteMenuCategory(categoryId);
          navigate('/restaurant/menus', { replace: true });
          return;
        } catch (e) {
          toastError(e, 'Suppression impossible. Réessayez.');
        }
      }
    } finally {
      setConfirmBusy(false);
      setConfirm(null);
    }
  }

  const title = category ? `${category.emoji ? `${category.emoji} ` : ''}${String(category.name || '').toUpperCase()}` : 'Catégorie';

  const confirmCopy = {
    remove: {
      title: 'Retirer de la catégorie',
      message: `« ${confirm?.dish?.name} » restera publié, mais ne sera plus rangé dans ${category?.name}.`,
      confirmText: 'Retirer',
    },
    deleteDish: {
      title: 'Supprimer ce plat',
      message: `« ${confirm?.dish?.name} » sera retiré de votre menu et de KOUMI.`,
      confirmText: 'Supprimer',
      destructive: true,
    },
    deleteCategory: {
      title: 'Supprimer cette catégorie',
      message: items.length
        ? `Les ${items.length} plat(s) resteront publiés, sans catégorie.`
        : 'Cette catégorie sera retirée de votre menu.',
      confirmText: 'Supprimer',
      destructive: true,
    },
  }[confirm?.type || 'remove'];

  return (
    <>
      <PageHeader
        title={title}
        subtitle={category ? `${items.length} plat${items.length > 1 ? 's' : ''}` : shop.name}
        backTo="/restaurant/menus"
        actions={
          category && !isDefault ? (
            <AppButton label="Renommer" variant="ghost" icon={<span>✏️</span>} onPress={() => setRenaming(true)} />
          ) : null
        }
      />

      {loading ? (
        <Spinner />
      ) : error ? (
        <CenterMessage message={error} action={<RetryButton onClick={load} />} />
      ) : (
        <div className="flex flex-col gap-3">
          <AppButton label="Ajouter un plat à cette catégorie" icon={<span>＋</span>} className="w-full sm:w-fit" onPress={openPicker} />

          {!items.length ? (
            <CenterMessage
              title="Aucun plat dans cette catégorie"
              message="Ajoutez des plats existants ou publiez-en un nouveau."
              action={<AppButton label="Publier un nouveau plat" variant="secondary" onPress={() => navigate('/restaurant/plats/nouveau')} />}
            />
          ) : (
            <div className="grid gap-2 md:grid-cols-2">
              {items.map((dish) => (
                <div key={dish.id} className="bg-white border border-border rounded-2xl p-3 flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => navigate(`/restaurant/plats/${dish.id}`)}
                    className="flex items-start gap-3 text-left cursor-pointer"
                  >
                    <DishThumb url={dish.image_url} />
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-semibold text-navy truncate">{dish.name}</span>
                      <span className="block text-sm font-bold text-emerald">{formatGnf(dish.price)}</span>
                      {dish.description ? <span className="block text-xs text-muted line-clamp-2">{dish.description}</span> : null}
                      {dish.status !== 'available' ? <span className="block text-xs font-medium text-red-500">Indisponible</span> : null}
                    </span>
                  </button>
                  <div className="flex justify-end gap-2">
                    {!isDefault ? (
                      <button
                        type="button"
                        disabled={busyDishId === dish.id}
                        onClick={() => setConfirm({ type: 'remove', dish })}
                        className="px-3 py-1.5 rounded-lg border border-border text-xs font-medium text-navy cursor-pointer hover:bg-light-gray disabled:opacity-50"
                      >
                        ⊖ Retirer
                      </button>
                    ) : null}
                    <button
                      type="button"
                      disabled={busyDishId === dish.id}
                      onClick={() => setConfirm({ type: 'deleteDish', dish })}
                      aria-label={`Supprimer ${dish.name}`}
                      className="px-3 py-1.5 rounded-lg border border-danger-border text-xs font-medium text-red-500 cursor-pointer hover:bg-danger-bg-soft disabled:opacity-50"
                    >
                      🗑
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {isDefault ? (
            <p className="text-xs text-muted">
              Catégorie par défaut KOUMI, présente pour tous les restaurants : elle ne se renomme pas et ne se supprime pas.
            </p>
          ) : (
            <button
              type="button"
              onClick={() => setConfirm({ type: 'deleteCategory' })}
              className="w-full sm:w-fit flex items-center justify-center gap-2 rounded-xl border border-danger-border bg-white text-red-500 text-sm font-semibold px-4 py-3 cursor-pointer hover:bg-danger-bg-soft"
            >
              🗑 Supprimer cette catégorie
            </button>
          )}
        </div>
      )}

      <AppModal visible={pickerOpen} onClose={() => setPickerOpen(false)} title={`Ajouter à ${category?.name || ''}`} scrollable>
        {pickerLoading ? (
          <Spinner />
        ) : !candidates.length ? (
          <p className="text-sm text-muted">Tous vos plats sont déjà dans cette catégorie.</p>
        ) : (
          <div className="flex flex-col divide-y divide-border">
            {candidates.map((dish) => (
              <button
                key={dish.id}
                type="button"
                disabled={busyDishId === dish.id}
                onClick={() => assign(dish, categoryId)}
                className="flex items-center gap-3 py-2.5 text-left cursor-pointer disabled:opacity-60"
              >
                <DishThumb url={dish.image_url} size="size-11" rounded="rounded-lg" />
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-medium text-navy truncate">{dish.name}</span>
                  <span className="block text-xs text-muted truncate">
                    {formatGnf(dish.price)}
                    {dish.category_name ? ` · actuellement : ${dish.category_name}` : ' · sans catégorie'}
                  </span>
                </span>
                {busyDishId === dish.id ? (
                  <span className="size-5 rounded-full border-2 border-emerald border-t-transparent animate-spin" />
                ) : (
                  <span className="text-emerald text-xl">⊕</span>
                )}
              </button>
            ))}
          </div>
        )}
      </AppModal>

      <AppModal visible={renaming} onClose={() => setRenaming(false)} title="Modifier la catégorie" scrollable>
        {renaming && category ? (
          <MenuCategoryForm
            shopId={shopId}
            existing={{ id: categoryId, name: category.name, emoji: category.emoji }}
            onCancel={() => setRenaming(false)}
            onSaved={() => {
              setRenaming(false);
              load();
            }}
          />
        ) : null}
      </AppModal>

      <ConfirmModal
        visible={Boolean(confirm)}
        title={confirmCopy.title}
        message={confirmCopy.message}
        confirmText={confirmCopy.confirmText}
        destructive={confirmCopy.destructive}
        busy={confirmBusy}
        onConfirm={runConfirm}
        onClose={() => !confirmBusy && setConfirm(null)}
      />
      <AppToast {...toast} />
    </>
  );
}

export function MenuCategoryDetailPage() {
  const { categoryId } = useParams();
  const [params] = useSearchParams();
  const kind = params.get('kind') === 'default' ? 'default' : 'custom';
  return (
    <RestaurantPage>
      {(shop) => <CategoryDetail key={`${kind}:${categoryId}`} shop={shop} categoryId={categoryId} kind={kind} />}
    </RestaurantPage>
  );
}
