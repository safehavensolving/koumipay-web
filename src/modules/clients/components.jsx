/** Briques d'interface du module Clients (clients, bénéficiaires, SMS). */
import { useEffect, useState } from 'react';
import { AppButton, AppModal } from '../../components/ui';
import { Spinner } from '../../components/layout/ModulePage';
import { formatGnf } from '../../utils/money';
import {
  createBeneficiaryCategory,
  createCustomerCategory,
  listBeneficiaryCategories,
  listCustomerCategories,
} from './api';
import {
  DEFAULT_CAT_COLOR,
  PRESET_COLORS,
  PRESET_ICONS,
  categoryName,
  formatDay,
  iconEmoji,
  tint,
  unwrapList,
} from './helpers';

export const INPUT_CLASS =
  'w-full rounded-xl border border-border bg-white px-3.5 py-3 text-[15px] text-navy placeholder:text-muted outline-none focus:border-emerald';

export function Field({ label, required, optional, children, className = '' }) {
  return (
    <div className={className}>
      <label className="block text-sm font-medium text-navy mb-1.5">
        {label}
        {required ? <span className="text-danger"> *</span> : null}
        {optional ? <span className="text-muted font-normal"> (optionnel)</span> : null}
      </label>
      {children}
    </div>
  );
}

export function SearchBar({ value, onChange, placeholder, onEnter, className = '' }) {
  return (
    <div
      className={`flex items-center gap-2 bg-white border border-border rounded-xl px-3 py-2.5 focus-within:border-emerald ${className}`}
    >
      <span className="text-muted">🔍</span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') onEnter?.();
        }}
        placeholder={placeholder}
        className="flex-1 min-w-0 outline-none text-sm bg-transparent"
      />
      {value ? (
        <button type="button" onClick={() => onChange('')} className="text-muted cursor-pointer" aria-label="Effacer">
          ✕
        </button>
      ) : null}
    </div>
  );
}

export function StatCard({ icon, label, value, tone = 'default' }) {
  return (
    <div className="bg-white border border-border rounded-2xl p-3 sm:p-4 flex flex-col gap-1 min-w-0">
      {icon ? (
        <span
          className={`size-8 rounded-full flex items-center justify-center text-base ${
            tone === 'danger' ? 'bg-danger-bg-soft' : 'bg-success-bg'
          }`}
        >
          {icon}
        </span>
      ) : null}
      <span className="text-lg sm:text-xl font-bold text-navy truncate">{value}</span>
      <span className="text-xs text-muted truncate">{label}</span>
    </div>
  );
}

export function ChipButton({ active, onClick, children, style, activeTone = 'emerald' }) {
  const on =
    activeTone === 'purple'
      ? 'bg-purple-bg border-purple-text text-purple-text'
      : 'bg-success-bg border-emerald text-emerald';
  return (
    <button
      type="button"
      onClick={onClick}
      style={style}
      className={`inline-flex items-center gap-1.5 whitespace-nowrap flex-shrink-0 px-3.5 py-2 rounded-full text-[13px] font-medium border transition cursor-pointer ${
        active ? on : 'bg-white border-border text-navy hover:bg-light-gray'
      }`}
    >
      {children}
    </button>
  );
}

/** Pied de liste commun : progression, « Voir plus (n restants) », total. */
export function ListFooter({ loading, progress, hasMore, remaining, total, onShowMore, noun, loadingMore }) {
  if (loading) return null;
  return (
    <div className="flex flex-col items-center gap-2 py-4">
      {progress ? (
        <p className="text-xs text-muted">
          Chargement… {progress.loaded} / {progress.total}
        </p>
      ) : null}
      {hasMore ? (
        <AppButton
          label={remaining > 0 ? `Voir plus (${remaining} restant${remaining > 1 ? 's' : ''})` : 'Voir plus'}
          variant="ghost"
          size="sm"
          loading={loadingMore}
          onPress={onShowMore}
        />
      ) : total > 0 ? (
        <p className="text-xs text-muted">
          {total} {noun} affiché{total > 1 ? 's' : ''}
        </p>
      ) : null}
    </div>
  );
}

/** Alerte à boutons (équivalent web de `showAlert`). */
export function AlertModal({ visible, title, message, actions, onClose }) {
  const buttons = actions?.length ? actions : [{ label: 'OK', onPress: onClose }];
  return (
    <AppModal visible={visible} onClose={onClose} title={title}>
      <p className="text-sm text-muted whitespace-pre-line">{message}</p>
      <div className="flex flex-wrap gap-2 mt-5">
        {buttons.map((b, i) => (
          <AppButton
            key={b.label}
            label={b.label}
            variant={b.variant || (i === 0 ? 'primary' : 'ghost')}
            className="flex-1"
            onPress={() => {
              onClose?.();
              b.onPress?.();
            }}
          />
        ))}
      </div>
    </AppModal>
  );
}

export function SmsComposer({ shopName, value, onChange, placeholder, autoFocus }) {
  return (
    <div>
      <p className="text-xs font-semibold text-muted mb-1">{shopName} : </p>
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value.slice(0, 320))}
        placeholder={placeholder}
        maxLength={320}
        rows={4}
        autoFocus={autoFocus}
        className={`${INPUT_CLASS} resize-y min-h-24`}
      />
      <p className="text-right text-xs text-muted mt-1">{value.length}/320</p>
    </div>
  );
}

/** Ligne d'historique (ventes / dépenses / paiements). */
export function TxnRow({ item, kind = 'customer' }) {
  const isPayment = item.transaction_type === 'payment';
  const icon = isPayment ? '💵' : kind === 'customer' ? '🛒' : '📄';
  const iconBg = isPayment ? 'bg-success-bg' : kind === 'customer' ? 'bg-info-bg' : 'bg-warning-bg';
  return (
    <div className="flex items-center gap-3 bg-white border border-border rounded-2xl p-3.5">
      <span className={`size-10 rounded-full flex items-center justify-center flex-shrink-0 ${iconBg}`}>{icon}</span>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-navy">{item.transaction_type_label || item.transaction_type}</p>
        {item.note ? <p className="text-xs text-muted break-words">{item.note}</p> : null}
        <p className="text-xs text-muted">{formatDay(item.created_at)}</p>
      </div>
      <div className="text-right flex-shrink-0">
        <p className={`text-sm font-bold ${isPayment && kind === 'customer' ? 'text-emerald' : 'text-navy'}`}>
          {formatGnf(item.amount)}
        </p>
        <p className="text-[11px] text-muted">Reste: {formatGnf(item.balance_after)}</p>
      </div>
    </div>
  );
}

// ── Catégories de bénéficiaires : couleur + icône ──────────────────────────
export function ColorPicker({ value, onChange }) {
  return (
    <div className="flex flex-wrap gap-2.5">
      {PRESET_COLORS.map((c) => (
        <button
          key={c}
          type="button"
          onClick={() => onChange(c)}
          aria-label={`Couleur ${c}`}
          style={{ backgroundColor: c }}
          className={`size-8 rounded-full cursor-pointer ${value === c ? 'ring-2 ring-offset-2 ring-navy' : ''}`}
        />
      ))}
    </div>
  );
}

export function IconPicker({ value, onChange, color }) {
  return (
    <div className="flex flex-wrap gap-2">
      {PRESET_ICONS.map((ic) => {
        const active = value === ic;
        return (
          <button
            key={ic}
            type="button"
            onClick={() => onChange(ic)}
            aria-label={ic}
            style={active ? { backgroundColor: tint(color), borderColor: color } : undefined}
            className={`size-11 rounded-xl border text-xl flex items-center justify-center cursor-pointer ${
              active ? '' : 'border-border bg-white hover:bg-light-gray'
            }`}
          >
            {iconEmoji(ic)}
          </button>
        );
      })}
    </div>
  );
}

export function CatBadge({ cat, size = 'sm' }) {
  if (!cat) return null;
  const color = cat.color || DEFAULT_CAT_COLOR;
  return (
    <span
      style={{ borderColor: color, backgroundColor: tint(color, '15'), color }}
      className={`inline-flex items-center gap-1 rounded-full border font-semibold ${
        size === 'sm' ? 'text-[11px] px-2 py-0.5' : 'text-xs px-2.5 py-1'
      }`}
    >
      <span>{iconEmoji(cat.icon)}</span>
      {cat.name}
    </span>
  );
}

/** Formulaire nom / couleur / icône (+ description) avec aperçu. */
export function BeneficiaryCategoryFields({ name, setName, color, setColor, icon, setIcon, desc, setDesc }) {
  return (
    <div className="flex flex-col gap-4">
      <Field label="Nom de la catégorie" required>
        <input
          className={INPUT_CLASS}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Ex. Fournisseur, Salarié..."
          autoFocus
        />
      </Field>
      {setDesc ? (
        <Field label="Description">
          <textarea
            className={`${INPUT_CLASS} resize-y`}
            rows={2}
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
            placeholder="Description optionnelle..."
          />
        </Field>
      ) : null}
      <Field label="Couleur">
        <ColorPicker value={color} onChange={setColor} />
      </Field>
      <Field label="Icône">
        <IconPicker value={icon} onChange={setIcon} color={color} />
      </Field>
      <div className="flex items-center gap-2">
        <span className="text-xs text-muted">Aperçu :</span>
        <CatBadge cat={{ name: name || 'Nom catégorie', color, icon }} size="md" />
      </div>
    </div>
  );
}

/**
 * Sélecteur de catégorie de bénéficiaire (recherche + création).
 * `createOnServer` : la catégorie est créée tout de suite (écran de création) ;
 * sinon elle est seulement proposée (`id: null`) et le PATCH du bénéficiaire
 * la crée (écran de détail, comme sur le mobile).
 */
export function BeneficiaryCategoryPicker({ visible, selected, onSelect, onClose, createOnServer }) {
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [createMode, setCreateMode] = useState(false);
  const [name, setName] = useState('');
  const [color, setColor] = useState(DEFAULT_CAT_COLOR);
  const [icon, setIcon] = useState('tag-outline');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!visible) return;
    setSearch('');
    setCreateMode(false);
    setName('');
    setColor(DEFAULT_CAT_COLOR);
    setIcon('tag-outline');
    setError('');
    setLoading(true);
    listBeneficiaryCategories()
      .then((json) => setCategories(unwrapList(json)))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [visible]);

  const filtered = categories.filter((c) => (c.name || '').toLowerCase().includes(search.toLowerCase()));

  async function confirmCreate() {
    if (!name.trim()) {
      setError('Donnez un nom à la catégorie.');
      return;
    }
    if (!createOnServer) {
      onSelect({ id: null, name: name.trim(), color, icon });
      onClose();
      return;
    }
    setSaving(true);
    setError('');
    try {
      const json = await createBeneficiaryCategory({ name: name.trim(), color, icon });
      onSelect(json?.data ?? json);
      onClose();
    } catch (e) {
      setError(e?.message || 'Création impossible.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppModal visible={visible} onClose={onClose} title={createMode ? 'Nouvelle catégorie' : 'Catégorie du bénéficiaire'} scrollable>
      {createMode ? (
        <div className="flex flex-col gap-4">
          <button
            type="button"
            onClick={() => setCreateMode(false)}
            className="self-start text-sm font-medium text-navy cursor-pointer"
          >
            ← Retour à la liste
          </button>
          <BeneficiaryCategoryFields
            name={name}
            setName={setName}
            color={color}
            setColor={setColor}
            icon={icon}
            setIcon={setIcon}
          />
          {error ? <p className="text-xs text-danger">{error}</p> : null}
          <AppButton
            label={createOnServer ? 'Créer' : 'Utiliser cette catégorie'}
            loading={saving}
            onPress={confirmCreate}
          />
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <SearchBar value={search} onChange={setSearch} placeholder="Rechercher une catégorie..." />
          <button
            type="button"
            onClick={() => setCreateMode(true)}
            className="flex items-center gap-2 rounded-xl border border-dashed border-emerald px-3.5 py-3 text-sm font-semibold text-emerald cursor-pointer hover:bg-success-bg"
          >
            + Créer une nouvelle catégorie
          </button>
          {loading ? (
            <Spinner />
          ) : !filtered.length ? (
            <p className="text-sm text-muted text-center py-4">
              {categories.length === 0 ? 'Aucune catégorie. Créez-en une !' : 'Aucun résultat.'}
            </p>
          ) : (
            <div className="flex flex-col gap-1.5">
              {filtered.map((cat) => {
                const active = selected?.id && selected.id === cat.id;
                const c = cat.color || DEFAULT_CAT_COLOR;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      onSelect(cat);
                      onClose();
                    }}
                    className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-left cursor-pointer ${
                      active ? 'bg-success-bg' : 'hover:bg-light-gray'
                    }`}
                  >
                    <span
                      className="size-9 rounded-full flex items-center justify-center text-lg"
                      style={{ backgroundColor: tint(c) }}
                    >
                      {iconEmoji(cat.icon)}
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-semibold text-navy truncate">{cat.name}</span>
                      {cat.beneficiaries_count != null ? (
                        <span className="block text-xs text-muted">
                          {cat.beneficiaries_count} bénéficiaire{cat.beneficiaries_count !== 1 ? 's' : ''}
                        </span>
                      ) : null}
                    </span>
                    {active ? <span className="text-emerald">✓</span> : null}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </AppModal>
  );
}

/** Sélection / création d'une catégorie client (`CategoryPickerModal` mobile). */
export function CustomerCategoryPicker({ visible, selected, onSelect, onClose }) {
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [saving, setSaving] = useState(false);
  const [createError, setCreateError] = useState('');

  useEffect(() => {
    if (!visible) return;
    setShowCreate(false);
    setNewName('');
    setCreateError('');
    setLoading(true);
    listCustomerCategories()
      .then((res) => setCategories(unwrapList(res)))
      .catch(() => setCategories([]))
      .finally(() => setLoading(false));
  }, [visible]);

  async function handleCreate() {
    const name = newName.trim();
    if (!name) return;
    setSaving(true);
    setCreateError('');
    try {
      await createCustomerCategory(name);
      onSelect(name);
      onClose();
    } catch {
      setCreateError('Erreur lors de la création. Réessayez.');
    } finally {
      setSaving(false);
    }
  }

  function choose(name) {
    onSelect(name);
    onClose();
  }

  return (
    <AppModal visible={visible} onClose={onClose} title="Catégorie client" scrollable>
      <div className="flex flex-col gap-1.5">
        <button
          type="button"
          onClick={() => choose('')}
          className={`flex items-center justify-between rounded-xl px-3 py-2.5 text-left text-sm cursor-pointer ${
            !selected ? 'bg-success-bg text-emerald font-semibold' : 'text-navy hover:bg-light-gray'
          }`}
        >
          Aucune catégorie {!selected ? <span>✓</span> : null}
        </button>
        {loading ? (
          <Spinner />
        ) : (
          categories.map((cat) => {
            const name = categoryName(cat);
            const count = typeof cat === 'object' ? cat.count : null;
            const active = selected === name;
            return (
              <button
                key={name}
                type="button"
                onClick={() => choose(name)}
                className={`flex items-center justify-between rounded-xl px-3 py-2.5 text-left cursor-pointer ${
                  active ? 'bg-success-bg' : 'hover:bg-light-gray'
                }`}
              >
                <span>
                  <span className={`block text-sm ${active ? 'text-emerald font-semibold' : 'text-navy'}`}>{name}</span>
                  {count != null ? (
                    <span className="block text-xs text-muted">
                      {count} client{count > 1 ? 's' : ''}
                    </span>
                  ) : null}
                </span>
                {active ? <span className="text-emerald">✓</span> : null}
              </button>
            );
          })
        )}
      </div>
      <div className="mt-4">
        {showCreate ? (
          <>
            <div className="flex gap-2">
              <input
                className={INPUT_CLASS}
                value={newName}
                onChange={(e) => {
                  setNewName(e.target.value);
                  setCreateError('');
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleCreate();
                }}
                placeholder="Nom de la catégorie…"
                autoFocus
              />
              <AppButton label="Créer" loading={saving} disabled={!newName.trim()} onPress={handleCreate} />
            </div>
            {createError ? <p className="mt-1.5 text-xs text-danger">{createError}</p> : null}
          </>
        ) : (
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="text-sm font-semibold text-purple-text cursor-pointer"
          >
            ⊕ Créer une catégorie
          </button>
        )}
      </div>
    </AppModal>
  );
}

// ── Moyens ChapChap (copie de `components/payments/PaymentChannels.js`) ────
const CHAPCHAP_CHANNELS = [
  { key: 'orange_money', label: 'Orange Money', short: 'OM', color: '#FF7900', ink: '#FFFFFF' },
  { key: 'mtn_momo', label: 'MTN MoMo', short: 'MoMo', color: '#FFCB05', ink: '#1F1300' },
  { key: 'paycard', label: 'PayCard', short: 'PC', color: '#111111', ink: '#FFFFFF' },
  { key: 'cc', label: 'Carte bancaire', short: 'VISA', color: '#1A1F71', ink: '#FFFFFF' },
  { key: 'soutra_money', label: 'Soutra Money', short: 'SM', color: '#1E9BE9', ink: '#FFFFFF' },
  { key: 'kulu', label: 'Kulu', short: 'K', color: '#5BA4E6', ink: '#FFFFFF' },
  { key: 'akiba', label: 'Akiba', short: 'A', color: '#D7262E', ink: '#FFFFFF' },
];

export function PaymentChannels({ title = 'Moyens acceptés', note }) {
  return (
    <div className="flex flex-col gap-2">
      {title ? <p className="text-xs font-medium text-muted">{title}</p> : null}
      <div className="flex flex-wrap gap-2">
        {CHAPCHAP_CHANNELS.map((item) => (
          <span
            key={item.key}
            aria-label={item.label}
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-white py-1 pl-1 pr-3"
          >
            <span
              className="min-w-7 h-5 px-1.5 rounded-full flex items-center justify-center text-[9px] font-bold tracking-wide"
              style={{ backgroundColor: item.color, color: item.ink }}
            >
              {item.short}
            </span>
            <span className="text-xs font-semibold text-navy">{item.label}</span>
          </span>
        ))}
      </div>
      {note ? <p className="text-xs text-muted">{note}</p> : null}
    </div>
  );
}

/** Champ « catégorie de bénéficiaire » qui ouvre le sélecteur. */
export function CategorySelectButton({ selected, onOpen, onClear }) {
  const color = selected?.color || DEFAULT_CAT_COLOR;
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={onOpen}
        className={`${INPUT_CLASS} flex items-center gap-2 text-left cursor-pointer`}
      >
        {selected ? (
          <>
            <span>{iconEmoji(selected.icon)}</span>
            <span className="flex-1 font-semibold truncate" style={{ color }}>
              {selected.name}
            </span>
          </>
        ) : (
          <span className="flex-1 text-muted">🏷️ Choisir ou créer une catégorie</span>
        )}
        <span className="text-muted">›</span>
      </button>
      {selected && onClear ? (
        <button type="button" onClick={onClear} className="text-muted cursor-pointer px-1" aria-label="Retirer la catégorie">
          ✕
        </button>
      ) : null}
    </div>
  );
}
