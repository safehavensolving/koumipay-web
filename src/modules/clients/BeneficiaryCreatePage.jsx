/**
 * Nouveau bénéficiaire (KOUMI PAI `BeneficiaryCreateScreen`) — catégorie
 * obligatoire, choisie ou créée sur place.
 * `?nom=` pré-remplit le nom ; `?retour=/chemin` y revient après création
 * avec `state.createdBeneficiary` (équivalent du `returnTo` mobile, utile à
 * l'écran de dépense).
 */
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { AppButton, AppCard } from '../../components/ui';
import { ModulePage, PageHeader } from '../../components/layout/ModulePage';
import { createBeneficiary } from './api';
import { BeneficiaryCategoryPicker, CategorySelectButton, Field, INPUT_CLASS } from './components';
import { useAlert } from './useAlert';
import { unwrap } from './helpers';

function BeneficiaryCreate() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const dialog = useAlert();
  const [name, setName] = useState(params.get('nom') || '');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [selectedCat, setSelectedCat] = useState(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  async function handleSave() {
    if (!name.trim()) {
      dialog.show('Nom requis', 'Le nom du bénéficiaire est obligatoire.');
      return;
    }
    if (!selectedCat) {
      dialog.show('Catégorie requise', 'Choisissez ou créez une catégorie pour ce bénéficiaire.');
      return;
    }
    setSaving(true);
    try {
      const beneficiary = unwrap(
        await createBeneficiary({
          name: name.trim(),
          phone: phone.trim(),
          address: address.trim(),
          category_id: selectedCat.id,
        })
      );
      const returnTo = params.get('retour');
      if (returnTo && returnTo.startsWith('/') && !returnTo.startsWith('//')) {
        navigate(returnTo, { replace: true, state: { createdBeneficiary: beneficiary } });
      } else {
        navigate(`/beneficiaries/${beneficiary.id}`, { replace: true });
      }
    } catch (e) {
      dialog.show('Erreur', e instanceof ApiError ? e.message : 'Création impossible.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-xl mx-auto">
      <PageHeader
        title="Nouveau bénéficiaire"
        subtitle="Créer un fournisseur, salarié ou prestataire"
        backTo="/beneficiaries"
      />
      <div className="flex flex-col gap-4">
        <AppCard padding={20}>
          <p className="text-base font-bold text-navy mb-3">Informations</p>
          <div className="flex flex-col gap-4">
            <Field label="Nom du bénéficiaire" required>
              <input className={INPUT_CLASS} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex. Fanta Fourniture" autoFocus />
            </Field>
            <Field label="Téléphone">
              <input className={INPUT_CLASS} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+224..." inputMode="tel" />
            </Field>
            <Field label="Adresse">
              <textarea
                className={`${INPUT_CLASS} resize-y`}
                rows={2}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Quartier, commune, repère..."
              />
            </Field>
          </div>
        </AppCard>

        <AppCard padding={20}>
          <p className="text-base font-bold text-navy">Catégorie *</p>
          <p className="text-xs text-muted mt-1 mb-3">
            Associez ce bénéficiaire à une catégorie pour mieux organiser vos dépenses.
          </p>
          <CategorySelectButton selected={selectedCat} onOpen={() => setPickerOpen(true)} onClear={() => setSelectedCat(null)} />
        </AppCard>

        <AppButton
          label="Créer le bénéficiaire"
          size="lg"
          loading={saving}
          disabled={!name.trim() || !selectedCat}
          onPress={handleSave}
        />
      </div>

      <BeneficiaryCategoryPicker
        visible={pickerOpen}
        selected={selectedCat}
        onSelect={setSelectedCat}
        onClose={() => setPickerOpen(false)}
        createOnServer
      />
      {dialog.node}
    </div>
  );
}

export function BeneficiaryCreatePage() {
  return <ModulePage>{() => <BeneficiaryCreate />}</ModulePage>;
}
