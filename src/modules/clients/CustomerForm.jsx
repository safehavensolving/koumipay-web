/**
 * Création d'un client : formulaire commun à la page `/customers/nouveau`
 * (`CustomerCreateScreen`) et à la modale réutilisable par la vente rapide
 * ou la facturation (`components/customers/CustomerCreateModal`).
 */
import { useState } from 'react';
import { ApiError } from '../../api/client';
import { AppButton, AppModal } from '../../components/ui';
import { formatGuineaPhoneInput, normalizeGuineaPhone } from '../../utils/phone';
import { createCustomer } from './api';
import { CustomerCategoryPicker, Field, INPUT_CLASS } from './components';
import { unwrap } from './helpers';

export function CustomerForm({ initialName = '', submitLabel = 'Créer le client', onCreated, onCancel }) {
  const [name, setName] = useState(initialName);
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [category, setCategory] = useState('');
  const [showPicker, setShowPicker] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleSave() {
    if (!name.trim()) {
      setError('Le nom du client est obligatoire.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const rawPhone = phone.trim();
      const customer = unwrap(
        await createCustomer({
          name: name.trim(),
          phone: rawPhone ? normalizeGuineaPhone(rawPhone) : '',
          email: email.trim(),
          address: address.trim(),
          category: category.trim(),
        })
      );
      onCreated?.(customer);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Création impossible.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Field label="Nom du client" required>
        <input className={INPUT_CLASS} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex. Sylla" autoFocus />
      </Field>
      <Field label="Téléphone">
        <input
          className={INPUT_CLASS}
          value={phone}
          onChange={(e) => setPhone(formatGuineaPhoneInput(e.target.value))}
          placeholder="620 00 00 00"
          inputMode="tel"
        />
      </Field>
      <Field label="Email">
        <input
          className={INPUT_CLASS}
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="client@email.com"
          autoCapitalize="none"
        />
      </Field>
      <Field label="Adresse">
        <textarea
          className={`${INPUT_CLASS} resize-y`}
          rows={2}
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          placeholder="Quartier, commune, repère…"
        />
      </Field>
      <Field label="Catégorie" optional>
        <button
          type="button"
          onClick={() => setShowPicker(true)}
          className={`${INPUT_CLASS} flex items-center justify-between text-left cursor-pointer ${category ? '' : 'text-muted'}`}
        >
          {category || 'Choisir une catégorie…'}
          <span className="text-muted">▾</span>
        </button>
        {category ? (
          <span className="inline-flex items-center gap-1.5 mt-2 rounded-full bg-purple-bg text-purple-text text-xs font-semibold px-2.5 py-1">
            🏷️ {category}
            <button type="button" onClick={() => setCategory('')} className="cursor-pointer" aria-label="Retirer la catégorie">
              ✕
            </button>
          </span>
        ) : null}
      </Field>

      {error ? <p className="text-sm text-danger">{error}</p> : null}

      <div className="flex gap-2">
        {onCancel ? <AppButton label="Annuler" variant="ghost" className="flex-1" onPress={onCancel} disabled={saving} /> : null}
        <AppButton
          label={saving ? 'Enregistrement…' : submitLabel}
          className="flex-1"
          loading={saving}
          onPress={handleSave}
        />
      </div>

      <CustomerCategoryPicker
        visible={showPicker}
        selected={category}
        onSelect={setCategory}
        onClose={() => setShowPicker(false)}
      />
    </div>
  );
}

/**
 * Modale « Nouveau client » — à importer depuis d'autres modules (vente
 * rapide, facture) : `onCreated(customer)` reçoit le client créé.
 */
export function CustomerCreateModal({ visible, initialName = '', onClose, onCreated }) {
  // AppModal ne rend rien fermée : le formulaire repart vierge à chaque ouverture.
  return (
    <AppModal visible={visible} onClose={onClose} title="Nouveau client" scrollable>
      <CustomerForm initialName={initialName} onCreated={onCreated} onCancel={onClose} />
    </AppModal>
  );
}
