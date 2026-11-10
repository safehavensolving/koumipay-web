/**
 * Catégories de bénéficiaires (KOUMI PAI `BeneficiaryCategoriesScreen`) :
 * création, modification (nom, description, couleur, icône), archivage et
 * restauration.
 */
import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../../api/client';
import { AppButton, AppModal, ConfirmModal } from '../../components/ui';
import { CenterMessage, ModulePage, PageHeader, Spinner } from '../../components/layout/ModulePage';
import {
  archiveBeneficiaryCategory,
  createBeneficiaryCategory,
  listBeneficiaryCategories,
  restoreBeneficiaryCategory,
  updateBeneficiaryCategory,
} from './api';
import { BeneficiaryCategoryFields, SearchBar } from './components';
import { useAlert } from './useAlert';
import { DEFAULT_CAT_COLOR, iconEmoji, tint, unwrapList } from './helpers';

function CategoryCard({ cat, onEdit, onArchive, onRestore, archived = false }) {
  const color = archived ? '#94A3B8' : cat.color || DEFAULT_CAT_COLOR;
  const count = cat.beneficiaries_count || 0;
  return (
    <div className={`flex items-center gap-3 bg-white border border-border rounded-2xl p-3.5 ${archived ? 'opacity-70' : ''}`}>
      <span className="size-12 rounded-full flex items-center justify-center text-2xl flex-shrink-0" style={{ backgroundColor: tint(color) }}>
        {iconEmoji(cat.icon)}
      </span>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 min-w-0">
          <p className={`text-[15px] font-semibold truncate ${archived ? 'text-muted line-through' : 'text-navy'}`}>{cat.name}</p>
          {archived ? (
            <span className="rounded-full bg-neutral-bg text-muted text-[11px] font-semibold px-2 py-0.5 flex-shrink-0">🗄️ Archivée</span>
          ) : (
            <span
              className="rounded-full border text-[11px] font-semibold px-2 py-0.5 flex-shrink-0"
              style={{ color, backgroundColor: tint(color, '15'), borderColor: tint(color, '40') }}
            >
              {count} bénéf.
            </span>
          )}
        </div>
        {cat.description ? (
          <p className="text-xs text-muted line-clamp-2">{cat.description}</p>
        ) : (
          <p className="text-xs text-muted italic">Aucune description</p>
        )}
      </div>
      <div className="flex gap-1.5 flex-shrink-0">
        {archived ? (
          <button
            type="button"
            onClick={onRestore}
            title="Restaurer"
            className="size-9 rounded-xl bg-success-bg text-emerald flex items-center justify-center cursor-pointer"
          >
            ↺
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={onEdit}
              title="Modifier"
              className="size-9 rounded-xl bg-light-gray flex items-center justify-center cursor-pointer"
            >
              ✏️
            </button>
            <button
              type="button"
              onClick={onArchive}
              title="Archiver"
              className="size-9 rounded-xl bg-warning-bg-soft flex items-center justify-center cursor-pointer"
            >
              🗄️
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function BeneficiaryCategories() {
  const dialog = useAlert();
  const [categories, setCategories] = useState([]);
  const [archived, setArchived] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showArchived, setShowArchived] = useState(false);

  const [editVisible, setEditVisible] = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [editName, setEditName] = useState('');
  const [editColor, setEditColor] = useState(DEFAULT_CAT_COLOR);
  const [editIcon, setEditIcon] = useState('tag-outline');
  const [editDesc, setEditDesc] = useState('');
  const [saving, setSaving] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState(null);
  const [archiving, setArchiving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setCategories(unwrapList(await listBeneficiaryCategories()));
      const all = unwrapList(await listBeneficiaryCategories({ include_archived: 'true' }));
      setArchived(all.filter((c) => !c.is_active));
    } catch {
      setCategories([]);
      setArchived([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  function openCreate() {
    setEditTarget(null);
    setEditName('');
    setEditColor(DEFAULT_CAT_COLOR);
    setEditIcon('tag-outline');
    setEditDesc('');
    setEditVisible(true);
  }

  function openEdit(cat) {
    setEditTarget(cat);
    setEditName(cat.name);
    setEditColor(cat.color || DEFAULT_CAT_COLOR);
    setEditIcon(cat.icon || 'tag-outline');
    setEditDesc(cat.description || '');
    setEditVisible(true);
  }

  async function handleSave() {
    if (!editName.trim()) {
      dialog.show('Nom requis', 'Le nom de la catégorie est obligatoire.');
      return;
    }
    setSaving(true);
    try {
      const body = { name: editName.trim(), color: editColor, icon: editIcon, description: editDesc.trim() };
      if (editTarget) await updateBeneficiaryCategory(editTarget.id, body);
      else await createBeneficiaryCategory(body);
      setEditVisible(false);
      load();
    } catch (e) {
      dialog.show('Erreur', e instanceof ApiError ? e.message : 'Opération impossible.');
    } finally {
      setSaving(false);
    }
  }

  async function handleArchive() {
    if (!archiveTarget) return;
    setArchiving(true);
    try {
      await archiveBeneficiaryCategory(archiveTarget.id);
      setArchiveTarget(null);
      load();
    } catch (e) {
      setArchiveTarget(null);
      dialog.show('Erreur', e instanceof ApiError ? e.message : 'Archivage impossible.');
    } finally {
      setArchiving(false);
    }
  }

  async function handleRestore(cat) {
    try {
      await restoreBeneficiaryCategory(cat.id);
      load();
    } catch (e) {
      dialog.show('Erreur', e instanceof ApiError ? e.message : 'Restauration impossible.');
    }
  }

  const filtered = search.trim()
    ? categories.filter((c) => c.name.toLowerCase().includes(search.toLowerCase()))
    : categories;
  const totalBenef = categories.reduce((s, c) => s + (c.beneficiaries_count || 0), 0);

  return (
    <>
      <PageHeader
        title="Catégories"
        subtitle="Gérer les catégories de bénéficiaires"
        backTo="/beneficiaries"
        actions={<AppButton label="Nouvelle catégorie" icon={<span>＋</span>} size="sm" onPress={openCreate} />}
      />

      <div className="bg-navy rounded-2xl p-5 text-white flex items-center mb-4">
        <div className="flex-1 text-center">
          <p className="text-2xl font-bold">{categories.length}</p>
          <p className="text-xs text-white/70">Catégories</p>
        </div>
        <span className="w-px h-10 bg-white/20" />
        <div className="flex-1 text-center">
          <p className="text-2xl font-bold">{totalBenef}</p>
          <p className="text-xs text-white/70">Bénéficiaires assignés</p>
        </div>
      </div>

      <SearchBar value={search} onChange={setSearch} placeholder="Rechercher une catégorie..." className="mb-3" />
      <p className="text-sm text-muted mb-2">
        {filtered.length} catégorie{filtered.length !== 1 ? 's' : ''}
      </p>

      {loading ? (
        <Spinner />
      ) : !filtered.length ? (
        <CenterMessage
          title="Aucune catégorie"
          message="Cliquez sur « Nouvelle catégorie » pour créer votre première catégorie."
        />
      ) : (
        <div className="grid gap-2 md:grid-cols-2">
          {filtered.map((cat) => (
            <CategoryCard key={cat.id} cat={cat} onEdit={() => openEdit(cat)} onArchive={() => setArchiveTarget(cat)} />
          ))}
        </div>
      )}

      {archived.length > 0 ? (
        <div className="mt-5">
          <button
            type="button"
            onClick={() => setShowArchived((v) => !v)}
            className="w-full flex items-center gap-2 rounded-xl bg-white border border-border px-4 py-3 text-sm text-muted cursor-pointer"
          >
            🗄️
            <span className="flex-1 text-left">
              {archived.length} catégorie{archived.length > 1 ? 's' : ''} archivée{archived.length > 1 ? 's' : ''}
            </span>
            <span>{showArchived ? '▴' : '▾'}</span>
          </button>
          {showArchived ? (
            <div className="grid gap-2 md:grid-cols-2 mt-2">
              {archived.map((cat) => (
                <CategoryCard key={cat.id} cat={cat} archived onRestore={() => handleRestore(cat)} />
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      <AppModal
        visible={editVisible}
        onClose={() => setEditVisible(false)}
        title={editTarget ? 'Modifier la catégorie' : 'Nouvelle catégorie'}
        scrollable
      >
        <BeneficiaryCategoryFields
          name={editName}
          setName={setEditName}
          color={editColor}
          setColor={setEditColor}
          icon={editIcon}
          setIcon={setEditIcon}
          desc={editDesc}
          setDesc={setEditDesc}
        />
        <div className="flex gap-2 mt-5">
          <AppButton label="Annuler" variant="ghost" className="flex-1" onPress={() => setEditVisible(false)} disabled={saving} />
          <AppButton label={editTarget ? 'Enregistrer' : 'Créer'} className="flex-1" loading={saving} onPress={handleSave} />
        </div>
      </AppModal>

      <ConfirmModal
        visible={Boolean(archiveTarget)}
        title="Archiver la catégorie"
        message={
          archiveTarget
            ? `Archiver "${archiveTarget.name}" ? Elle n'apparaîtra plus dans les listes mais les bénéficiaires liés sont conservés. Vous pourrez la restaurer à tout moment.`
            : ''
        }
        confirmText="Archiver"
        destructive
        busy={archiving}
        onConfirm={handleArchive}
        onClose={() => setArchiveTarget(null)}
      />
      {dialog.node}
    </>
  );
}

export function BeneficiaryCategoriesPage() {
  return <ModulePage>{() => <BeneficiaryCategories />}</ModulePage>;
}
