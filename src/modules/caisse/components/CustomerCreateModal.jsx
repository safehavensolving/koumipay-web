/** « Nouveau client » — components/customers/CustomerCreateModal.js (mobile). */
import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../../../api/client';
import { AppModal } from '../../../components/ui';
import { formatGuineaPhoneInput, normalizeGuineaPhone } from '../../../utils/phone';
import { createCustomer, createCustomerCategory, listCustomerCategories } from '../api';
import { FieldLabel, INPUT_CLASS } from './fields';

export function CustomerCreateModal({ visible, initialName = '', onClose, onCreated }) {
  const [name, setName] = useState(initialName);
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [category, setCategory] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [categories, setCategories] = useState([]);
  const [loadingCats, setLoadingCats] = useState(false);
  const [showCreateCat, setShowCreateCat] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [savingCat, setSavingCat] = useState(false);
  const [catError, setCatError] = useState('');

  useEffect(() => {
    if (visible) {
      setName(initialName);
      setPhone('');
      setEmail('');
      setAddress('');
      setCategory('');
      setError('');
      setDropdownOpen(false);
      setShowCreateCat(false);
      setNewCatName('');
    }
  }, [visible, initialName]);

  const loadCategories = useCallback(async () => {
    setLoadingCats(true);
    try {
      const res = await listCustomerCategories();
      const data = res?.data ?? res ?? [];
      setCategories(Array.isArray(data) ? data : []);
    } catch {
      setCategories([]);
    } finally {
      setLoadingCats(false);
    }
  }, []);

  function toggleDropdown() {
    if (!dropdownOpen) loadCategories();
    setDropdownOpen((v) => !v);
    setShowCreateCat(false);
    setNewCatName('');
    setCatError('');
  }

  function selectCategory(catName) {
    setCategory(catName);
    setDropdownOpen(false);
    setShowCreateCat(false);
  }

  async function handleCreateCategory() {
    const trimmed = newCatName.trim();
    if (!trimmed) return;
    setSavingCat(true);
    setCatError('');
    try {
      await createCustomerCategory(trimmed);
      setCategory(trimmed);
      setDropdownOpen(false);
      setShowCreateCat(false);
      setNewCatName('');
    } catch {
      setCatError('Impossible de créer cette catégorie. Réessayez.');
    } finally {
      setSavingCat(false);
    }
  }

  async function handleSave() {
    if (!name.trim()) {
      setError('Le nom du client est obligatoire.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const rawPhone = phone.trim();
      const normalizedPhone = rawPhone ? normalizeGuineaPhone(rawPhone) : '';
      const json = await createCustomer({
        name: name.trim(),
        phone: normalizedPhone,
        email: email.trim(),
        address: address.trim(),
        category: category.trim(),
      });
      onCreated?.(json?.data ?? json);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Création impossible.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppModal visible={visible} onClose={onClose} title="Nouveau client" scrollable>
      <div className="space-y-3">
        <div>
          <FieldLabel>
            Nom du client <span className="text-danger">*</span>
          </FieldLabel>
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
            autoCapitalize="none"
          />
        </div>
        <div>
          <FieldLabel>Adresse</FieldLabel>
          <textarea
            className={`${INPUT_CLASS} min-h-[70px]`}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Quartier, commune, repère..."
          />
        </div>
        <div>
          <FieldLabel>
            Catégorie <span className="font-normal">(optionnel)</span>
          </FieldLabel>
          <button
            type="button"
            onClick={toggleDropdown}
            className={`${INPUT_CLASS} flex items-center justify-between text-left cursor-pointer ${dropdownOpen ? 'border-emerald' : ''}`}
          >
            <span className={category ? 'text-navy' : 'text-muted'}>{category || 'Choisir une catégorie…'}</span>
            <span className="text-muted">{dropdownOpen ? '▴' : '▾'}</span>
          </button>
          {dropdownOpen ? (
            <div className="mt-2 rounded-xl border border-border bg-white overflow-hidden">
              <button
                type="button"
                onClick={() => selectCategory('')}
                className={`w-full flex justify-between px-3 py-2.5 text-sm text-left cursor-pointer hover:bg-light-gray ${!category ? 'text-emerald font-semibold' : 'text-navy'}`}
              >
                Aucune catégorie {!category ? '✓' : ''}
              </button>
              {loadingCats ? (
                <p className="px-3 py-2 text-sm text-muted">Chargement…</p>
              ) : (
                categories.map((cat) => {
                  const catName = typeof cat === 'string' ? cat : cat.name;
                  const active = category === catName;
                  return (
                    <button
                      key={catName}
                      type="button"
                      onClick={() => selectCategory(catName)}
                      className={`w-full flex justify-between px-3 py-2.5 text-sm text-left cursor-pointer hover:bg-light-gray ${active ? 'text-emerald font-semibold' : 'text-navy'}`}
                    >
                      {catName} {active ? '✓' : ''}
                    </button>
                  );
                })
              )}
              <div className="border-t border-border p-2">
                {showCreateCat ? (
                  <>
                    <div className="flex gap-2">
                      <input
                        className={INPUT_CLASS}
                        value={newCatName}
                        onChange={(e) => {
                          setNewCatName(e.target.value);
                          setCatError('');
                        }}
                        onKeyDown={(e) => e.key === 'Enter' && handleCreateCategory()}
                        placeholder="Nom de la catégorie…"
                      />
                      <button
                        type="button"
                        onClick={handleCreateCategory}
                        disabled={!newCatName.trim() || savingCat}
                        className="px-4 rounded-xl bg-emerald text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
                      >
                        {savingCat ? '…' : 'Créer'}
                      </button>
                    </div>
                    {catError ? <p className="text-xs text-danger mt-1">{catError}</p> : null}
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setShowCreateCat(true);
                      setCatError('');
                    }}
                    className="text-sm font-semibold cursor-pointer"
                    style={{ color: '#7C3AED' }}
                  >
                    ＋ Créer une catégorie
                  </button>
                )}
              </div>
            </div>
          ) : null}
        </div>
        {error ? <p className="text-sm text-danger">{error}</p> : null}
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="w-full py-3 rounded-xl bg-emerald text-white font-semibold disabled:opacity-50 cursor-pointer"
        >
          {saving ? 'Enregistrement…' : 'Créer le client'}
        </button>
      </div>
    </AppModal>
  );
}
