/**
 * Import de clients Excel (KOUMI PAI `CustomerImportScreen` puis
 * `CustomerImportReviewScreen`, ici deux étapes de la même page) :
 * analyse (`import/preview/`, rien n'est écrit), écriture par lots
 * (`import/commit/`) avec progression réelle, puis rapport et assignation
 * de catégories.
 */
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppButton, AppCard, AppModal } from '../../components/ui';
import { ModulePage, PageHeader } from '../../components/layout/ModulePage';
import {
  commitCustomerImportChunk,
  createCustomerCategory,
  listCustomerCategories,
  previewCustomerImport,
  updateCustomer,
} from './api';
import { INPUT_CLASS } from './components';
import { useAlert } from './useAlert';
import { categoryName, unwrap, unwrapList } from './helpers';

const COLUMNS = [
  { icon: '👤', label: 'Nom', required: true },
  { icon: '📞', label: 'Téléphone' },
  { icon: '📍', label: 'Adresse' },
  { icon: '🏷️', label: 'Catégorie' },
  { icon: '✉️', label: 'Email' },
];

function errorMessage(err, fallback) {
  return err?.payload?.errors?.[0]?.message || err?.message || fallback;
}

function ImportPicker({ onReport }) {
  const dialog = useAlert();
  const inputRef = useRef(null);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(null);

  async function handleFile(file) {
    if (!file) return;
    const lower = file.name?.toLowerCase() || '';
    if (!lower.endsWith('.xlsx') && !lower.endsWith('.xls')) {
      dialog.show('Format invalide', 'Veuillez sélectionner un fichier Excel (.xlsx).');
      return;
    }
    setLoading(true);
    setProgress(null);
    try {
      const preview = unwrap(await previewCustomerImport(file));
      const rows = preview?.valid || [];
      const chunkSize = preview?.chunk_size || 100;

      if (!rows.length) {
        onReport({
          created: [],
          existing: preview?.duplicates || [],
          errors: preview?.errors || [],
          created_count: 0,
          existing_count: (preview?.duplicates || []).length,
          error_count: (preview?.errors || []).length,
          failed_chunks: [],
        });
        return;
      }

      // Écriture par lots indépendants : un échec est consigné, on continue.
      const created = [];
      const updated = [];
      const skipped = [];
      const rejected = [];
      const failedChunks = [];
      setProgress({ done: 0, total: rows.length });

      for (let start = 0; start < rows.length; start += chunkSize) {
        const chunk = rows.slice(start, start + chunkSize);
        try {
          const res = unwrap(await commitCustomerImportChunk(chunk));
          created.push(...(res?.created || []));
          updated.push(...(res?.updated || []));
          skipped.push(...(res?.skipped || []));
          rejected.push(...(res?.rejected || []));
        } catch (chunkErr) {
          failedChunks.push({
            from: start + 1,
            to: Math.min(start + chunkSize, rows.length),
            reason: errorMessage(chunkErr, 'Lot non enregistré.'),
          });
        }
        setProgress({ done: Math.min(start + chunkSize, rows.length), total: rows.length });
      }

      const duplicates = preview?.duplicates || [];
      const allErrors = [...(preview?.errors || []), ...rejected];
      onReport({
        created,
        existing: skipped,
        errors: allErrors,
        created_count: created.length,
        updated_count: updated.length,
        existing_count: duplicates.length + skipped.length,
        error_count: allErrors.length,
        failed_chunks: failedChunks,
      });
    } catch (err) {
      dialog.show('Erreur', errorMessage(err, "Échec de l'import."));
    } finally {
      setLoading(false);
      setProgress(null);
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  return (
    <div className="max-w-xl mx-auto">
      <PageHeader title="Importer des clients" subtitle="Fichier Excel (.xlsx)" backTo="/customers" />
      <AppCard padding={24}>
        <div className="flex flex-col items-center text-center">
          <span className="size-20 rounded-full bg-success-bg flex items-center justify-center text-4xl">📊</span>
          <h2 className="text-lg font-bold text-navy mt-4">Importez votre liste de clients</h2>
          <p className="text-sm text-muted mt-1">Votre fichier Excel doit contenir au moins deux colonnes :</p>
        </div>

        <div className="mt-4 rounded-2xl border border-border divide-y divide-border">
          {COLUMNS.map((c) => (
            <div key={c.label} className="flex items-center gap-3 px-4 py-2.5">
              <span>{c.icon}</span>
              <span className={`flex-1 text-sm ${c.required ? 'font-semibold text-navy' : 'text-muted'}`}>{c.label}</span>
              {c.required ? (
                <span className="rounded-full bg-success-bg text-emerald text-[11px] font-semibold px-2 py-0.5">Obligatoire</span>
              ) : (
                <span className="text-xs text-muted">Optionnel</span>
              )}
            </div>
          ))}
        </div>

        <p className="text-xs text-muted mt-3">
          Seul le nom est obligatoire. Les clients déjà existants (même nom) ne seront pas dupliqués.
        </p>

        {progress ? (
          <div className="mt-4 rounded-2xl bg-light-gray p-4 text-center">
            <p className="text-2xl font-bold text-navy">
              {progress.done}/{progress.total}
            </p>
            <p className="text-xs text-muted">clients enregistrés…</p>
            <div className="h-2 rounded-full bg-border mt-3 overflow-hidden">
              <div
                className="h-full bg-emerald transition-all"
                style={{ width: `${Math.round((progress.done / Math.max(1, progress.total)) * 100)}%` }}
              />
            </div>
          </div>
        ) : null}

        <input
          ref={inputRef}
          type="file"
          accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
          className="hidden"
          onChange={(e) => handleFile(e.target.files?.[0])}
        />
        <AppButton
          label="Choisir un fichier Excel"
          icon={<span>⬆️</span>}
          className="w-full mt-5"
          size="lg"
          loading={loading}
          onPress={() => inputRef.current?.click()}
        />
      </AppCard>
      {dialog.node}
    </div>
  );
}

function SummaryChip({ icon, count, label, className }) {
  return (
    <div className={`flex-1 min-w-24 rounded-2xl border bg-white p-3 text-center ${className}`}>
      <p className="text-lg">{icon}</p>
      <p className="text-xl font-bold">{count ?? 0}</p>
      <p className="text-xs text-muted">{label}</p>
    </div>
  );
}

function ImportReview({ report, onRestart }) {
  const navigate = useNavigate();
  const created = report.created || [];
  const existing = report.existing || [];
  const errors = report.errors || [];
  const allImported = [...created, ...existing];
  const createdIds = new Set(created.map((c) => c.id));

  const [categories, setCategories] = useState([]);
  const [catLoaded, setCatLoaded] = useState(false);
  const [catSheetFor, setCatSheetFor] = useState(null);
  const [newCatInput, setNewCatInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [assignments, setAssignments] = useState(() => {
    const m = {};
    allImported.forEach((c) => {
      if (c.category) m[c.id] = c.category;
    });
    return m;
  });

  async function loadCategories() {
    if (catLoaded) return;
    try {
      setCategories(unwrapList(await listCustomerCategories()).map(categoryName));
    } catch {
      setCategories([]);
    } finally {
      setCatLoaded(true);
    }
  }

  function openCatSheet(id) {
    loadCategories();
    setNewCatInput('');
    setCatSheetFor(id);
  }

  function handleCatSelect(cat) {
    if (!catSheetFor) return;
    setAssignments((prev) => ({ ...prev, [catSheetFor]: cat }));
    setCatSheetFor(null);
  }

  async function handleCreateAndSelect(name) {
    const trimmed = name.trim();
    if (!trimmed) return;
    try {
      await createCustomerCategory(trimmed);
    } catch {
      // Déjà existante : on l'utilise quand même.
    }
    if (!categories.includes(trimmed)) setCategories((p) => [...p, trimmed]);
    handleCatSelect(trimmed);
    setNewCatInput('');
  }

  async function handleFinish() {
    const toSave = Object.entries(assignments).filter(([, cat]) => cat);
    if (!toSave.length) {
      navigate('/customers', { replace: true });
      return;
    }
    setSaving(true);
    try {
      await Promise.all(toSave.map(([id, category]) => updateCustomer(id, { category })));
    } catch {
      // Non bloquant : les clients sont déjà créés.
    } finally {
      setSaving(false);
      navigate('/customers', { replace: true });
    }
  }

  return (
    <div className="max-w-3xl mx-auto">
      <PageHeader
        title="Résultat de l'import"
        backTo="/customers"
        actions={<AppButton label="Importer un autre fichier" variant="ghost" size="sm" onPress={onRestart} />}
      />

      <div className="flex flex-wrap gap-2 mb-3">
        <SummaryChip icon="➕" count={report.created_count} label="Créés" className="border-emerald/40 text-emerald" />
        <SummaryChip icon="✔️" count={report.existing_count} label="Doublons" className="border-navy/30 text-navy" />
        {report.error_count > 0 ? (
          <SummaryChip icon="⚠️" count={report.error_count} label="Erreurs" className="border-danger/40 text-danger" />
        ) : null}
      </div>

      {report.failed_chunks?.length ? (
        <div className="rounded-2xl border border-danger-border bg-danger-bg-soft p-3 text-sm text-danger-text mb-3">
          ⚠️ {report.failed_chunks.length} lot{report.failed_chunks.length > 1 ? 's' : ''} non enregistré
          {report.failed_chunks.length > 1 ? 's' : ''} (lignes {report.failed_chunks.map((c) => `${c.from}–${c.to}`).join(', ')}).
          Relancez l'import pour ces contacts.
        </div>
      ) : null}

      {allImported.length > 0 ? (
        <p className="text-sm text-muted mb-2">Cliquez sur un client pour lui assigner une catégorie.</p>
      ) : null}

      <div className="flex flex-col gap-2">
        {allImported.map((item) => {
          const isNew = createdIds.has(item.id);
          const assigned = assignments[item.id];
          return (
            <div key={item.id} className="flex items-center gap-3 bg-white border border-border rounded-2xl p-3">
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold flex-shrink-0 ${
                  isNew ? 'bg-success-bg text-emerald' : 'bg-neutral-bg text-navy'
                }`}
              >
                {isNew ? 'Nouveau' : 'Existant'}
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-semibold text-navy truncate">{item.name}</span>
                <span className="block text-xs text-muted">{item.phone}</span>
              </span>
              <button
                type="button"
                onClick={() => openCatSheet(item.id)}
                className={`max-w-[45%] truncate rounded-full border px-2.5 py-1 text-xs font-medium cursor-pointer ${
                  assigned ? 'border-emerald text-emerald bg-success-bg' : 'border-border text-muted hover:bg-light-gray'
                }`}
              >
                🏷️ {assigned || 'Catégorie'}
              </button>
            </div>
          );
        })}
      </div>

      {errors.length > 0 ? (
        <AppCard className="mt-4" padding={16}>
          <p className="text-sm font-semibold text-danger mb-2">⚠️ {errors.length} ligne(s) ignorée(s)</p>
          <div className="flex flex-col gap-1">
            {errors.map((e, i) => (
              <p key={i} className="text-xs text-muted">
                Ligne {e.row} — {e.name || e.phone || '?'} : {e.reason}
              </p>
            ))}
          </div>
        </AppCard>
      ) : null}

      <AppButton label="Terminer" icon={<span>✓</span>} size="lg" className="w-full mt-5" loading={saving} onPress={handleFinish} />

      <AppModal visible={catSheetFor !== null} onClose={() => setCatSheetFor(null)} title="Choisir une catégorie" scrollable>
        <div className="flex flex-col gap-1.5">
          {!catLoaded ? <p className="text-sm text-muted">Chargement…</p> : null}
          {categories.map((cat) => {
            const active = catSheetFor && assignments[catSheetFor] === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => handleCatSelect(cat)}
                className={`flex items-center justify-between rounded-xl px-3 py-2.5 text-sm text-left cursor-pointer ${
                  active ? 'bg-success-bg text-emerald font-semibold' : 'text-navy hover:bg-light-gray'
                }`}
              >
                {cat} {active ? <span>✓</span> : null}
              </button>
            );
          })}
        </div>
        <div className="flex gap-2 mt-4">
          <input
            className={INPUT_CLASS}
            placeholder="Nouvelle catégorie…"
            value={newCatInput}
            onChange={(e) => setNewCatInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleCreateAndSelect(newCatInput);
            }}
          />
          <AppButton label="＋" disabled={!newCatInput.trim()} onPress={() => handleCreateAndSelect(newCatInput)} />
        </div>
      </AppModal>
    </div>
  );
}

function CustomerImport() {
  const [report, setReport] = useState(null);
  return report ? (
    <ImportReview report={report} onRestart={() => setReport(null)} />
  ) : (
    <ImportPicker onReport={setReport} />
  );
}

export function CustomerImportPage() {
  return <ModulePage>{() => <CustomerImport />}</ModulePage>;
}
