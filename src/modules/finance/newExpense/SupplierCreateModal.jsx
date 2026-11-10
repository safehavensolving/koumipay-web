/**
 * « Nouveau fournisseur » sans quitter la dépense — un seul modal, trois étapes
 * comme sur le mobile : formulaire → choix de catégorie → création de catégorie.
 */
import { useEffect, useState } from 'react';
import { AppButton, AppModal } from '../../../components/ui';
import { asList, createBeneficiary, createBeneficiaryCategory, listBeneficiaryCategories } from '../api';
import { CategoryFormFields, CategoryIcon, INPUT } from '../components';
import { NEW_EXPENSE_CATEGORY_ICONS, iconEmoji } from '../expenseUtils';

export function SupplierCreateModal({ initialName, onClose, onCreated, showToast }) {
  const [step, setStep] = useState('form'); // form | cats | newcat
  const [name, setName] = useState(initialName || '');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [saving, setSaving] = useState(false);
  const [categories, setCategories] = useState([]);
  const [loadingCats, setLoadingCats] = useState(true);
  const [selectedCat, setSelectedCat] = useState(null);
  const [catSearch, setCatSearch] = useState('');
  const [newCatName, setNewCatName] = useState('');
  const [newCatColor, setNewCatColor] = useState('#475569');
  const [newCatIcon, setNewCatIcon] = useState('tag-outline');
  const [savingCat, setSavingCat] = useState(false);

  useEffect(() => {
    let cancelled = false;
    listBeneficiaryCategories()
      .then((json) => !cancelled && setCategories(asList(json)))
      .catch(() => !cancelled && setCategories([]))
      .finally(() => !cancelled && setLoadingCats(false));
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSave() {
    if (!name.trim()) {
      showToast({ message: 'Le nom du fournisseur est obligatoire.', type: 'error' });
      return;
    }
    if (!selectedCat) {
      showToast({ message: 'Choisissez ou créez une catégorie pour ce fournisseur.', type: 'error' });
      return;
    }
    setSaving(true);
    try {
      const json = await createBeneficiary({
        name: name.trim(),
        phone: phone.trim(),
        address: address.trim(),
        category_id: selectedCat.id,
      });
      onCreated(json?.data ?? json);
    } catch (e) {
      showToast({ message: e?.message || 'Création impossible.', type: 'error' });
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateCat() {
    if (!newCatName.trim()) {
      showToast({ message: 'Donnez un nom à la catégorie.', type: 'error' });
      return;
    }
    setSavingCat(true);
    try {
      const json = await createBeneficiaryCategory({ name: newCatName.trim(), color: newCatColor, icon: newCatIcon });
      const cat = json?.data ?? json;
      setSelectedCat(cat);
      setCategories((prev) => [...prev, cat]);
      setStep('form');
    } catch (e) {
      showToast({ message: e?.message || 'Création impossible.', type: 'error' });
    } finally {
      setSavingCat(false);
    }
  }

  if (step === 'cats') {
    const shown = categories.filter((c) => String(c.name || '').toLowerCase().includes(catSearch.toLowerCase()));
    return (
      <AppModal visible onClose={onClose} title="Catégorie du fournisseur" scrollable>
        <button type="button" onClick={() => setStep('form')} className="text-sm text-muted mb-3 cursor-pointer">
          ← Retour
        </button>
        <input className={INPUT} value={catSearch} onChange={(e) => setCatSearch(e.target.value)} placeholder="Rechercher..." />
        <button
          type="button"
          onClick={() => {
            setNewCatName('');
            setNewCatColor('#475569');
            setNewCatIcon('tag-outline');
            setStep('newcat');
          }}
          className="w-full mt-3 rounded-xl border border-dashed border-emerald text-emerald text-sm font-semibold py-2.5 cursor-pointer"
        >
          ＋ Créer une nouvelle catégorie
        </button>
        {loadingCats ? (
          <p className="text-sm text-muted text-center py-6">Chargement…</p>
        ) : shown.length === 0 ? (
          <p className="text-sm text-muted text-center py-6">Aucune catégorie. Créez-en une !</p>
        ) : (
          <ul className="mt-3 divide-y divide-border">
            {shown.map((cat) => (
              <li key={cat.id}>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCat(cat);
                    setStep('form');
                  }}
                  className={`w-full flex items-center gap-3 py-2.5 px-1 text-left cursor-pointer ${selectedCat?.id === cat.id ? 'bg-success-bg/50' : ''}`}
                >
                  <CategoryIcon category={cat} size={36} />
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-medium text-navy">{cat.name}</span>
                    {cat.beneficiaries_count != null ? (
                      <span className="block text-xs text-muted">
                        {cat.beneficiaries_count} bénéficiaire{cat.beneficiaries_count !== 1 ? 's' : ''}
                      </span>
                    ) : null}
                  </span>
                  {selectedCat?.id === cat.id ? <span className="text-emerald">✓</span> : null}
                </button>
              </li>
            ))}
          </ul>
        )}
      </AppModal>
    );
  }

  if (step === 'newcat') {
    return (
      <AppModal visible onClose={onClose} title="Nouvelle catégorie" scrollable>
        <button type="button" onClick={() => setStep('cats')} className="text-sm text-muted mb-3 cursor-pointer">
          ← Retour
        </button>
        <CategoryFormFields
          name={newCatName}
          onName={setNewCatName}
          color={newCatColor}
          onColor={setNewCatColor}
          icon={newCatIcon}
          onIcon={setNewCatIcon}
          icons={NEW_EXPENSE_CATEGORY_ICONS}
          namePlaceholder="Ex. Fournisseur, Salarié..."
        />
        <div className="flex gap-2 mt-5">
          <AppButton label="Annuler" variant="ghost" className="flex-1" onPress={() => setStep('cats')} />
          <AppButton label="Créer" className="flex-1" loading={savingCat} onPress={handleCreateCat} />
        </div>
      </AppModal>
    );
  }

  return (
    <AppModal visible onClose={onClose} title="Nouveau fournisseur" scrollable>
      <p className="text-xs text-muted -mt-1 mb-4">Sans quitter la création de dépense</p>
      <div className="flex flex-col gap-4">
        <label className="block">
          <span className="block text-xs font-semibold text-navy mb-1.5">Nom du fournisseur *</span>
          <input className={INPUT} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex: Fanta Fourniture" />
        </label>
        <label className="block">
          <span className="block text-xs font-semibold text-navy mb-1.5">Téléphone</span>
          <input className={INPUT} type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+224..." />
        </label>
        <label className="block">
          <span className="block text-xs font-semibold text-navy mb-1.5">Adresse</span>
          <textarea
            className={`${INPUT} min-h-16`}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Quartier, commune, repère..."
          />
        </label>
        <div>
          <span className="block text-xs font-semibold text-navy mb-1.5">Catégorie *</span>
          <button
            type="button"
            onClick={() => setStep('cats')}
            className="w-full flex items-center gap-2 rounded-xl border border-border px-3 py-2.5 text-sm text-left cursor-pointer hover:bg-neutral-bg-soft"
          >
            {selectedCat ? (
              <span className="flex-1 font-medium" style={{ color: selectedCat.color || '#475569' }}>
                {iconEmoji(selectedCat.icon)} {selectedCat.name}
              </span>
            ) : (
              <span className="flex-1 text-muted">🏷️ Choisir ou créer une catégorie</span>
            )}
            <span className="text-muted">›</span>
          </button>
        </div>
        <AppButton
          label="✓ Créer le fournisseur"
          className="w-full"
          loading={saving}
          disabled={!name.trim() || !selectedCat}
          onPress={handleSave}
        />
      </div>
    </AppModal>
  );
}
