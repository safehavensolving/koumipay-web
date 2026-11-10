/**
 * Historique du wallet — portage de WalletTransactionsScreen (mobile).
 * Plus de filtre « Commissions » (13 oct. 2026). Le serveur renvoie les 100
 * dernières écritures, sans pagination.
 */
import { useCallback, useEffect, useState } from 'react';
import { CenterMessage, Chip, ModulePage, PageHeader, Spinner } from '../../../components/layout/ModulePage';
import { getWalletTransactions, unwrap } from '../api';
import { TransactionRow } from '../components/walletRows';

const TYPE_FILTERS = [
  { value: '', label: 'Toutes' },
  { value: 'credit', label: 'Crédits' },
  { value: 'debit', label: 'Débits' },
  { value: 'withdrawal', label: 'Retraits' },
];

function Transactions() {
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const txns = unwrap(await getWalletTransactions());
      setTransactions(Array.isArray(txns) ? txns : []);
    } catch (e) {
      setError(e?.message || 'Erreur de chargement.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = filter ? transactions.filter((t) => t.transaction_type === filter) : transactions;

  return (
    <>
      <PageHeader title="Transactions" subtitle="Mon Wallet" backTo="/wallet" />
      <div className="flex flex-wrap gap-2 mb-4">
        {TYPE_FILTERS.map((f) => (
          <Chip key={f.value || 'all'} active={filter === f.value} onClick={() => setFilter(f.value)}>
            {f.label}
          </Chip>
        ))}
      </div>
      {loading ? (
        <Spinner />
      ) : error ? (
        <CenterMessage
          title="Connexion impossible"
          message={error}
          action={
            <button type="button" onClick={load} className="text-sm font-semibold text-emerald cursor-pointer">
              Réessayer
            </button>
          }
        />
      ) : !filtered.length ? (
        <CenterMessage title="Aucune transaction" />
      ) : (
        <div className="flex flex-col gap-2">
          {filtered.map((item) => (
            <TransactionRow key={item.id} item={item} history />
          ))}
        </div>
      )}
    </>
  );
}

export function WalletTransactionsPage() {
  return <ModulePage>{() => <Transactions />}</ModulePage>;
}
