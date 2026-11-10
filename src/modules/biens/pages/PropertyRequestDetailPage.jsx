/**
 * Détail d'une demande — visite, réservation ou location (koumi-pay
 * PropertyRequestDetailScreen). Montants et nuits/jours calculés par le serveur.
 * Paiement en ligne : le vendeur constate (payé le …, référence, remboursement
 * demandé — traité par KOUMI, jamais automatique).
 */
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AppButton, AppToast, useToast } from '../../../components/ui';
import { PageHeader, Spinner } from '../../../components/layout/ModulePage';
import { BiensPage } from '../BiensPage';
import { getPropertyRequest, updateRequestStatus } from '../api';
import { REQUEST_STATUS_TONES, errorMessage, formatAmount, formatDay, modulePaths } from '../constants';
import { ErrorState, InfoRow, Section, Tag } from '../components/Common';

/** Transitions permises côté vendeur — le serveur revalide systématiquement. */
const NEXT_STATUSES = {
  pending: [
    { key: 'confirmed', label: 'Confirmer', icon: '✓' },
    { key: 'refused', label: 'Refuser', icon: '✕' },
  ],
  confirmed: [
    { key: 'in_progress', label: 'Démarrer', icon: '▶' },
    { key: 'completed', label: 'Terminer', icon: '✓✓' },
    { key: 'cancelled', label: 'Annuler', icon: '⦸' },
  ],
  in_progress: [
    { key: 'completed', label: 'Terminer', icon: '✓✓' },
    { key: 'cancelled', label: 'Annuler', icon: '⦸' },
  ],
};

function RequestDetail({ requestId, variant }) {
  const P = modulePaths(variant);
  const { toast, showToast } = useToast();
  const [item, setItem] = useState(null);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await getPropertyRequest(requestId);
      setItem(res?.data ?? res);
    } catch (e) {
      setError(errorMessage(e, 'Impossible de charger cette demande.'));
    } finally {
      setLoading(false);
    }
  }, [requestId]);

  useEffect(() => {
    load();
  }, [load]);

  async function changeStatus(status) {
    if (updating) return;
    setUpdating(status);
    try {
      const res = await updateRequestStatus(requestId, status);
      setItem(res?.data ?? res);
    } catch (e) {
      showToast({ message: errorMessage(e, 'Transition refusée.'), type: 'error', duration: 5000 });
    } finally {
      setUpdating('');
    }
  }

  if (loading && !item) {
    return (
      <>
        <PageHeader title="Demande" backTo={P.requests} />
        <Spinner />
      </>
    );
  }
  if (error || !item) {
    return (
      <>
        <PageHeader title="Demande" backTo={P.requests} />
        <ErrorState message={error || 'Demande introuvable.'} onRetry={load} />
      </>
    );
  }

  const actions = NEXT_STATUSES[item.status] || [];
  const hasPeriod = item.start_date && item.end_date;
  const phoneDigits = String(item.customer_phone || '').replace(/[^0-9]/g, '');

  return (
    <div className="max-w-3xl mx-auto">
      <PageHeader title={item.reference || 'Demande'} subtitle={item.type_label} backTo={P.requests} />

      <div className="flex flex-col gap-4">
        {item.comment ? (
          <div className="flex gap-3 bg-warning-bg-soft border border-warning-border rounded-2xl p-4">
            <span aria-hidden>💬</span>
            <div>
              <p className="text-xs font-semibold text-warning-text-soft">Commentaire du client</p>
              <p className="text-sm text-navy mt-0.5 whitespace-pre-line">{item.comment}</p>
            </div>
          </div>
        ) : null}

        <div className="grid gap-4 md:grid-cols-2">
          <Section title="Client">
            <InfoRow label="Nom" value={item.customer_name} />
            <InfoRow label="Téléphone" value={item.customer_phone} />
            {item.customer_phone ? (
              <div className="flex gap-2 mt-3">
                <a href={`tel:${item.customer_phone}`} className="flex-1 text-center px-3 py-2.5 rounded-xl bg-navy text-white text-sm font-medium">
                  📞 Appeler
                </a>
                <a
                  href={`https://wa.me/${phoneDigits}`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex-1 text-center px-3 py-2.5 rounded-xl bg-[#25D366] text-white text-sm font-medium"
                >
                  WhatsApp
                </a>
              </div>
            ) : null}
          </Section>

          <Section title={variant === 'hotel' ? 'Chambre concernée' : 'Bien concerné'}>
            <InfoRow label="Titre" value={item.property_title} />
            {item.property_id ? (
              <Link to={P.detail(item.property_id)} className="inline-flex items-center gap-1 text-sm text-emerald font-medium mt-2">
                {variant === 'hotel' ? 'Voir la chambre' : 'Voir le bien'} ›
              </Link>
            ) : null}
          </Section>
        </div>

        <Section title="Dates et montant" hint="Montants calculés par le serveur.">
          {hasPeriod ? (
            <>
              <InfoRow label="Début" value={formatDay(item.start_date)} />
              <InfoRow label="Fin" value={formatDay(item.end_date)} />
              <InfoRow label="Durée" value={`${item.units_count} unité${item.units_count > 1 ? 's' : ''}`} />
              <InfoRow label="Prix unitaire" value={formatAmount(item.unit_price_snapshot, item.currency_snapshot)} />
              <InfoRow label="Total" value={formatAmount(item.total_amount, item.currency_snapshot)} />
            </>
          ) : (
            <InfoRow label="Date souhaitée" value={formatDay(item.visit_date)} />
          )}
          <InfoRow label="Paiement" value={item.is_paid ? `Payé en ligne${item.paid_at ? ` le ${formatDay(item.paid_at)}` : ''}` : 'En attente'} />
          {item.payment_reference ? <InfoRow label="Référence" value={item.payment_reference} /> : null}
          {item.refund_requested_at ? (
            <InfoRow label="Remboursement" value={`Demandé le ${formatDay(item.refund_requested_at)} — traité par KOUMI`} />
          ) : null}
        </Section>

        <Section title="Statut">
          <div className="flex justify-between gap-4 py-2 text-sm">
            <span className="text-muted">État</span>
            <Tag className={REQUEST_STATUS_TONES[item.status]}>{item.status_label}</Tag>
          </div>
          <InfoRow label="Confirmée le" value={formatDay(item.confirmed_at)} />
          <InfoRow label="Terminée le" value={formatDay(item.completed_at)} />
          {item.internal_note ? <InfoRow label="Note interne" value={item.internal_note} /> : null}
        </Section>

        {actions.length ? (
          <div className="flex flex-wrap gap-2">
            {actions.map((action) => (
              <AppButton
                key={action.key}
                className="flex-1 min-w-32"
                variant={action.key === 'refused' || action.key === 'cancelled' ? 'danger' : 'primary'}
                label={action.label}
                icon={<span>{action.icon}</span>}
                loading={updating === action.key}
                disabled={Boolean(updating)}
                onPress={() => changeStatus(action.key)}
              />
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted text-center py-2">Cette demande est clôturée.</p>
        )}
      </div>
      <AppToast {...toast} />
    </div>
  );
}

export function PropertyRequestDetailPage({ variant = 'biens' }) {
  const { requestId } = useParams();
  return <BiensPage variant={variant}>{() => <RequestDetail requestId={requestId} variant={variant} />}</BiensPage>;
}
