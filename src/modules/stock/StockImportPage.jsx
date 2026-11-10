/**
 * Import de produits depuis Excel / CSV (portage de StockImportSheet mobile) :
 * 1. modèle à télécharger + choix du fichier → analyse serveur sans écriture
 *    (`POST /inventory/import/preview/`) ;
 * 2. aperçu : nouveaux, doublons (Ignorer / Mettre à jour), erreurs,
 *    avertissements → `POST /inventory/import/commit/` ;
 * 3. rapport : créés, mis à jour, ignorés, rejetés.
 * Pas de plafond de lignes (Master 1 §2.2).
 */
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppButton } from '../../components/ui';
import { PageHeader } from '../../components/layout/ModulePage';
import { ApiError } from '../../api/client';
import { commitProductImport, downloadProductImportTemplate, previewProductImport, saveBlob } from './api';
import { useStock } from './stockUtils';

const STEP_PICK = 'pick';
const STEP_PREVIEW = 'preview';
const STEP_REPORT = 'report';
const STRATEGY_SKIP = 'skip';
const STRATEGY_UPDATE = 'update';
const ACCEPTED_EXTENSIONS = ['.xlsx', '.csv'];

function hasAcceptedExtension(name) {
  const lower = String(name || '').toLowerCase();
  return ACCEPTED_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

const TONES = {
  emerald: 'border-l-emerald text-emerald',
  warning: 'border-l-warning-bright text-warning-text',
  danger: 'border-l-danger text-danger',
  info: 'border-l-info-bright text-info-text',
  muted: 'border-l-border text-muted',
};

function StatCard({ icon, tone, count, label }) {
  return (
    <div className={`flex-1 min-w-0 bg-white border border-border border-l-4 rounded-xl px-3 py-3 ${TONES[tone]}`}>
      <p className="text-sm">{icon}</p>
      <p className="text-xl font-bold">{count}</p>
      <p className="text-xs text-muted">{label}</p>
    </div>
  );
}

function IssueList({ title, tone, items, hint }) {
  if (!items?.length) return null;
  return (
    <div className="bg-white border border-border rounded-2xl p-4">
      <p className={`text-sm font-semibold ${tone === 'danger' ? 'text-danger' : 'text-warning-text'}`}>{title}</p>
      <div className="mt-2 flex flex-col gap-2">
        {items.slice(0, 20).map((item, index) => (
          <div key={`${item.row}-${index}`} className="text-sm">
            <p className="font-medium text-navy">
              Ligne {item.row} — {item.name}
            </p>
            {(item.messages || []).map((msg, i) => (
              <p key={i} className="text-xs text-muted">
                • {msg}
              </p>
            ))}
          </div>
        ))}
      </div>
      {items.length > 20 ? (
        <p className="text-xs text-muted mt-2">
          … et {items.length - 20} autre{items.length - 20 > 1 ? 's' : ''}.
        </p>
      ) : null}
      {hint ? <p className="text-xs text-muted mt-2 italic">{hint}</p> : null}
    </div>
  );
}

function StrategyOption({ label, description, active, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full flex items-start gap-3 rounded-xl border px-3 py-3 text-left cursor-pointer ${
        active ? 'border-emerald bg-success-bg/50' : 'border-border bg-white hover:bg-light-gray'
      }`}
    >
      <span className={`mt-0.5 ${active ? 'text-emerald' : 'text-muted'}`}>{active ? '◉' : '○'}</span>
      <span>
        <span className={`block text-sm font-semibold ${active ? 'text-emerald' : 'text-navy'}`}>{label}</span>
        <span className="block text-xs text-muted">{description}</span>
      </span>
    </button>
  );
}

export function StockImportPage({ shop }) {
  const navigate = useNavigate();
  const { showToast } = useStock();
  const fileInputRef = useRef(null);
  const [step, setStep] = useState(STEP_PICK);
  const [busy, setBusy] = useState(false);
  const [fileName, setFileName] = useState('');
  const [analysis, setAnalysis] = useState(null);
  const [report, setReport] = useState(null);
  const [strategy, setStrategy] = useState(STRATEGY_SKIP);
  const [error, setError] = useState('');

  function reset() {
    setStep(STEP_PICK);
    setBusy(false);
    setFileName('');
    setAnalysis(null);
    setReport(null);
    setStrategy(STRATEGY_SKIP);
    setError('');
  }

  async function handleDownloadTemplate() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const blob = await downloadProductImportTemplate({ shop_id: shop.id });
      saveBlob(blob, 'Modele_import_produits_KoumiPay.xlsx');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Impossible de récupérer le modèle.');
    } finally {
      setBusy(false);
    }
  }

  async function handleFile(file) {
    if (!file || busy) return;
    if (!hasAcceptedExtension(file.name)) {
      setError('Format non supporté : choisissez un fichier Excel (.xlsx) ou CSV (.csv).');
      return;
    }
    setBusy(true);
    setError('');
    setFileName(file.name);
    try {
      const res = await previewProductImport(file, shop.id);
      setAnalysis(res?.data ?? res);
      setStep(STEP_PREVIEW);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Analyse du fichier impossible.');
    } finally {
      setBusy(false);
    }
  }

  const counts = analysis?.counts || {};
  const reportCounts = report?.counts || {};
  const importableCount = (counts.valid || 0) + (strategy === STRATEGY_UPDATE ? counts.duplicates || 0 : 0);

  async function handleCommit() {
    if (busy || !analysis) return;
    if (!importableCount) {
      setError('Aucune ligne ne peut être importée.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await commitProductImport({
        shop_id: shop.id,
        valid: analysis.valid || [],
        duplicates: analysis.duplicates || [],
        duplicate_strategy: strategy,
      });
      setReport(res?.data ?? res);
      setStep(STEP_REPORT);
      showToast({ message: 'Import terminé.', type: 'success' });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "L'import a échoué.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        title={step === STEP_REPORT ? 'Import terminé' : 'Importer des produits'}
        subtitle={shop.name}
        backTo="/stock"
      />

      <div className="max-w-2xl flex flex-col gap-4">
        {error ? (
          <div className="bg-danger-bg-soft border border-danger-border rounded-2xl p-4 text-sm text-danger-text">{error}</div>
        ) : null}

        {step === STEP_PICK ? (
          <>
            <p className="text-sm text-muted">
              Ajoutez plusieurs produits d'un coup à partir d'un fichier Excel (.xlsx) ou CSV (.csv). Les produits importés
              restent dans votre stock interne.
            </p>
            <div className="bg-white border border-border rounded-2xl p-4 flex flex-col gap-3">
              <AppButton
                label="Télécharger le modèle d'import"
                variant="ghost"
                icon={<span>⬇</span>}
                disabled={busy}
                onPress={handleDownloadTemplate}
              />
              <p className="text-xs text-muted">
                Le modèle contient les champs requis : nom, type, catégorie, prix de vente, prix d'achat, stock initial et seuil
                de stock bas.
              </p>
            </div>

            <label
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                handleFile(e.dataTransfer.files?.[0]);
              }}
              className={`flex flex-col items-center justify-center gap-2 border-2 border-dashed rounded-2xl py-10 px-4 text-center cursor-pointer transition ${
                busy ? 'border-border opacity-60' : 'border-emerald/50 hover:bg-success-bg/40'
              }`}
            >
              <span className="text-3xl">{busy ? '⏳' : '📤'}</span>
              <span className="text-[15px] font-semibold text-navy">{busy ? 'Analyse en cours…' : 'Choisir un fichier'}</span>
              <span className="text-xs text-muted">ou glissez-le ici · .xlsx ou .csv</span>
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
                className="sr-only"
                disabled={busy}
                onChange={(e) => {
                  handleFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </label>
          </>
        ) : null}

        {step === STEP_PREVIEW && analysis ? (
          <>
            <p className="text-sm text-muted truncate">📄 {fileName}</p>
            <div className="flex gap-3">
              <StatCard icon="✅" tone="emerald" count={counts.valid || 0} label="Nouveaux" />
              <StatCard icon="⧉" tone="warning" count={counts.duplicates || 0} label="Doublons" />
              <StatCard icon="⚠️" tone="danger" count={counts.errors || 0} label="Erreurs" />
            </div>

            {counts.duplicates ? (
              <div className="flex flex-col gap-2">
                <p className="text-sm font-semibold text-navy">
                  {counts.duplicates} produit{counts.duplicates > 1 ? 's existent' : ' existe'} déjà
                </p>
                <StrategyOption
                  label="Ignorer"
                  description="Conserver les produits existants tels quels."
                  active={strategy === STRATEGY_SKIP}
                  onClick={() => setStrategy(STRATEGY_SKIP)}
                />
                <StrategyOption
                  label="Mettre à jour"
                  description="Actualiser prix, coût, catégorie et seuil. Le stock n'est jamais modifié."
                  active={strategy === STRATEGY_UPDATE}
                  onClick={() => setStrategy(STRATEGY_UPDATE)}
                />
              </div>
            ) : null}

            <IssueList
              title="Champs manquants ou invalides"
              tone="danger"
              items={analysis.errors}
              hint="Ces lignes ne seront pas importées."
            />
            <IssueList
              title="Avertissements"
              tone="warning"
              items={analysis.warnings}
              hint="Ces lignes seront importées malgré tout."
            />

            <AppButton
              label={
                importableCount > 0
                  ? `Importer ${importableCount} produit${importableCount > 1 ? 's' : ''}`
                  : 'Aucune ligne importable'
              }
              size="lg"
              loading={busy}
              disabled={importableCount === 0}
              onPress={handleCommit}
            />
            <button
              type="button"
              disabled={busy}
              onClick={reset}
              className="text-sm font-medium text-emerald cursor-pointer disabled:opacity-50"
            >
              Choisir un autre fichier
            </button>
          </>
        ) : null}

        {step === STEP_REPORT && report ? (
          <>
            <div className="grid grid-cols-2 gap-3">
              <StatCard icon="＋" tone="emerald" count={reportCounts.created || 0} label="Créés" />
              <StatCard icon="↻" tone="info" count={reportCounts.updated || 0} label="Mis à jour" />
              <StatCard icon="⤼" tone="muted" count={reportCounts.skipped || 0} label="Ignorés" />
              <StatCard icon="✕" tone="danger" count={reportCounts.rejected || 0} label="Rejetés" />
            </div>
            <IssueList title="Lignes rejetées" tone="danger" items={report.rejected} />
            <AppButton label="Terminer" size="lg" onPress={() => navigate('/stock')} />
            <button type="button" onClick={reset} className="text-sm font-medium text-emerald cursor-pointer">
              Importer un autre fichier
            </button>
          </>
        ) : null}
      </div>
    </>
  );
}
