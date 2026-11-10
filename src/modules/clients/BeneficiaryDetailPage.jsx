/**
 * Fiche bénéficiaire (KOUMI PAI `BeneficiaryDetailScreen`) — solde, dépenses /
 * paiements, modification (catégorie existante ou nouvelle, créée par le
 * PATCH), archiver / désarchiver, suppression sans transaction, historique.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { AppButton, AppCard, ConfirmModal } from '../../components/ui';
import { CenterMessage, ModulePage, PageHeader, Spinner } from '../../components/layout/ModulePage';
import { formatGnf } from '../../utils/money';
import {
  deactivateBeneficiary,
  deleteBeneficiary,
  getBeneficiary,
  getBeneficiaryTransactions,
  reactivateBeneficiary,
  updateBeneficiary,
} from './api';
import { BeneficiaryCategoryPicker, CategorySelectButton, Field, INPUT_CLASS, TxnRow } from './components';
import { useAlert } from './useAlert';
import { iconEmoji, unwrap, unwrapList } from './helpers';

function BeneficiaryDetail() {
  const { beneficiaryId } = useParams();
  const navigate = useNavigate();
  const dialog = useAlert();

  const [beneficiary, setBeneficiary] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [showEditForm, setShowEditForm] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [savingStatus, setSavingStatus] = useState(false);
  const [savingDelete, setSavingDelete] = useState(false);
  const [confirm, setConfirm] = useState(null); // 'status' | 'delete' | null
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [selectedCat, setSelectedCat] = useState(null);
  const [pickerOpen, setPickerOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [bJson, txJson] = await Promise.all([getBeneficiary(beneficiaryId), getBeneficiaryTransactions(beneficiaryId)]);
      const next = unwrap(bJson);
      setBeneficiary(next);
      setTransactions(unwrapList(txJson));
      setEditName(next.name || '');
      setEditPhone(next.phone || '');
      setEditAddress(next.address || '');
      setSelectedCat(next.category || null);
      setNotFound(false);
    } catch {
      setNotFound(true);
    } finally {
      setLoading(false);
    }
  }, [beneficiaryId]);

  useEffect(() => {
    load();
  }, [load]);

  const expenseCount = useMemo(() => transactions.filter((t) => t.transaction_type === 'expense').length, [transactions]);
  const paymentCount = useMemo(() => transactions.filter((t) => t.transaction_type === 'payment').length, [transactions]);

  if (loading && !beneficiary) return <Spinner />;
  if (notFound || !beneficiary) {
    return (
      <>
        <PageHeader title="Bénéficiaire" backTo="/beneficiaries" />
        <CenterMessage title="Erreur" message="Bénéficiaire introuvable." />
      </>
    );
  }

  const isActive = Boolean(beneficiary.is_active);
  const canDelete = Number(beneficiary.balance || 0) === 0 && expenseCount === 0 && paymentCount === 0;

  async function handleEdit() {
    if (!editName.trim()) {
      dialog.show('Nom requis', 'Le nom du bénéficiaire est obligatoire.');
      return;
    }
    if (!selectedCat) {
      dialog.show('Catégorie requise', 'Choisissez ou créez une catégorie pour ce bénéficiaire.');
      return;
    }
    setSavingEdit(true);
    try {
      const body = { name: editName.trim(), phone: editPhone.trim(), address: editAddress.trim() };
      if (selectedCat.id) {
        body.category_id = selectedCat.id;
      } else {
        body.category_name = selectedCat.name;
        body.category_color = selectedCat.color;
        body.category_icon = selectedCat.icon;
      }
      await updateBeneficiary(beneficiaryId, body);
      setShowEditForm(false);
      load();
    } catch (e) {
      dialog.show('Erreur', e instanceof ApiError ? e.message : 'Modification impossible.');
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleToggleActive() {
    setSavingStatus(true);
    try {
      if (isActive) await deactivateBeneficiary(beneficiaryId);
      else await reactivateBeneficiary(beneficiaryId);
      setConfirm(null);
      await load();
    } catch (e) {
      setConfirm(null);
      dialog.show('Erreur', e instanceof ApiError ? e.message : 'Opération impossible.');
    } finally {
      setSavingStatus(false);
    }
  }

  async function handleDelete() {
    setSavingDelete(true);
    try {
      await deleteBeneficiary(beneficiaryId);
      setConfirm(null);
      navigate('/beneficiaries', { replace: true });
    } catch (e) {
      setConfirm(null);
      dialog.show('Erreur', e instanceof ApiError ? e.message : 'Suppression impossible.');
    } finally {
      setSavingDelete(false);
    }
  }

  return (
    <>
      <PageHeader title={beneficiary.name} subtitle="Fiche bénéficiaire" backTo="/beneficiaries" />

      <div className="grid gap-4 lg:grid-cols-[1fr_1.2fr] items-start">
        <div className="flex flex-col gap-3">
          <div className="bg-navy rounded-2xl p-5 text-white">
            <p className="text-xs text-white/70">Solde bénéficiaire</p>
            <p className="text-3xl font-bold mt-1 break-words">{formatGnf(beneficiary.balance)}</p>
            <p className="text-xs text-white/70 mt-1">
              {Number(beneficiary.balance) > 0 ? 'Vous devez encore payer' : 'Tout est réglé'}
            </p>
            <div className="flex flex-wrap gap-2 mt-3">
              <span
                className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                  isActive ? 'bg-success-bg text-success-text' : 'bg-neutral-bg text-neutral-text'
                }`}
              >
                {isActive ? 'Actif' : 'Archivé'}
              </span>
              {beneficiary.category ? (
                <span className="rounded-full bg-white/15 px-2.5 py-1 text-xs font-semibold">
                  {iconEmoji(beneficiary.category.icon)} {beneficiary.category.name}
                </span>
              ) : null}
            </div>
            {beneficiary.phone ? <p className="text-sm font-semibold mt-3">{beneficiary.phone}</p> : null}
            {beneficiary.address ? <p className="text-xs text-white/70 mt-1">{beneficiary.address}</p> : null}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <AppCard padding={14}>
              <p className="text-xl font-bold text-navy">{expenseCount}</p>
              <p className="text-xs text-muted">Dépenses</p>
            </AppCard>
            <AppCard padding={14}>
              <p className="text-xl font-bold text-navy">{paymentCount}</p>
              <p className="text-xs text-muted">Paiements</p>
            </AppCard>
          </div>

          <AppButton label="Modifier" icon={<span>✏️</span>} variant="ghost" onPress={() => setShowEditForm((v) => !v)} />
          <button
            type="button"
            onClick={() => setConfirm('status')}
            disabled={savingStatus}
            className={`w-full inline-flex items-center justify-center gap-2 rounded-xl border py-3 px-5 text-sm font-medium cursor-pointer disabled:opacity-50 ${
              isActive
                ? 'border-warning-border bg-warning-bg-soft text-warning-text-soft'
                : 'border-emerald bg-success-bg text-emerald'
            }`}
          >
            {isActive ? '🗄️' : '📤'} {savingStatus ? 'Mise à jour…' : isActive ? 'Archiver' : 'Désarchiver'}
          </button>
          <AppButton
            label={savingDelete ? 'Suppression…' : 'Supprimer'}
            icon={<span>🗑️</span>}
            variant={canDelete ? 'danger' : 'ghost'}
            disabled={!canDelete || savingDelete}
            onPress={() => setConfirm('delete')}
          />
          {!canDelete ? (
            <p className="text-xs text-muted text-center">
              Impossible de supprimer un bénéficiaire avec des transactions enregistrées.
            </p>
          ) : null}

          {showEditForm ? (
            <AppCard padding={16}>
              <p className="text-sm font-semibold text-navy mb-3">Modifier le bénéficiaire</p>
              <div className="flex flex-col gap-2.5">
                <input className={INPUT_CLASS} value={editName} onChange={(e) => setEditName(e.target.value)} placeholder="Nom" />
                <input className={INPUT_CLASS} value={editPhone} onChange={(e) => setEditPhone(e.target.value)} placeholder="Téléphone" inputMode="tel" />
                <textarea
                  className={`${INPUT_CLASS} resize-y`}
                  rows={2}
                  value={editAddress}
                  onChange={(e) => setEditAddress(e.target.value)}
                  placeholder="Adresse"
                />
                <Field label="Catégorie" required>
                  <CategorySelectButton selected={selectedCat} onOpen={() => setPickerOpen(true)} />
                </Field>
                <AppButton
                  label={savingEdit ? 'Enregistrement…' : 'Enregistrer'}
                  loading={savingEdit}
                  disabled={!editName.trim() || !selectedCat}
                  onPress={handleEdit}
                />
              </div>
            </AppCard>
          ) : null}
        </div>

        <div>
          <h2 className="text-base font-bold text-navy mb-3">Historique</h2>
          {!transactions.length ? (
            <CenterMessage
              title="Aucun historique"
              message="Les dépenses et paiements liés à ce bénéficiaire apparaîtront ici."
            />
          ) : (
            <div className="flex flex-col gap-2">
              {transactions.map((t) => (
                <TxnRow key={t.id} item={t} kind="beneficiary" />
              ))}
            </div>
          )}
        </div>
      </div>

      <BeneficiaryCategoryPicker
        visible={pickerOpen}
        selected={selectedCat}
        onSelect={setSelectedCat}
        onClose={() => setPickerOpen(false)}
      />
      <ConfirmModal
        visible={confirm === 'status'}
        title={isActive ? 'Archiver le bénéficiaire' : 'Désarchiver le bénéficiaire'}
        message={
          isActive
            ? 'Le bénéficiaire sera masqué des listes actives mais son historique restera conservé.'
            : 'Le bénéficiaire redeviendra disponible dans les listes actives.'
        }
        confirmText={isActive ? 'Archiver' : 'Désarchiver'}
        destructive={isActive}
        busy={savingStatus}
        onConfirm={handleToggleActive}
        onClose={() => setConfirm(null)}
      />
      <ConfirmModal
        visible={confirm === 'delete'}
        title="Supprimer le bénéficiaire"
        message="Cette action est irréversible. Le bénéficiaire sera définitivement supprimé."
        confirmText="Supprimer"
        destructive
        busy={savingDelete}
        onConfirm={handleDelete}
        onClose={() => setConfirm(null)}
      />
      {dialog.node}
    </>
  );
}

export function BeneficiaryDetailPage() {
  return <ModulePage wide>{() => <BeneficiaryDetail />}</ModulePage>;
}
