/**
 * Fiche client (KOUMI PAI `CustomerDetailScreen`) — solde, ventes / paiements,
 * contact (appel, WhatsApp, SMS décompté du solde SMS), modification,
 * suppression d'un client sans transaction, historique.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { AppButton, AppCard, ConfirmModal } from '../../components/ui';
import { CenterMessage, ModulePage, PageHeader, Spinner } from '../../components/layout/ModulePage';
import { formatGnf } from '../../utils/money';
import { normalizeGuineaPhone } from '../../utils/phone';
import {
  deleteCustomer,
  getCustomer,
  getCustomerTransactions,
  isSmsCreditsError,
  sendCustomerSms,
  updateCustomer,
} from './api';
import { CustomerCategoryPicker, INPUT_CLASS, SmsComposer, TxnRow } from './components';
import { useAlert, useSmsInsufficientAlert } from './useAlert';
import { unwrap, unwrapList } from './helpers';
import { useSmsAccount } from './useSmsAccount';

function ContactButton({ href, onClick, disabled, icon, label, color, external }) {
  const cls = `flex-1 flex flex-col items-center gap-1 rounded-2xl border border-border bg-white py-3 text-sm font-semibold ${
    disabled ? 'opacity-50 cursor-not-allowed text-muted' : 'hover:bg-light-gray cursor-pointer'
  }`;
  const content = (
    <>
      <span className="text-xl">{icon}</span>
      <span style={disabled ? undefined : { color }}>{label}</span>
    </>
  );
  if (href && !disabled) {
    return (
      <a href={href} className={cls} target={external ? '_blank' : undefined} rel={external ? 'noreferrer' : undefined}>
        {content}
      </a>
    );
  }
  return (
    <button type="button" className={cls} onClick={disabled ? undefined : onClick} disabled={disabled}>
      {content}
    </button>
  );
}

function CustomerDetail({ shop }) {
  const { customerId } = useParams();
  const navigate = useNavigate();
  const dialog = useAlert();
  const showSmsInsufficient = useSmsInsufficientAlert(dialog.show);
  const { account: smsAccount, refresh: refreshSmsAccount } = useSmsAccount();
  const smsEmpty = Boolean(smsAccount) && Number(smsAccount?.balance ?? 0) <= 0;

  const [customer, setCustomer] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [showEditForm, setShowEditForm] = useState(false);
  const [showSmsForm, setShowSmsForm] = useState(false);
  const [smsMessage, setSmsMessage] = useState('');
  const [sendingSms, setSendingSms] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [showCategoryPicker, setShowCategoryPicker] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [customerJson, txJson] = await Promise.all([getCustomer(customerId), getCustomerTransactions(customerId)]);
      const next = unwrap(customerJson);
      setCustomer(next);
      setTransactions(unwrapList(txJson));
      setEditName(next.name || '');
      setEditPhone(next.phone || '');
      setEditEmail(next.email || '');
      setEditAddress(next.address || '');
      setEditCategory(next.category || '');
      setNotFound(false);
    } catch {
      setNotFound(true);
    } finally {
      setLoading(false);
    }
  }, [customerId]);

  useEffect(() => {
    load();
  }, [load]);

  const saleCount = useMemo(() => transactions.filter((t) => t.transaction_type === 'sale').length, [transactions]);
  const paymentCount = useMemo(() => transactions.filter((t) => t.transaction_type === 'payment').length, [transactions]);

  if (loading && !customer) return <Spinner />;
  if (notFound || !customer) {
    return (
      <>
        <PageHeader title="Client" backTo="/customers" />
        <CenterMessage title="Erreur" message="Client introuvable." />
      </>
    );
  }

  const balancePositive = Number(customer.balance || 0) > 0;
  const canDelete = Number(customer.balance || 0) === 0 && saleCount === 0 && paymentCount === 0;
  const phoneE164 = customer.phone ? normalizeGuineaPhone(customer.phone) : '';

  async function handleEdit() {
    if (!editName.trim()) {
      dialog.show('Nom requis', 'Le nom du client est obligatoire.');
      return;
    }
    setSavingEdit(true);
    try {
      await updateCustomer(customerId, {
        name: editName.trim(),
        phone: editPhone.trim(),
        email: editEmail.trim(),
        address: editAddress.trim(),
        category: editCategory.trim(),
      });
      setShowEditForm(false);
      load();
    } catch (e) {
      dialog.show('Erreur', e instanceof ApiError ? e.message : 'Modification impossible.');
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleSendSms() {
    if (!smsMessage.trim()) {
      dialog.show('Message vide', "Saisissez un message avant d'envoyer.");
      return;
    }
    setSendingSms(true);
    try {
      const data = unwrap(await sendCustomerSms(customerId, smsMessage.trim()));
      setShowSmsForm(false);
      setSmsMessage('');
      refreshSmsAccount();
      const balanceMsg = data?.sms_balance != null ? `\nSolde restant : ${data.sms_balance} SMS.` : '';
      dialog.show('SMS envoyé', `Le message a été envoyé à ${customer.name}.${balanceMsg}`);
    } catch (e) {
      if (isSmsCreditsError(e)) {
        refreshSmsAccount();
        showSmsInsufficient();
        return;
      }
      dialog.show('Erreur', e instanceof ApiError ? e.message : "Impossible d'envoyer le SMS.");
    } finally {
      setSendingSms(false);
    }
  }

  async function handleDelete() {
    setDeleting(true);
    try {
      await deleteCustomer(customerId);
      setConfirmDelete(false);
      navigate('/customers', { replace: true });
    } catch (e) {
      setConfirmDelete(false);
      dialog.show('Suppression impossible', e instanceof ApiError ? e.message : 'Erreur réseau.');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <PageHeader title={customer.name} subtitle="Fiche client" backTo="/customers" />

      <div className="grid gap-4 lg:grid-cols-[1fr_1.2fr] items-start">
        <div className="flex flex-col gap-3">
          <div className="bg-navy rounded-2xl p-5 text-white">
            <p className="text-xs text-white/70">Solde client</p>
            <p className={`text-3xl font-bold mt-1 break-words ${balancePositive ? 'text-[#FCA5A5]' : 'text-[#A7F3D0]'}`}>
              {formatGnf(customer.balance)}
            </p>
            <p className="text-xs text-white/70 mt-1">
              {balancePositive ? "Le client doit encore de l'argent" : 'Client à jour'}
            </p>
            {customer.category ? (
              <span className="inline-block mt-3 rounded-full bg-white/15 px-2.5 py-1 text-xs font-semibold">
                {customer.category}
              </span>
            ) : null}
            {customer.phone ? <p className="text-sm font-semibold mt-3">{customer.phone}</p> : null}
            {customer.email ? <p className="text-xs text-white/70 mt-1 break-all">{customer.email}</p> : null}
            {customer.address ? <p className="text-xs text-white/70 mt-1">{customer.address}</p> : null}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <AppCard padding={14}>
              <p className="text-xl font-bold text-navy">{saleCount}</p>
              <p className="text-xs text-muted">Ventes</p>
            </AppCard>
            <AppCard padding={14}>
              <p className="text-xl font-bold text-navy">{paymentCount}</p>
              <p className="text-xs text-muted">Paiements</p>
            </AppCard>
          </div>

          <div className="flex gap-2">
            <ContactButton
              href={phoneE164 ? `tel:${phoneE164}` : undefined}
              disabled={!customer.phone}
              icon="📞"
              label="Appeler"
              color="#16a34a"
            />
            <ContactButton
              href={
                phoneE164
                  ? `https://wa.me/${phoneE164.replace('+', '')}?text=${encodeURIComponent(`Bonjour ${customer.name}`)}`
                  : undefined
              }
              external
              disabled={!customer.phone}
              icon="🟢"
              label="WhatsApp"
              color="#25D366"
            />
            <ContactButton
              onClick={() => setShowSmsForm((v) => !v)}
              disabled={!customer.phone}
              icon="💬"
              label="SMS"
              color="#7C3AED"
            />
          </div>
          {!customer.phone ? (
            <p className="text-xs text-muted text-center">Aucun numéro enregistré — ajoutez-en un via Modifier.</p>
          ) : null}

          {showSmsForm ? (
            <AppCard padding={16}>
              <p className="text-sm font-semibold text-navy mb-3">Envoyer un message SMS</p>
              <SmsComposer
                shopName={shop.name}
                value={smsMessage}
                onChange={setSmsMessage}
                placeholder={`Bonjour ${customer.name}, votre solde…`}
                autoFocus
              />
              <AppButton
                label={smsEmpty ? 'Solde insuffisant — Recharger' : sendingSms ? 'Envoi…' : 'Envoyer'}
                icon={<span>📤</span>}
                className="w-full mt-2"
                loading={sendingSms}
                disabled={smsEmpty}
                onPress={handleSendSms}
              />
              {smsEmpty ? (
                <Link to="/sms/recharge" className="block text-center text-sm font-semibold text-emerald mt-2">
                  Recharger
                </Link>
              ) : null}
            </AppCard>
          ) : null}

          <div className="grid grid-cols-2 gap-2">
            <AppButton label="Voir factures" icon={<span>📄</span>} variant="ghost" className="col-span-2" onPress={() => navigate('/facturation')} />
            <AppButton label="Modifier" icon={<span>✏️</span>} variant="ghost" onPress={() => setShowEditForm((v) => !v)} />
            <AppButton
              label={deleting ? 'Suppression…' : 'Supprimer'}
              icon={<span>🗑️</span>}
              variant={canDelete ? 'danger' : 'ghost'}
              disabled={!canDelete || deleting}
              onPress={() => setConfirmDelete(true)}
            />
          </div>
          {!canDelete ? (
            <p className="text-xs text-muted text-center">Impossible de supprimer un client avec des transactions enregistrées.</p>
          ) : null}

          {showEditForm ? (
            <AppCard padding={16}>
              <p className="text-sm font-semibold text-navy mb-3">Modifier le client</p>
              <div className="flex flex-col gap-2.5">
                <input className={INPUT_CLASS} value={editName} onChange={(e) => setEditName(e.target.value)} placeholder="Nom du client" />
                <input className={INPUT_CLASS} value={editPhone} onChange={(e) => setEditPhone(e.target.value)} placeholder="Téléphone" inputMode="tel" />
                <input className={INPUT_CLASS} type="email" value={editEmail} onChange={(e) => setEditEmail(e.target.value)} placeholder="Email" />
                <textarea
                  className={`${INPUT_CLASS} resize-y`}
                  rows={2}
                  value={editAddress}
                  onChange={(e) => setEditAddress(e.target.value)}
                  placeholder="Adresse"
                />
                <button
                  type="button"
                  onClick={() => setShowCategoryPicker(true)}
                  className={`${INPUT_CLASS} flex items-center justify-between text-left cursor-pointer ${editCategory ? '' : 'text-muted'}`}
                >
                  {editCategory || 'Choisir une catégorie…'}
                  <span className="text-muted">▾</span>
                </button>
                <AppButton label={savingEdit ? 'Enregistrement…' : 'Enregistrer'} loading={savingEdit} onPress={handleEdit} />
              </div>
            </AppCard>
          ) : null}
        </div>

        <div>
          <h2 className="text-base font-bold text-navy mb-3">Historique</h2>
          {!transactions.length ? (
            <CenterMessage title="Aucun historique" message="Les ventes et paiements liés à ce client apparaîtront ici." />
          ) : (
            <div className="flex flex-col gap-2">
              {transactions.map((t) => (
                <TxnRow key={t.id} item={t} kind="customer" />
              ))}
            </div>
          )}
        </div>
      </div>

      <CustomerCategoryPicker
        visible={showCategoryPicker}
        selected={editCategory}
        onSelect={setEditCategory}
        onClose={() => setShowCategoryPicker(false)}
      />
      <ConfirmModal
        visible={confirmDelete}
        title="Supprimer le client"
        message="Cette action est irréversible. Le client sera définitivement supprimé."
        confirmText="Supprimer"
        destructive
        busy={deleting}
        onConfirm={handleDelete}
        onClose={() => setConfirmDelete(false)}
      />
      {dialog.node}
    </>
  );
}

export function CustomerDetailPage() {
  return <ModulePage wide>{(shop) => <CustomerDetail shop={shop} />}</ModulePage>;
}
