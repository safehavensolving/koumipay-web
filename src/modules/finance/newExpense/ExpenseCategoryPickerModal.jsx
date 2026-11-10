/** Choix (ou création) de la catégorie d'une dépense — deux étapes comme sur le mobile. */
import { useEffect, useState } from 'react';
import { AppButton, AppModal } from '../../../components/ui';
import { asList, createExpenseCategory, listExpenseCategories } from '../api';
import { CategoryFormFields, CategoryIcon, INPUT } from '../components';
import { NEW_EXPENSE_CATEGORY_ICONS } from '../expenseUtils';

export function ExpenseCategoryPickerModal({ selected, onSelect, onClose, showToast }) {
  const [step, setStep] = useState('list');
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [name, setName] = useState('');
  const [color, setColor] = useState('#475569');
  const [icon, setIcon] = useState('tag-outline');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    listExpenseCategories()
      .then((json) => !cancelled && setCategories(asList(json)))
      .catch(() => !cancelled && setCategories([]))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleCreate() {
    if (!name.trim()) return;
    setSaving(true);
    try {
      const res = await createExpenseCategory({ name: name.trim(), color, icon });
      onSelect(res?.data ?? res);
    } catch (e) {
      showToast({ message: e?.message || 'Impossible de créer la catégorie.', type: 'error' });
    } finally {
      setSaving(false);
    }
  }

  if (step === 'create') {
    return (
      <AppModal visible onClose={onClose} title="Nouvelle catégorie" scrollable>
        <button type="button" onClick={() => setStep('list')} className="text-sm text-muted mb-3 cursor-pointer">
          ← Retour
        </button>
        <CategoryFormFields
          name={name}
          onName={setName}
          color={color}
          onColor={setColor}
          icon={icon}
          onIcon={setIcon}
          icons={NEW_EXPENSE_CATEGORY_ICONS}
          namePlaceholder="Ex : Loyer, Transport, Salaires…"
        />
        <div className="flex gap-2 mt-5">
          <AppButton label="Annuler" variant="ghost" className="flex-1" onPress={() => setStep('list')} />
          <AppButton label="Créer" className="flex-1" loading={saving} disabled={!name.trim()} onPress={handleCreate} />
        </div>
      </AppModal>
    );
  }

  const shown = categories.filter((c) => !search || String(c.name || '').toLowerCase().includes(search.toLowerCase()));
  return (
    <AppModal visible onClose={onClose} title="🏷️ Catégorie de dépense" scrollable>
      <input className={INPUT} placeholder="Rechercher…" value={search} onChange={(e) => setSearch(e.target.value)} />
      <button
        type="button"
        onClick={() => {
          setName('');
          setColor('#475569');
          setIcon('tag-outline');
          setStep('create');
        }}
        className="w-full mt-3 rounded-xl border border-dashed border-emerald text-emerald text-sm font-semibold py-2.5 cursor-pointer"
      >
        ⊕ Créer une nouvelle catégorie
      </button>
      {loading ? (
        <p className="text-sm text-muted text-center py-6">Chargement…</p>
      ) : shown.length === 0 ? (
        <p className="text-sm text-muted text-center py-6">Aucune catégorie. Créez-en une !</p>
      ) : (
        <ul className="mt-3 divide-y divide-border">
          {shown.map((cat) => (
            <li key={cat.id}>
              <button
                type="button"
                onClick={() => onSelect(cat)}
                className={`w-full flex items-center gap-3 py-2.5 px-1 text-left cursor-pointer ${selected?.id === cat.id ? 'bg-success-bg/50' : ''}`}
              >
                <CategoryIcon category={cat} size={36} />
                <span className="flex-1 text-sm font-medium text-navy">{cat.name}</span>
                <span className="text-xs text-muted">
                  {cat.expenses_count} dépense{cat.expenses_count !== 1 ? 's' : ''}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </AppModal>
  );
}
