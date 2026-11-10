/**
 * Sélecteurs du formulaire de plat — portage de DishCategoryPicker,
 * DishCuisinePicker, DishVariantsEditor, DishOptionPickers (suppléments,
 * accompagnements) et DishSponsorshipSection (koumi-pay).
 */
import { useCallback, useEffect, useState } from 'react';
import { AmountInput, INPUT, Toggle } from '../../../components/boutique/productForm/FormParts';
import { resolveApiAssetUrl } from '../../../api/client';
import { formatGnf } from '../../../utils/money';
import { toDecimalString } from '../../../utils/productMedia';
import { asList, createAccompaniment, createSupplement, getAccompaniments, getSupplements } from '../api';
import { errorMessage } from '../utils';
import { IMAGE_ACCEPT, useFilePicker } from './filePicker';
import { emptyVariant } from './dishValues';

const CHIP = 'px-3 py-1.5 rounded-full text-[13px] font-medium border cursor-pointer transition';
const CHIP_ON = 'bg-success-bg border-emerald text-emerald';
const CHIP_OFF = 'bg-white border-border text-navy hover:bg-light-gray';

// ── Catégorie ────────────────────────────────────────────────────────────────

/** Catégories par défaut (globales) et du restaurant — la sélection porte un `kind`. */
export function DishCategoryPicker({ defaults = [], customs = [], selected, onSelect, onCreateNew }) {
  const chip = (kind, item) => {
    const active = selected?.kind === kind && selected?.id === item.id;
    return (
      <button
        key={`${kind}-${item.id}`}
        type="button"
        aria-pressed={active}
        onClick={() => onSelect({ kind, id: item.id })}
        className={`${CHIP} ${active ? CHIP_ON : CHIP_OFF}`}
      >
        {item.emoji ? `${item.emoji} ` : ''}
        {item.name}
      </button>
    );
  };
  return (
    <div className="flex flex-col gap-3">
      {defaults.length ? (
        <div>
          <p className="text-xs font-semibold text-muted mb-2">Catégories par défaut</p>
          <div className="flex flex-wrap gap-2">{defaults.map((item) => chip('default', item))}</div>
        </div>
      ) : null}
      <div>
        <p className="text-xs font-semibold text-muted mb-2">Mes catégories</p>
        <div className="flex flex-wrap gap-2">
          {customs.map((item) => chip('custom', item))}
          <button
            type="button"
            onClick={onCreateNew}
            className={`${CHIP} border-dashed border-emerald text-emerald bg-white hover:bg-success-bg/40`}
          >
            ＋ Nouvelle catégorie
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Spécialité culinaire ─────────────────────────────────────────────────────

export function DishCuisinePicker({ cuisines = [], selectedId, onSelect }) {
  if (!cuisines.length) return <p className="text-sm text-muted">Aucune spécialité disponible pour le moment.</p>;
  return (
    <div className="flex flex-wrap gap-2">
      {cuisines.map((item) => {
        const active = item.id === selectedId;
        return (
          <button
            key={item.id}
            type="button"
            aria-pressed={active}
            onClick={() => onSelect(active ? null : item.id)}
            className={`${CHIP} ${active ? CHIP_ON : CHIP_OFF}`}
          >
            {item.name}
          </button>
        );
      })}
    </div>
  );
}

// ── Variantes ────────────────────────────────────────────────────────────────

function VariantPhoto({ variant, onChange }) {
  const [input, open] = useFilePicker((files) => onChange({ image: { file: files[0], url: URL.createObjectURL(files[0]) }, removeImage: false }), {
    accept: IMAGE_ACCEPT,
  });
  const preview = variant.image?.url || (variant.imageUrl && !variant.removeImage ? resolveApiAssetUrl(variant.imageUrl) : '');
  return (
    <div className="flex flex-col items-center gap-1 flex-shrink-0">
      <button
        type="button"
        onClick={open}
        title="Photo de la variante — optionnelle, remplace la photo principale"
        className="size-14 rounded-xl overflow-hidden border border-dashed border-emerald/60 flex items-center justify-center text-emerald text-[11px] cursor-pointer bg-white"
      >
        {preview ? <img src={preview} alt="" className="size-full object-cover" /> : <span>📷 Photo</span>}
      </button>
      {preview ? (
        <button type="button" onClick={() => onChange({ image: null, removeImage: true })} className="text-[11px] text-danger cursor-pointer">
          Retirer
        </button>
      ) : null}
      {input}
    </div>
  );
}

export function DishVariantsEditor({ enabled, onToggle, variants = [], onChange, errors = {} }) {
  const update = (key, patch) => onChange(variants.map((v) => (v.key === key ? { ...v, ...patch } : v)));
  return (
    <div className="flex flex-col gap-3">
      <Toggle
        checked={enabled}
        onChange={onToggle}
        label="Activer les variantes"
        sub="Ex. Pizza Grande = 80 000 GNF, Pizza Petite = 50 000 GNF. Le client choisit une seule variante ; son prix remplace le prix de base."
      />
      {enabled ? (
        <div className="flex flex-col gap-3">
          {variants.map((variant, index) => (
            <div key={variant.key} className="flex items-start gap-3 border border-border rounded-xl p-3">
              <VariantPhoto variant={variant} onChange={(patch) => update(variant.key, patch)} />
              <div className="flex-1 min-w-0 grid gap-2 sm:grid-cols-2">
                <input
                  value={variant.name}
                  onChange={(e) => update(variant.key, { name: e.target.value })}
                  placeholder={`Nom de la variante ${index + 1} (ex. Grande)`}
                  className={INPUT}
                />
                <AmountInput value={variant.price} onChange={(raw) => update(variant.key, { price: raw })} placeholder="Prix" />
                {errors[variant.key] ? <p className="text-xs text-danger sm:col-span-2">{errors[variant.key]}</p> : null}
              </div>
              <button
                type="button"
                onClick={() => onChange(variants.filter((v) => v.key !== variant.key))}
                aria-label="Supprimer cette variante"
                className="size-8 rounded-lg text-danger hover:bg-danger-bg cursor-pointer"
              >
                🗑
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={() => onChange([...variants, emptyVariant()])}
            className="w-fit text-sm font-medium text-emerald cursor-pointer"
          >
            ＋ Ajouter une variante
          </button>
        </div>
      ) : null}
    </div>
  );
}

// ── Suppléments / accompagnements ────────────────────────────────────────────

function CheckRow({ checked, onToggle, label, trailing }) {
  return (
    <label className="flex items-center gap-3 py-2 cursor-pointer">
      <input type="checkbox" checked={checked} onChange={onToggle} className="size-4 accent-emerald" />
      <span className={`flex-1 text-sm truncate ${checked ? 'text-navy font-medium' : 'text-navy'}`}>{label}</span>
      {trailing ? <span className="text-xs text-muted whitespace-nowrap">{trailing}</span> : null}
    </label>
  );
}

const toggleId = (ids, id) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);

function useOptionList(loader, shopId) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    if (!shopId) return;
    setLoading(true);
    try {
      setItems(asList(await loader({ shopId, activeOnly: true })));
    } catch {
      // liste vide : le vendeur peut toujours en créer
    } finally {
      setLoading(false);
    }
  }, [loader, shopId]);
  useEffect(() => {
    load();
  }, [load]);
  return [items, setItems, loading];
}

function CreateBox({ title, children, onCancel, onConfirm, saving, error }) {
  return (
    <div className="border border-border rounded-xl p-3 bg-light-gray/50 flex flex-col gap-2">
      <p className="text-xs font-semibold text-navy">{title}</p>
      {children}
      {error ? <p className="text-xs text-danger">{error}</p> : null}
      <div className="flex gap-2 justify-end">
        <button type="button" onClick={onCancel} className="px-3 py-2 text-sm text-muted cursor-pointer">
          Annuler
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={saving}
          className="px-3 py-2 rounded-xl bg-emerald text-white text-sm font-medium cursor-pointer disabled:opacity-60"
        >
          {saving ? 'Création…' : 'Créer et sélectionner'}
        </button>
      </div>
    </div>
  );
}

export function SupplementsPicker({ shopId, selectedIds = [], onChange }) {
  const [items, setItems, loading] = useOptionList(getSupplements, shopId);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleCreate() {
    const cleanName = name.trim();
    if (!cleanName) return setError('Indiquez le nom du supplément.');
    if (!Number(price) || Number(price) <= 0) return setError('Le prix du supplément doit être supérieur à 0.');
    setSaving(true);
    setError('');
    try {
      const created = await createSupplement({ shopId, name: cleanName, price: toDecimalString(price) });
      setItems((prev) => [...prev, created]);
      onChange([...selectedIds, created.id]);
      setName('');
      setPrice('');
      setCreating(false);
    } catch (e) {
      setError(errorMessage(e, "Le supplément n'a pas pu être créé."));
    } finally {
      setSaving(false);
    }
    return undefined;
  }

  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs text-muted">
        Options payantes en plus du prix du plat. Le client peut en choisir plusieurs. Un supplément créé une fois est
        réutilisable sur tous vos plats.
      </p>
      {loading ? (
        <p className="text-sm text-muted">Chargement…</p>
      ) : items.length ? (
        <div className="divide-y divide-border">
          {items.map((item) => (
            <CheckRow
              key={item.id}
              checked={selectedIds.includes(item.id)}
              onToggle={() => onChange(toggleId(selectedIds, item.id))}
              label={item.name}
              trailing={`+ ${formatGnf(item.price)}`}
            />
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted">Aucun supplément créé pour le moment.</p>
      )}
      {creating ? (
        <CreateBox
          title="Nouveau supplément"
          saving={saving}
          error={error}
          onCancel={() => {
            setCreating(false);
            setError('');
          }}
          onConfirm={handleCreate}
        >
          <div className="grid gap-2 sm:grid-cols-2">
            <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex : Fromage supplémentaire" className={INPUT} />
            <AmountInput value={price} onChange={setPrice} placeholder="Prix" />
          </div>
        </CreateBox>
      ) : (
        <button type="button" onClick={() => setCreating(true)} className="w-fit text-sm font-medium text-emerald cursor-pointer">
          ＋ Créer un nouveau supplément
        </button>
      )}
    </div>
  );
}

export function AccompanimentsPicker({
  shopId,
  selectedIds = [],
  onChange,
  selectionMode = 'single',
  onSelectionModeChange,
  required = false,
  onRequiredChange,
}) {
  const [items, setItems, loading] = useOptionList(getAccompaniments, shopId);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleCreate() {
    const cleanName = name.trim();
    if (!cleanName) return setError("Indiquez le nom de l'accompagnement.");
    setSaving(true);
    setError('');
    try {
      const created = await createAccompaniment({ shopId, name: cleanName });
      setItems((prev) => [...prev, created]);
      onChange([...selectedIds, created.id]);
      setName('');
      setCreating(false);
    } catch (e) {
      setError(errorMessage(e, "L'accompagnement n'a pas pu être créé."));
    } finally {
      setSaving(false);
    }
    return undefined;
  }

  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs text-muted">
        Inclus dans le prix du plat (ex. Frites, Riz blanc, Salade verte). Réutilisables sur tous vos plats.
      </p>
      {loading ? (
        <p className="text-sm text-muted">Chargement…</p>
      ) : items.length ? (
        <div className="divide-y divide-border">
          {items.map((item) => (
            <CheckRow
              key={item.id}
              checked={selectedIds.includes(item.id)}
              onToggle={() => onChange(toggleId(selectedIds, item.id))}
              label={item.name}
              trailing="Gratuit"
            />
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted">Aucun accompagnement créé pour le moment.</p>
      )}
      {creating ? (
        <CreateBox
          title="Nouvel accompagnement"
          saving={saving}
          error={error}
          onCancel={() => {
            setCreating(false);
            setError('');
          }}
          onConfirm={handleCreate}
        >
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleCreate();
              }
            }}
            placeholder="Ex : Frites, Riz blanc, Salade verte"
            className={INPUT}
          />
        </CreateBox>
      ) : (
        <button type="button" onClick={() => setCreating(true)} className="w-fit text-sm font-medium text-emerald cursor-pointer">
          ＋ Ajouter un accompagnement
        </button>
      )}
      {selectedIds.length ? (
        <div className="border-t border-border pt-3 mt-1 flex flex-col gap-3">
          <div>
            <p className="text-xs font-semibold text-navy mb-2">Sélection client</p>
            <div className="flex flex-wrap gap-4">
              {[
                { value: 'single', label: '1 seul choix' },
                { value: 'multiple', label: 'Plusieurs choix' },
              ].map((option) => (
                <label key={option.value} className="flex items-center gap-2 text-sm text-navy cursor-pointer">
                  <input
                    type="radio"
                    name="accompaniment-selection"
                    checked={selectionMode === option.value}
                    onChange={() => onSelectionModeChange(option.value)}
                    className="accent-emerald"
                  />
                  {option.label}
                </label>
              ))}
            </div>
          </div>
          <Toggle
            checked={required}
            onChange={onRequiredChange}
            label="Choix obligatoire"
            sub="Le client devra choisir un accompagnement avant de commander."
          />
        </div>
      ) : null}
    </div>
  );
}

// ── Mise en avant ────────────────────────────────────────────────────────────

const DEFAULT_SPONSOR_FEE = 3000;

function formatDate(value) {
  if (!value) return '';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

/** Un seul plat mis en avant par restaurant ; forfait prélevé sur chaque commande réalisée. */
export function DishSponsorshipSection({ enabled, onToggle, stats = null, disabled = false }) {
  const fee = Number(stats?.order_fee) || DEFAULT_SPONSOR_FEE;
  const showStats = enabled && stats?.is_sponsored;
  return (
    <div className="flex flex-col gap-3">
      <div className={disabled ? 'opacity-60 pointer-events-none' : ''}>
        <Toggle
          checked={enabled}
          onChange={onToggle}
          label="📣 Mettre ce plat en avant sur KOUMI"
          sub="Votre plat apparaîtra en PREMIER dans les recherches et listes, avec le badge « Sponsorisé »."
        />
      </div>
      <p className="text-xs text-muted bg-neutral-bg rounded-xl px-3 py-2.5">
        Frais : {formatGnf(fee)} prélevés automatiquement par KOUMI sur chaque commande réalisée. Un seul plat mis en avant à
        la fois : activer celui-ci désactive l’autre.
      </p>
      {showStats ? (
        <div className="border border-amber-200 bg-amber-50 rounded-xl p-3 text-sm flex flex-col gap-1.5">
          <div className="flex justify-between gap-3">
            <span className="text-muted">Statut</span>
            <span className="font-semibold text-emerald">
              ● ACTIF{stats.sponsored_since ? ` · depuis le ${formatDate(stats.sponsored_since)}` : ''}
            </span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-muted">Commandes sponsorisées</span>
            <span className="font-semibold text-navy">{Number(stats.orders_count) || 0}</span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-muted">Total prélevé KOUMI</span>
            <span className="font-semibold text-navy">{formatGnf(stats.fees_charged_total)}</span>
          </div>
          {Number(stats.fees_pending_total) > 0 ? (
            <div className="flex justify-between gap-3">
              <span className="text-muted">En attente de prélèvement</span>
              <span className="font-semibold text-navy">{formatGnf(stats.fees_pending_total)}</span>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
