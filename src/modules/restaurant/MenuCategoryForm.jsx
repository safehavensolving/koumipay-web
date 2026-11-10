/**
 * Créer ou renommer une catégorie de menu — portage de
 * MenuCategoryCreateScreen (Master 3 §2.3) : un nom obligatoire et un emoji
 * facultatif. Utilisé par la page « Nouvelle catégorie », le renommage
 * depuis la fiche de la catégorie et la création depuis le formulaire de plat.
 */
import { useState } from 'react';
import { AppButton } from '../../components/ui';
import { INPUT } from '../../components/boutique/productForm/FormParts';
import { createMenuCategory, updateMenuCategory } from './api';
import { errorMessage } from './utils';

const EMOJI_SUGGESTIONS = ['🍕', '🍽️', '🍔', '🥤', '🍰', '🥗', '🍗', '🍜', '🌯', '🍟', '🍹', '☕'];

/**
 * @param {{ shopId: string, existing?: object|null, onSaved: (category:object) => void, onCancel?: () => void }} props
 */
export function MenuCategoryForm({ shopId, existing = null, onSaved, onCancel }) {
  const [name, setName] = useState(existing?.name || '');
  const [emoji, setEmoji] = useState(existing?.emoji || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const trimmed = name.trim();
  // Nom vide = bouton inactif plutôt qu'une requête vouée à échouer.
  const canSave = trimmed.length > 0 && !saving;

  async function handleSave(e) {
    e?.preventDefault();
    if (!canSave) return;
    setSaving(true);
    setError('');
    try {
      const saved = existing
        ? await updateMenuCategory(existing.id, { name: trimmed, emoji })
        : await createMenuCategory({ shopId, name: trimmed, emoji });
      onSaved(saved);
    } catch (err) {
      setError(errorMessage(err, 'Une erreur est survenue.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSave} className="flex flex-col gap-4">
      <div>
        <label htmlFor="menu-category-name" className="block text-xs font-semibold text-navy mb-1.5">
          Nom de la catégorie <span className="text-danger">*</span>
        </label>
        <input
          id="menu-category-name"
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Ex : Pizzas, Assiettes, Burgers, Boissons, Desserts…"
          className={INPUT}
        />
      </div>
      <div>
        <p className="text-xs font-semibold text-navy">Emoji (optionnel)</p>
        <p className="text-xs text-muted mb-2">Affiché devant le nom sur KOUMI — rend le menu plus attractif.</p>
        <div className="flex flex-wrap gap-2 mb-2">
          {EMOJI_SUGGESTIONS.map((item) => {
            const active = emoji === item;
            return (
              <button
                key={item}
                type="button"
                aria-pressed={active}
                onClick={() => setEmoji(active ? '' : item)}
                className={`size-10 rounded-xl border text-xl cursor-pointer ${
                  active ? 'border-emerald bg-success-bg' : 'border-border bg-white hover:bg-light-gray'
                }`}
              >
                {item}
              </button>
            );
          })}
        </div>
        <input
          value={emoji}
          onChange={(e) => setEmoji(e.target.value.trim().slice(0, 8))}
          placeholder="Ou saisissez un emoji"
          className={INPUT}
        />
      </div>
      {error ? (
        <p className="text-sm text-danger bg-danger-bg-soft border border-danger-border rounded-xl px-3 py-2">{error}</p>
      ) : null}
      <div className="flex gap-2">
        {onCancel ? <AppButton label="Annuler" variant="ghost" className="flex-1" onPress={onCancel} disabled={saving} /> : null}
        <button
          type="submit"
          disabled={!canSave}
          className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-emerald text-white text-sm font-semibold px-4 py-3 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {saving ? <span className="size-4 rounded-full border-2 border-white border-t-transparent animate-spin" /> : null}
          Enregistrer
        </button>
      </div>
    </form>
  );
}
