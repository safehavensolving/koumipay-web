/**
 * Catégories (rayons) du catalogue — portage de ProductCategoriesScreen,
 * ProductCategoryCreateScreen, ProductCategoryDetailScreen et
 * ProductCategoryEditScreen.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AppButton, ConfirmModal } from '../../components/ui';
import { CenterMessage, Chip, PageHeader, Spinner } from '../../components/layout/ModulePage';
import { Field, FormSection, INPUT } from '../../components/boutique/productForm/FormParts';
import { ApiError, resolveApiAssetUrl } from '../../api/client';
import { listProductCategories } from '../../api/partnerDomain';
import {
  createProductCategory,
  deactivateProductCategory,
  fetchAllPages,
  getProductCategory,
  reactivateProductCategory,
  updateProductCategory,
} from './api';
import { ErrorBox, SearchField } from './shared';
import { useStock } from './stockUtils';

const FILTERS = [
  { key: 'all', label: 'Toutes' },
  { key: 'active', label: 'Actives' },
  { key: 'inactive', label: 'Inactives' },
];

function StatusBadge({ active }) {
  return (
    <span
      className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
        active ? 'bg-success-bg text-success-text' : 'bg-neutral-bg text-muted'
      }`}
    >
      {active ? 'Active' : 'Inactive'}
    </span>
  );
}

function CategoryImage({ url, className }) {
  const [failed, setFailed] = useState(false);
  const src = url && !failed ? resolveApiAssetUrl(url) : '';
  if (!src) {
    return <div className={`bg-success-bg flex items-center justify-center text-2xl ${className}`}>🏷️</div>;
  }
  return <img src={src} alt="" onError={() => setFailed(true)} className={`object-cover bg-neutral-bg ${className}`} />;
}

// ── Liste ────────────────────────────────────────────────────────────────────

export function ProductCategoriesPage({ shop }) {
  const navigate = useNavigate();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('active');
  const [error, setError] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      // Toutes les pages (le serveur plafonne à 100 par page).
      const all = await fetchAllPages(listProductCategories, {
        shop_id: shop.id,
        search: debouncedSearch || undefined,
        is_active: statusFilter === 'all' ? undefined : statusFilter === 'active' ? 'true' : 'false',
      });
      setRows(all);
    } catch (e) {
      setRows([]);
      setError(e instanceof ApiError ? e.message : 'Impossible de charger les catégories.');
    } finally {
      setLoading(false);
    }
  }, [shop.id, debouncedSearch, statusFilter]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <>
      <PageHeader
        title="Catégories"
        subtitle={shop.name}
        backTo="/stock"
        actions={<AppButton label="Nouvelle catégorie" icon={<span>＋</span>} onPress={() => navigate('/stock/categories/nouvelle')} />}
      />

      <div className="bg-navy rounded-2xl p-5 mb-4">
        <p className="text-white text-[15px] font-semibold">Structurez votre catalogue</p>
        <p className="text-white/70 text-sm mt-1">
          Créez des catégories propres par boutique pour des produits mieux rangés et plus rapides à gérer.
        </p>
      </div>

      <div className="mb-3">
        <SearchField value={search} onChange={setSearch} placeholder="Rechercher une catégorie" />
      </div>
      <div className="flex gap-2 mb-4">
        {FILTERS.map((f) => (
          <Chip key={f.key} active={statusFilter === f.key} onClick={() => setStatusFilter(f.key)}>
            {f.label}
          </Chip>
        ))}
      </div>

      <ErrorBox message={error} onRetry={load} />

      {loading ? (
        <Spinner />
      ) : !rows.length && !error ? (
        <CenterMessage title="Aucune catégorie" message="Commencez par créer une catégorie pour organiser vos produits." />
      ) : (
        <div className="grid gap-2 md:grid-cols-2">
          {rows.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => navigate(`/stock/categories/${c.id}`)}
              className="flex items-center gap-3 bg-white border border-border rounded-2xl p-3 text-left hover:shadow-md transition cursor-pointer"
            >
              <CategoryImage url={c.image_url} className="size-14 rounded-xl flex-shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-[15px] font-semibold text-navy truncate">{c.name}</p>
                {c.description ? <p className="text-xs text-muted line-clamp-2">{c.description}</p> : null}
                <div className="flex flex-wrap gap-1.5 mt-1">
                  <StatusBadge active={c.is_active} />
                  {c.category_type === 'service' ? (
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-info-bg text-info-text">Service</span>
                  ) : null}
                </div>
              </div>
              <span className="text-muted">›</span>
            </button>
          ))}
        </div>
      )}
    </>
  );
}

// ── Formulaire commun (création / modification) ──────────────────────────────

function CategoryForm({ initial, submitLabel, savingLabel, onSubmit, requireName }) {
  const [name, setName] = useState(initial?.name || '');
  const [description, setDescription] = useState(initial?.description || '');
  const [remoteImageUrl, setRemoteImageUrl] = useState(initial?.image_url || '');
  const [imageFile, setImageFile] = useState(null);
  const [clearImage, setClearImage] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const previewUrl = useMemo(() => (imageFile ? URL.createObjectURL(imageFile) : ''), [imageFile]);
  useEffect(() => () => previewUrl && URL.revokeObjectURL(previewUrl), [previewUrl]);
  const shownImage = previewUrl || (clearImage ? '' : resolveApiAssetUrl(remoteImageUrl));

  async function submit() {
    if (!name.trim()) {
      setError('Le nom de la catégorie est obligatoire.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onSubmit({ name: name.trim(), description: description.trim(), imageFile, clearImage });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Erreur réseau.');
    } finally {
      setSaving(false);
    }
  }

  const canSubmit = !requireName || Boolean(name.trim());

  return (
    <div className="max-w-2xl flex flex-col gap-4">
      <FormSection title="Visuel" subtitle={initial ? 'Image de la catégorie' : 'Optionnel pour enrichir le catalogue'}>
        <div className="flex items-center gap-4">
          {shownImage ? (
            <img src={shownImage} alt="" className="size-24 rounded-2xl object-cover bg-neutral-bg" />
          ) : (
            <div className="size-24 rounded-2xl bg-success-bg flex items-center justify-center text-3xl">🏷️</div>
          )}
          <div className="flex flex-col gap-2">
            <label className="text-sm font-medium text-emerald border border-emerald rounded-xl px-3.5 py-2 cursor-pointer hover:bg-success-bg/40 text-center">
              {shownImage ? "Changer l'image" : 'Ajouter une image catégorie'}
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    setImageFile(file);
                    setClearImage(false);
                  }
                  e.target.value = '';
                }}
              />
            </label>
            {shownImage ? (
              <button
                type="button"
                onClick={() => {
                  setImageFile(null);
                  setRemoteImageUrl('');
                  setClearImage(true);
                }}
                className="text-sm text-danger cursor-pointer"
              >
                Retirer l'image
              </button>
            ) : null}
          </div>
        </div>
      </FormSection>

      <FormSection title="Informations" subtitle={initial ? 'Nom et description' : 'Nom et description de la catégorie'}>
        <Field label="Nom" required error={!name.trim() && error ? 'Le nom est obligatoire.' : ''}>
          <input value={name} onChange={(e) => setName(e.target.value)} className={INPUT} />
        </Field>
        <Field label="Description">
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} className={INPUT} />
        </Field>
      </FormSection>

      {error && name.trim() ? <p className="text-sm text-danger">{error}</p> : null}
      <AppButton label={saving ? savingLabel : submitLabel} size="lg" loading={saving} disabled={!canSubmit} onPress={submit} />
    </div>
  );
}

// ── Création ─────────────────────────────────────────────────────────────────

export function ProductCategoryCreatePage({ shop }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { showToast } = useStock();
  const categoryType = params.get('type') === 'service' ? 'service' : 'stockable';

  return (
    <>
      <PageHeader title="Nouvelle catégorie" subtitle={shop.name} backTo="/stock/categories" />
      <CategoryForm
        submitLabel="Créer la catégorie"
        savingLabel="Création…"
        requireName
        onSubmit={async ({ name, description, imageFile }) => {
          const json = await createProductCategory({
            shop_id: shop.id,
            name,
            description,
            image: imageFile || undefined,
            category_type: categoryType,
          });
          showToast({ message: 'La catégorie est prête pour vos produits.', type: 'success' });
          const id = json?.data?.id;
          navigate(id ? `/stock/categories/${id}` : '/stock/categories', { replace: true });
        }}
      />
    </>
  );
}

// ── Modification ─────────────────────────────────────────────────────────────

export function ProductCategoryEditPage({ categoryId }) {
  const navigate = useNavigate();
  const { showToast } = useStock();
  const [category, setCategory] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true);
    getProductCategory(categoryId)
      .then((json) => setCategory(json?.data ?? null))
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Chargement impossible.'))
      .finally(() => setLoading(false));
  }, [categoryId]);

  const detailUrl = `/stock/categories/${categoryId}`;

  if (loading) {
    return (
      <>
        <PageHeader title="Modifier catégorie" backTo={detailUrl} />
        <Spinner />
      </>
    );
  }
  if (!category) {
    return (
      <>
        <PageHeader title="Modifier catégorie" backTo="/stock/categories" />
        <CenterMessage message={error || 'Catégorie introuvable.'} />
      </>
    );
  }

  return (
    <>
      <PageHeader title="Modifier catégorie" subtitle={category.name || 'Catégorie'} backTo={detailUrl} />
      <CategoryForm
        initial={category}
        submitLabel="Enregistrer"
        savingLabel="Enregistrement…"
        onSubmit={async ({ name, description, imageFile, clearImage }) => {
          await updateProductCategory(categoryId, {
            name,
            description,
            clear_image: clearImage,
            image: imageFile || undefined,
          });
          showToast({ message: 'Les changements ont été enregistrés.', type: 'success' });
          navigate(detailUrl, { replace: true });
        }}
      />
    </>
  );
}

// ── Détail ───────────────────────────────────────────────────────────────────

export function ProductCategoryDetailPage({ categoryId }) {
  const navigate = useNavigate();
  const { showToast } = useStock();
  const [category, setCategory] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const json = await getProductCategory(categoryId);
      setCategory(json?.data ?? null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Chargement impossible.');
    } finally {
      setLoading(false);
    }
  }, [categoryId]);

  useEffect(() => {
    load();
  }, [load]);

  async function toggle() {
    setSubmitting(true);
    try {
      await (category.is_active ? deactivateProductCategory : reactivateProductCategory)(category.id);
      setConfirm(false);
      showToast({ message: category.is_active ? 'Catégorie désactivée.' : 'Catégorie réactivée.', type: 'success' });
      await load();
    } catch (e) {
      setConfirm(false);
      showToast({ message: e instanceof ApiError ? e.message : 'Erreur réseau.', type: 'error' });
    } finally {
      setSubmitting(false);
    }
  }

  if (loading && !category) {
    return (
      <>
        <PageHeader title="Catégorie" backTo="/stock/categories" />
        <Spinner />
      </>
    );
  }
  if (!category) {
    return (
      <>
        <PageHeader title="Catégorie" backTo="/stock/categories" />
        <CenterMessage message={error || 'Catégorie introuvable.'} />
      </>
    );
  }

  return (
    <>
      <PageHeader title="Catégorie" subtitle={category.shop_name || 'Catalogue'} backTo="/stock/categories" />
      <div className="max-w-2xl flex flex-col gap-4">
        <div className="bg-white border border-border rounded-2xl overflow-hidden">
          <CategoryImage url={category.image_url} className="w-full h-48" />
          <div className="p-4">
            <p className="text-lg font-bold text-navy">{category.name}</p>
            <div className="flex gap-1.5 mt-1">
              <StatusBadge active={category.is_active} />
              {category.category_type === 'service' ? (
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-info-bg text-info-text">Service</span>
              ) : null}
            </div>
            {category.description ? <p className="text-sm text-navy mt-3 whitespace-pre-line">{category.description}</p> : null}
          </div>
        </div>

        <FormSection title="Détails" subtitle="Contexte boutique">
          <div className="flex justify-between gap-4 text-sm">
            <span className="text-muted">Boutique</span>
            <span className="text-navy text-right">{category.shop_name || '—'}</span>
          </div>
        </FormSection>

        <div className="flex gap-2">
          <AppButton label="Modifier" className="flex-1" onPress={() => navigate(`/stock/categories/${category.id}/modifier`)} />
          <button
            type="button"
            disabled={submitting}
            onClick={() => setConfirm(true)}
            className={`flex-1 py-3 px-5 text-sm rounded-xl font-medium border cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
              category.is_active
                ? 'border-danger-border text-danger hover:bg-danger-bg-soft'
                : 'border-emerald text-emerald hover:bg-success-bg/40'
            }`}
          >
            {submitting ? '…' : category.is_active ? 'Désactiver' : 'Réactiver'}
          </button>
        </div>
      </div>

      <ConfirmModal
        visible={confirm}
        title="Catégorie"
        message={category.is_active ? 'Désactiver cette catégorie ?' : 'Réactiver cette catégorie ?'}
        confirmText={category.is_active ? 'Désactiver' : 'Réactiver'}
        destructive={category.is_active}
        busy={submitting}
        onConfirm={toggle}
        onClose={() => !submitting && setConfirm(false)}
      />
    </>
  );
}
