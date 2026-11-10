/**
 * Mon Wallet — portage de koumi-pay/src/features/wallet/WalletScreen.js.
 *
 * **Le wallet ne contient que les ventes en ligne KOUMI** (13 oct. 2026) :
 * l'argent que KOUMI a encaissé pour le vendeur. Une écriture par vente, au
 * net, sans ligne « Commission KOUMI » ; un clic déplie « Le client a payé X ·
 * Part KOUMI Y · Vous recevez Z » (métadonnées figées par le règlement).
 */
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ModulePage, PageHeader, Spinner } from '../../../components/layout/ModulePage';
import { AppButton } from '../../../components/ui';
import { formatGnf } from '../../../utils/money';
import { getWallet, getWalletTransactions, unwrap } from '../api';
import { ErrorBanner, SectionTitle } from '../components/shared';
import { TransactionRow } from '../components/walletRows';

function SummaryChip({ label, value, visible }) {
  return (
    <div className="flex-1 text-center">
      <p className="text-[11px] text-white/50 mb-0.5">{label}</p>
      <p className="text-sm font-semibold text-white">{visible ? formatGnf(Number(value || 0)) : '—'}</p>
    </div>
  );
}

function Wallet() {
  const navigate = useNavigate();
  const [wallet, setWallet] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [balanceVisible, setBalanceVisible] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [walletRes, txnRes] = await Promise.all([getWallet(), getWalletTransactions()]);
      setWallet(unwrap(walletRes));
      const txns = unwrap(txnRes);
      setTransactions(Array.isArray(txns) ? txns.slice(0, 30) : []);
    } catch (e) {
      setError(e?.message || 'Impossible de charger le wallet.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const balance = Number(wallet?.balance || 0);
  const pending = Number(wallet?.pending_balance || 0);

  return (
    <>
      <PageHeader
        title="Mon Wallet"
        subtitle="Ventes en ligne KOUMI"
        actions={
          <>
            <button
              type="button"
              onClick={() => setBalanceVisible((v) => !v)}
              className="size-9 rounded-xl bg-white border border-border flex items-center justify-center hover:bg-light-gray cursor-pointer"
              aria-label={balanceVisible ? 'Masquer les montants' : 'Afficher les montants'}
              title={balanceVisible ? 'Masquer les montants' : 'Afficher les montants'}
            >
              {balanceVisible ? '🙈' : '👁️'}
            </button>
            <button
              type="button"
              onClick={load}
              className="size-9 rounded-xl bg-white border border-border flex items-center justify-center hover:bg-light-gray cursor-pointer"
              aria-label="Actualiser"
              title="Actualiser"
            >
              ↻
            </button>
          </>
        }
      />

      {loading ? (
        <Spinner />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,380px)_1fr] items-start">
          <div className="flex flex-col gap-4">
            <div className="rounded-[22px] bg-navy p-5 sm:p-6">
              <p className="text-[13px] font-medium text-white/65">Solde disponible</p>
              <p className="text-3xl font-bold text-white mt-1.5 break-words">
                {balanceVisible ? formatGnf(balance) : '•••••• GNF'}
              </p>
              {pending > 0 ? (
                <p className="text-xs text-white/55 mt-2">🕒 {formatGnf(pending)} en attente de confirmation</p>
              ) : null}
              {/* Pas de pastille « Commissions » (13 oct. 2026). */}
              <div className="flex items-center border-t border-white/10 mt-5 pt-4">
                <SummaryChip label="Total gagné" value={wallet?.total_earned} visible={balanceVisible} />
                <span className="w-px h-8 bg-white/10" />
                <SummaryChip label="Retiré" value={wallet?.total_withdrawn} visible={balanceVisible} />
              </div>
            </div>

            <ErrorBanner message={error} />

            <div className="flex gap-2.5">
              <AppButton label="Demander un retrait" icon="🏦" className="flex-1" onPress={() => navigate('/wallet/retrait')} />
              <AppButton label="Historique" icon="🕘" variant="secondary" className="flex-1" onPress={() => navigate('/wallet/transactions')} />
            </div>
          </div>

          <div>
            <SectionTitle>Transactions récentes</SectionTitle>
            {transactions.length ? (
              <div className="flex flex-col gap-2">
                {transactions.map((item) => (
                  <TransactionRow key={item.id} item={item} />
                ))}
              </div>
            ) : (
              <div className="flex flex-col items-center gap-2.5 py-10 px-6 bg-white rounded-2xl border border-border text-center">
                <span className="text-4xl">⇄</span>
                <p className="text-[15px] font-semibold text-navy">Aucune transaction</p>
                <p className="text-sm text-muted max-w-sm">
                  Vos commandes KOUMI encaissées apparaîtront ici. Les ventes de la caisse restent dans votre comptabilité.
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}

export function WalletPage() {
  return <ModulePage wide>{() => <Wallet />}</ModulePage>;
}
