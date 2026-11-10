/** Catégories de dépenses — copie de koumi-pay/src/screens/ExpenseCategoriesScreen.js. */
import { useCallback, useEffect, useState } from 'react';
import { PageHeader, Spinner } from '../../components/layout/ModulePage';
import { AppButton, AppModal, AppToast, ConfirmModal, useToast } from '../../components/ui';
import {
  archiveExpenseCategory,
  asList,
  createExpenseCategory,
  listExpenseCategories,
  restoreExpenseCategory,
  updateExpenseCategory,
} from './api';
import { CategoryFormFields, CategoryIcon, INPUT } from './components';
import { EXPENSE_CATEGORY_ICONS } from './expenseUtils';

function ExpenseCategories() {
  const { toast, showToast } = useToast();
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showArchived, setShowArchived] = useState(false);
  const [search, setSearch] = useState('');
  const [editOpen, setEditOpen] = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState('#475569');
  const [icon, setIcon] = useState('tag-outline');
  const [saving, setSaving] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await listExpenseCategories(showArchived ? { include_archived: 'true' } : {});
      setCategories(asList(res));
    } catch {
      setCategories([]);
    } finally {
      setLoading(false);
    }
  }, [showArchived]);

  useEffect(() => {
    load();
  }, [load]);

  function openCreate() {
    setEditTarget(null);
    setName('');
    setDescription('');
    setColor('#475569');
    setIcon('tag-outline');
    setEditOpen(true);
  }

  function openEdit(cat) {
    setEditTarget(cat);
    setName(cat.name);
    setDescription(cat.description || '');
    setColor(cat.color || '#475569');
    setIcon(cat.icon || 'tag-outline');
    setEditOpen(true);
  }

  async function handleSave() {
    if (!name.trim()) {
      showToast({ message: 'Veuillez saisir un nom de catégorie.', type: 'error' });
      return;
    }
    setSaving(true);
    try {
      const body = { name: name.trim(), description: description.trim(), color, icon };
      if (editTarget) await updateExpenseCategory(editTarget.id, body);
      else await createExpenseCategory(body);
      setEditOpen(false);
      await load();
    } catch (e) {
      showToast({ message: e?.message || 'Impossible de sauvegarder.', type: 'error' });
    } finally {
      setSaving(false);
    }
  }

  async function handleArchive(cat) {
    setBusyId(cat.id);
    try {
      await archiveExpenseCategory(cat.id);
      setArchiveTarget(null);
      await load();
    } catch (e) {
      showToast({ message: e?.message || "Impossible d'archiver.", type: 'error' });
    } finally {
      setBusyId(null);
    }
  }

  async function handleRestore(cat) {
    setBusyId(cat.id);
    try {
      await restoreExpenseCategory(cat.id);
      await load();
    } catch (e) {
      showToast({ message: e?.message || 'Impossible de restaurer.', type: 'error' });
    } finally {
      setBusyId(null);
    }
  }

  const displayed = categories.filter((c) => !search || String(c.name || '').toLowerCase().includes(search.toLowerCase()));

  return (
    <>
      <PageHeader
        title="Catégories de dépenses"
        backTo="/expenses"
        actions={<AppButton label="Nouvelle catégorie" size="sm" icon={<span aria-hidden>＋</span>} onPress={openCreate} />}
      />

      <div className="flex items-center gap-2 mb-4">
        <input className={INPUT} placeholder="Rechercher…" value={search} onChange={(e) => setSearch(e.target.value)} />
        <button
          type="button"
          onClick={() => setShowArchived((v) => !v)}
          className={`whitespace-nowrap h-[42px] px-3 rounded-xl border text-sm font-medium cursor-pointer ${
            showArchived ? 'bg-success-bg border-emerald text-emerald' : 'bg-white border-border text-muted'
          }`}
          aria-pressed={showArchived}
        >
          🗄 Archivées
        </button>
      </div>

      {loading ? (
        <Spinner />
      ) : displayed.length === 0 ? (
        <div className="bg-white rounded-2xl border border-border p-8 text-center">
          <p className="text-4xl" aria-hidden>
            🏷️
          </p>
          <p className="text-base font-semibold text-navy mt-2">Aucune catégorie</p>
          <p className="text-sm text-muted mt-1">Créez des catégories pour classer vos dépenses.</p>
          <AppButton label="Créer une catégorie" variant="secondary" size="sm" className="mt-4" onPress={openCreate} />
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-3">
          {displayed.map((cat) => (
            <div key={cat.id} className={`bg-white rounded-2xl border border-border p-4 flex items-center gap-3 ${!cat.is_active ? 'opacity-60' : ''}`}>
              <CategoryIcon category={cat} size={44} />
              <div className="flex-1 min-w-0">
                <p className={`text-sm font-semibold text-navy truncate ${!cat.is_active ? 'line-through' : ''}`}>{cat.name}</p>
                {cat.description ? <p className="text-xs text-muted truncate">{cat.description}</p> : null}
                <p className="text-xs text-muted">
                  {cat.expenses_count} dépense{cat.expenses_count !== 1 ? 's' : ''}
                </p>
              </div>
              {cat.is_active ? (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => openEdit(cat)}
                    className="size-9 rounded-xl border border-border flex items-center justify-center text-navy hover:bg-light-gray cursor-pointer"
                    aria-label={`Modifier ${cat.name}`}
                    title="Modifier"
                  >
                    ✎
                  </button>
                  <button
                    type="button"
                    onClick={() => setArchiveTarget(cat)}
                    className="size-9 rounded-xl border border-border flex items-center justify-center text-muted hover:bg-light-gray cursor-pointer"
                    aria-label={`Archiver ${cat.name}`}
                    title="Archiver"
                  >
                    🗄
                  </button>
                </div>
              ) : (
                <AppButton label="Restaurer" variant="secondary" size="sm" loading={busyId === cat.id} onPress={() => handleRestore(cat)} />
              )}
            </div>
          ))}
        </div>
      )}

      <AppModal visible={editOpen} onClose={() => setEditOpen(false)} title={editTarget ? 'Modifier la catégorie' : 'Nouvelle catégorie'} scrollable>
        <CategoryFormFields
          name={name}
          onName={setName}
          description={description}
          onDescription={setDescription}
          color={color}
          onColor={setColor}
          icon={icon}
          onIcon={setIcon}
          icons={EXPENSE_CATEGORY_ICONS}
          namePlaceholder="Ex : Loyer, Transport, Salaires…"
        />
        <div className="flex gap-2 mt-5">
          <AppButton label="Annuler" variant="ghost" className="flex-1" onPress={() => setEditOpen(false)} />
          <AppButton label={editTarget ? 'Enregistrer' : 'Créer'} className="flex-1" loading={saving} onPress={handleSave} />
        </div>
      </AppModal>

      <ConfirmModal
        visible={Boolean(archiveTarget)}
        title="Archiver ?"
        message={archiveTarget ? `La catégorie "${archiveTarget.name}" sera masquée.` : ''}
        confirmText="Archiver"
        destructive
        busy={Boolean(archiveTarget) && busyId === archiveTarget.id}
        onConfirm={() => handleArchive(archiveTarget)}
        onClose={() => setArchiveTarget(null)}
      />
      <AppToast {...toast} />
    </>
  );
}

export { ExpenseCategories as ExpenseCategoriesScreen };
