/** Création rapide d'un client depuis la facture — portage de components/customers/CustomerCreateModal.js. */
import { useEffect, useState } from 'react';
import { AppButton, AppModal } from '../../../components/ui';
import { createCustomer, createCustomerCategory, listCustomerCategories } from '../api';
import { formatGuineaPhoneInput, normalizeGuineaPhone } from '../../../utils/phone';
import { FieldLabel, INPUT_CLASS } from './common';

function categoryName(c) {
  return typeof c === 'string' ? c : c?.name || '';
}

export function CustomerCreateModal({ visible, initialName = '', onClose, onCreated }) {
  const [name, setName] = useState(initialName);
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [category, setCategory] = useState('');
  const [categories, setCategories] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!visible) return;
    setName(initialName);
    setPhone('');
    setEmail('');
    setAddress('');
    setCategory('');
    setError('');
    listCustomerCategories()
      .then((res) => {
        const data = res?.data ?? res ?? [];
        setCategories(Array.isArray(data) ? data.map(categoryName).filter(Boolean) : []);
      })
      .catch(() => setCategories([]));
  }, [visible, initialName]);

  async function handleSave() {
    if (!name.trim()) {
      setError('Le nom du client est obligatoire.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const cat = category.trim();
      if (cat && !categories.some((c) => c.toLowerCase() === cat.toLowerCase())) {
        // Nouvelle catégorie saisie : on la crée d'abord, comme le bouton « + » du mobile.
        await createCustomerCategory(cat).catch(() => {});
      }
      const rawPhone = phone.trim();
      const json = await createCustomer({
        name: name.trim(),
        phone: rawPhone ? normalizeGuineaPhone(rawPhone) : '',
        email: email.trim(),
        address: address.trim(),
        category: cat,
      });
      onCreated?.(json?.data ?? json);
    } catch (e) {
      setError(e?.message || 'Création impossible.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppModal visible={visible} onClose={onClose} title="Nouveau client" scrollable>
      <div className="flex flex-col gap-3">
        <div>
          <FieldLabel>Nom *</FieldLabel>
          <input className={INPUT_CLASS} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex. Sylla" />
        </div>
        <div>
          <FieldLabel>Téléphone</FieldLabel>
          <input
            className={INPUT_CLASS}
            type="tel"
            value={phone}
            onChange={(e) => setPhone(formatGuineaPhoneInput(e.target.value))}
            placeholder="620 00 00 00"
          />
        </div>
        <div>
          <FieldLabel>Email</FieldLabel>
          <input
            className={INPUT_CLASS}
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="client@email.com"
          />
        </div>
        <div>
          <FieldLabel>Adresse</FieldLabel>
          <input
            className={INPUT_CLASS}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Quartier, commune, repère..."
          />
        </div>
        <div>
          <FieldLabel>Catégorie</FieldLabel>
          <input
            className={INPUT_CLASS}
            list="facturation-customer-categories"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            placeholder="Choisir une catégorie…"
          />
          <datalist id="facturation-customer-categories">
            {categories.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </div>
        {error ? <p className="text-sm text-danger">{error}</p> : null}
        <AppButton label="Créer le client" onPress={handleSave} loading={saving} className="w-full" />
      </div>
    </AppModal>
  );
}
