/**
 * Détail d'une dépense — copie de koumi-pay/src/screens/PartnerExpenseDetailScreen.js :
 * payer (total ou acompte), marquer livrée (augmente le stock), annuler.
 */
import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { CenterMessage, PageHeader, Spinner } from '../../components/layout/ModulePage';
import { AppButton, AppToast, ConfirmModal, useToast } from '../../components/ui';
import { formatGnf } from '../../utils/money';
import { cancelExpense, deliverExpense, getExpense, payExpense } from './api';
import { CategoryBadge, INPUT, SectionCard, StatusPill } from './components';
import { DELIVERY_META, PAYMENT_META, PAYMENT_METHODS, fmtDateTime, normalizeExpensePayment, sanitizeDecimal, tint, toDecimalString } from './expenseUtils';

function buildExpenseImpact(expense) {
  const isStock = expense?.expense_type === 'stock';
  const paymentStatus = normalizeExpensePayment(expense).state;
  if (!isStock) {
    return [
      "Cette dépense n'impacte pas le stock.",
      paymentStatus === 'paid' ? "La sortie d'argent est soldée." : "Le solde fournisseur reste ouvert jusqu'au paiement complet.",
    ];
  }
  if (expense?.delivery_status === 'delivered') {
    return [
      'Le stock a été augmenté pour les lignes livrées.',
      paymentStatus === 'paid' ? 'La dépense est entièrement soldée.' : 'Le stock est déjà entré, mais la dette fournisseur reste active.',
    ];
  }
  return [
    "Le stock n'a pas encore été augmenté.",
    paymentStatus === 'paid' ? 'La dépense est payée, en attente de livraison.' : 'La dépense est enregistrée, ni stock ni trésorerie soldée.',
  ];
}

function resolveExpenseStageLabel(expense) {
  if (expense?.is_cancelled) return 'annulée';
  const paymentState = normalizeExpensePayment(expense).state;
  const delivered = expense?.delivery_status === 'delivered';
  if (expense?.expense_type === 'stock') {
    if (paymentState === 'paid' && delivered) return 'soldée';
    if (paymentState === 'paid' && !delivered) return 'payée, en attente de livraison';
    if (paymentState === 'partial' && delivered) return 'livrée avec acompte';
    if (paymentState === 'partial' && !delivered) return 'acompte en attente de livraison';
    if (delivered) return 'livrée, dette ouverte';
    return 'en cours';
  }
  if (paymentState === 'paid') return 'soldée';
  if (paymentState === 'partial') return 'partiellement payée';
  return 'en cours';
}

function InfoRow({ label, value, valueColor }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2.5 border-b border-border last:border-b-0">
      <span className="text-sm text-muted">{label}</span>
      <span className="text-sm font-semibold text-right" style={{ color: valueColor || '#0D1B2A' }}>
        {value}
      </span>
    </div>
  );
}

function ExpenseDetail({ expenseId }) {
  const { toast, showToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [exp, setExp] = useState(null);
  const [payAmt, setPayAmt] = useState('');
  const [payMethod, setPayMethod] = useState('cash');
  const [busy, setBusy] = useState(false);
  const [showPayForm, setShowPayForm] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);

  const load = useCallback(async () => {
    if (!expenseId) {
      setError('Dépense introuvable.');
      setLoading(false);
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const json = await getExpense(expenseId);
      const data = json?.data ?? json;
      setExp(data);
      const remaining = normalizeExpensePayment(data).remaining;
      setPayAmt(remaining > 0 ? String(remaining) : '');
    } catch (e) {
      setError(e?.message || 'Chargement impossible.');
    } finally {
      setLoading(false);
    }
  }, [expenseId]);

  useEffect(() => {
    load();
  }, [load]);

  async function handlePay() {
    const amount = parseFloat(String(payAmt).replace(',', '.'));
    if (!amount || amount <= 0) {
      showToast({ message: 'Entrez un montant positif.', type: 'error' });
      return;
    }
    setBusy(true);
    try {
      await payExpense(expenseId, { amount: toDecimalString(amount), method: payMethod || 'cash', reference: '' });
      await load();
      setShowPayForm(false);
      showToast({ message: 'Paiement enregistré — le solde de la dépense a été mis à jour.', type: 'success' });
    } catch (e) {
      showToast({ message: e?.message || 'Erreur réseau.', type: 'error' });
    } finally {
      setBusy(false);
    }
  }

  async function handleDeliver() {
    setBusy(true);
    try {
      await deliverExpense(expenseId, { reason: 'Livraison mobile' });
      await load();
      showToast({ message: 'Livraison enregistrée — le stock a été mis à jour.', type: 'success' });
    } catch (e) {
      showToast({ message: e?.message || 'Erreur réseau.', type: 'error' });
    } finally {
      setBusy(false);
    }
  }

  async function handleCancel() {
    setBusy(true);
    try {
      await cancelExpense(expenseId, { reason: 'Annulation mobile' });
      setConfirmCancel(false);
      await load();
      showToast({ message: 'La dépense a été annulée proprement.', type: 'success' });
    } catch (e) {
      showToast({ message: e?.message || 'Erreur réseau.', type: 'error' });
    } finally {
      setBusy(false);
    }
  }

  if (loading && !exp) {
    return (
      <>
        <PageHeader title="Détail dépense" backTo="/expenses" />
        <Spinner />
      </>
    );
  }
  if (error && !exp) {
    return (
      <>
        <PageHeader title="Détail dépense" backTo="/expenses" />
        <CenterMessage
          message={error}
          action={
            <button type="button" onClick={load} className="text-sm font-semibold text-emerald cursor-pointer">
              Réessayer
            </button>
          }
        />
      </>
    );
  }
  if (!exp) return null;

  const cancelled = Boolean(exp.is_cancelled);
  const isStock = exp.expense_type === 'stock';
  const payment = normalizeExpensePayment(exp);
  const { total: totalAmount, paid: paidAmount, remaining } = payment;
  const paymentMeta = PAYMENT_META[payment.state] || PAYMENT_META.unpaid;
  const deliveryMeta = DELIVERY_META[exp.delivery_status] || DELIVERY_META.not_applicable;
  const method = exp.payment_method ? PAYMENT_METHODS.find((m) => m.key === exp.payment_method) : null;
  const isAntidated = exp.expense_date && exp.expense_date !== exp.created_at?.split('T')[0];

  return (
    <>
      <PageHeader
        title="Détail dépense"
        subtitle={exp.supplier_name || 'Sans fournisseur'}
        backTo="/expenses"
        actions={<AppButton label="↻ Actualiser" variant="ghost" size="sm" onPress={load} disabled={busy} />}
      />

      <div className="grid lg:grid-cols-2 gap-4 items-start">
        <div className="flex flex-col gap-4 min-w-0">
          <div className="bg-navy text-white rounded-2xl p-5">
            <div className="flex items-center gap-3">
              <span className="size-10 rounded-xl bg-white/15 flex items-center justify-center text-lg" aria-hidden>
                {isStock ? '📦' : '💸'}
              </span>
              <div className="min-w-0">
                <p className="font-semibold truncate">{exp.supplier_name || 'Dépense sans fournisseur'}</p>
                <p className="text-xs text-white/70">
                  {fmtDateTime(exp.expense_date || exp.created_at)}
                  {isAntidated ? <span className="text-[#FBBF24]"> · antidatée</span> : null}
                </p>
              </div>
            </div>
            <p className="text-3xl font-bold mt-4">{formatGnf(totalAmount)}</p>
            <p className="text-sm text-white/70">
              {isStock ? 'Achat de marchandises' : 'Charge diverse'} · {resolveExpenseStageLabel(exp)}
            </p>
            <div className="flex flex-wrap gap-1.5 mt-3">
              <StatusPill meta={paymentMeta} />
              <StatusPill meta={deliveryMeta} />
              <CategoryBadge category={exp.expense_category} />
              {method ? <StatusPill meta={{ label: `${method.icon} ${method.label}`, color: method.color, bg: '#FFFFFF' }} /> : null}
            </div>
            <div className="grid grid-cols-2 gap-2 mt-4">
              <div className="rounded-xl bg-white/10 p-3">
                <p className="text-xs text-white/70">Payé</p>
                <p className="font-bold text-success-bright">{formatGnf(paidAmount)}</p>
              </div>
              <div className="rounded-xl bg-white/10 p-3">
                <p className="text-xs text-white/70">Reste</p>
                <p className="font-bold" style={{ color: remaining > 0 ? '#F59E0B' : '#FFFFFF' }}>
                  {formatGnf(remaining)}
                </p>
              </div>
            </div>
          </div>

          <SectionCard title="Récapitulatif financier" icon="🧮">
            <InfoRow label="Montant total" value={formatGnf(totalAmount)} />
            <InfoRow label="Montant payé" value={formatGnf(paidAmount)} valueColor="#16A34A" />
            <InfoRow label="Reste à payer" value={formatGnf(remaining)} valueColor={remaining > 0 ? '#D97706' : '#16A34A'} />
          </SectionCard>

          <SectionCard title="Articles / lignes" icon="☰">
            <ul className="divide-y divide-border">
              {(exp.items || []).map((item, index) => (
                <li key={item.id || index} className="flex items-start gap-3 py-2.5">
                  <span className="size-7 rounded-lg bg-success-bg flex items-center justify-center text-xs flex-shrink-0" aria-hidden>
                    {isStock ? '📦' : '💸'}
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-navy">{item.designation || 'Ligne'}</p>
                    <p className="text-xs text-muted">
                      {Number(item.quantity || 0)} × {formatGnf(Number(item.unit_cost || 0))}
                    </p>
                    {isStock ? <p className="text-xs text-muted">Stock appliqué: {Number(item.stock_applied_quantity || 0)}</p> : null}
                  </div>
                  <span className="text-sm font-semibold text-navy whitespace-nowrap">{formatGnf(Number(item.total_cost || 0))}</span>
                </li>
              ))}
            </ul>
          </SectionCard>

          <SectionCard title="Impact métier" icon="💼">
            <ul className="flex flex-col gap-2">
              {buildExpenseImpact(exp).map((line) => (
                <li key={line} className="flex items-start gap-2 text-sm text-navy">
                  <span className="text-emerald" aria-hidden>
                    ✓
                  </span>
                  {line}
                </li>
              ))}
            </ul>
          </SectionCard>
        </div>

        <div className="flex flex-col gap-4 min-w-0">
          {!cancelled && remaining > 0 && payment.state !== 'paid' ? (
            <SectionCard title="Ajouter un paiement" icon="💵">
              {!showPayForm ? (
                <AppButton label="Encaisser un paiement" className="w-full" onPress={() => setShowPayForm(true)} />
              ) : (
                <div className="flex flex-col gap-3">
                  <label className="block">
                    <span className="block text-xs font-semibold text-navy mb-1.5">Montant à enregistrer (GNF)</span>
                    <input
                      className={INPUT}
                      inputMode="decimal"
                      value={payAmt}
                      onChange={(e) => setPayAmt(sanitizeDecimal(e.target.value))}
                      placeholder={String(remaining)}
                    />
                  </label>
                  <div>
                    <p className="text-xs font-semibold text-navy mb-1.5">Moyen de paiement</p>
                    <div className="grid grid-cols-2 gap-2">
                      {PAYMENT_METHODS.map((m) => {
                        const active = payMethod === m.key;
                        return (
                          <button
                            key={m.key}
                            type="button"
                            onClick={() => setPayMethod(m.key)}
                            className="rounded-xl border px-2 py-2.5 text-xs font-medium flex items-center gap-2 cursor-pointer"
                            style={active ? { borderColor: m.color, backgroundColor: tint(m.color, '18'), color: m.color } : { borderColor: 'var(--color-border)', color: '#64748B' }}
                          >
                            <span aria-hidden>{m.icon}</span>
                            {m.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <AppButton label="Fermer" variant="ghost" className="flex-1" onPress={() => setShowPayForm(false)} />
                    <AppButton label={busy ? 'Envoi…' : 'Valider le paiement'} className="flex-1" loading={busy} onPress={handlePay} />
                  </div>
                </div>
              )}
            </SectionCard>
          ) : null}

          {!cancelled && isStock && exp.delivery_status !== 'delivered' ? (
            <SectionCard title="Livraison stock" icon="🚚">
              <p className="text-sm text-muted mb-3">
                Quand la marchandise arrive réellement, marquez-la livrée pour augmenter le stock automatiquement.
              </p>
              <AppButton label={busy ? 'Traitement…' : 'Marquer livrée'} className="w-full" loading={busy} onPress={handleDeliver} />
            </SectionCard>
          ) : null}

          {(exp.payments || []).length > 0 ? (
            <SectionCard title="Historique des paiements" icon="🕘">
              {exp.payments.map((p, i) => {
                const pm = PAYMENT_METHODS.find((m) => m.key === p.method);
                return (
                  <div key={p.id || i} className="flex items-center justify-between gap-3 py-2.5 border-b border-border last:border-b-0">
                    <div>
                      <p className="text-sm text-muted">{fmtDateTime(p.created_at)}</p>
                      {pm ? (
                        <p className="text-[11px]" style={{ color: pm.color }}>
                          {pm.label}
                        </p>
                      ) : null}
                    </div>
                    <span className="text-sm font-semibold text-emerald">+ {formatGnf(Number(p.amount))}</span>
                  </div>
                );
              })}
            </SectionCard>
          ) : null}

          <SectionCard title="Informations dépense" icon="ⓘ">
            <InfoRow label="Type" value={isStock ? 'Stock' : 'Divers'} />
            {exp.expense_category ? <InfoRow label="Catégorie" value={exp.expense_category.name} valueColor={exp.expense_category.color} /> : null}
            <InfoRow label="Paiement" value={paymentMeta.label} />
            {exp.payment_method ? <InfoRow label="Moyen de paiement" value={method?.label || exp.payment_method} /> : null}
            <InfoRow label="Livraison" value={deliveryMeta.label} />
            <InfoRow label="Fournisseur" value={exp.supplier_name || '—'} />
            {exp.expense_date ? <InfoRow label="Date de la dépense" value={fmtDateTime(exp.expense_date)} /> : null}
            <InfoRow label="Créée le" value={fmtDateTime(exp.created_at)} />
          </SectionCard>

          {!cancelled ? (
            <button
              type="button"
              onClick={() => setConfirmCancel(true)}
              disabled={busy}
              className="w-full rounded-xl border border-danger text-danger font-semibold py-3 text-sm hover:bg-danger-bg-soft cursor-pointer disabled:opacity-50"
            >
              ⊗ Annuler la dépense
            </button>
          ) : (
            <p className="rounded-xl bg-danger-bg text-danger text-sm font-semibold text-center py-3">⊘ Cette dépense a été annulée.</p>
          )}
        </div>
      </div>

      <ConfirmModal
        visible={confirmCancel}
        title="Annuler cette dépense ?"
        message="Cette action remettra le stock livré en arrière si nécessaire et réinitialisera le paiement."
        confirmText="Confirmer l'annulation"
        destructive
        busy={busy}
        onConfirm={handleCancel}
        onClose={() => setConfirmCancel(false)}
      />
      <AppToast {...toast} />
    </>
  );
}

export function ExpenseDetailScreen() {
  const { expenseId } = useParams();
  return <ExpenseDetail key={expenseId} expenseId={expenseId} />;
}
