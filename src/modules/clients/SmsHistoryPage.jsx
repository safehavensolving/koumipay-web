/**
 * Historique des SMS envoyés (KOUMI PAI `SmsHistoryScreen`) : date,
 * destinataire, message, statut. Pages de 100 suivies via « Voir plus ».
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '../../api/client';
import { CenterMessage, ModulePage, PageHeader, Spinner } from '../../components/layout/ModulePage';
import { AppButton } from '../../components/ui';
import { API_PAGE_SIZE, listSmsMessages } from './api';
import { ListFooter } from './components';
import { extractPage, formatDateHour } from './helpers';

const STATUS_META = {
  sent: { label: 'Envoyé', className: 'bg-success-bg text-emerald', icon: '✓' },
  failed: { label: 'Échec', className: 'bg-danger-bg-soft text-danger', icon: '⚠' },
  insufficient: { label: 'Solde insuffisant', className: 'bg-warning-bg-soft text-warning-text-soft', icon: '✉' },
};

function SmsHistory() {
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [nextPage, setNextPage] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const loadingMoreRef = useRef(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const page = extractPage(await listSmsMessages({ page: 1, page_size: API_PAGE_SIZE }));
      setRows(page.results);
      setTotal(page.total);
      setNextPage(page.next ? 2 : null);
    } catch (e) {
      setRows([]);
      setNextPage(null);
      setError(e instanceof ApiError ? e.message : "Impossible de charger l'historique.");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadMore = useCallback(async () => {
    if (nextPage == null || loadingMoreRef.current) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const page = extractPage(await listSmsMessages({ page: nextPage, page_size: API_PAGE_SIZE }));
      setRows((prev) => {
        const known = new Set(prev.map((r) => String(r.id)));
        return [...prev, ...page.results.filter((r) => !known.has(String(r.id)))];
      });
      setNextPage(page.next ? nextPage + 1 : null);
    } catch {
      setNextPage(null);
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [nextPage]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="max-w-3xl mx-auto">
      <PageHeader
        title="Historique SMS"
        subtitle="Messages envoyés à vos clients"
        backTo="/sms/recharge"
        actions={<AppButton label="Rafraîchir" variant="ghost" size="sm" onPress={load} />}
      />
      {loading ? (
        <Spinner />
      ) : !rows.length ? (
        <CenterMessage title="💬" message={error || 'Aucun SMS envoyé pour le moment.'} />
      ) : (
        <div className="flex flex-col gap-2">
          {rows.map((item) => {
            const meta = STATUS_META[item.status] || STATUS_META.failed;
            return (
              <div key={item.id} className="bg-white border border-border rounded-2xl p-3.5 flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-navy truncate">
                    {item.recipient_name ? `${item.recipient_name} · ` : ''}
                    {item.phone}
                  </p>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold flex-shrink-0 ${meta.className}`}>
                    {meta.icon} {meta.label}
                  </span>
                </div>
                <p className="text-sm text-navy whitespace-pre-line break-words">{item.message}</p>
                <p className="text-xs text-muted">
                  {formatDateHour(item.created_at)} · {item.kind_label}
                  {item.error && item.status === 'failed' ? ` · ${item.error}` : ''}
                </p>
              </div>
            );
          })}
        </div>
      )}
      <ListFooter
        loading={loading}
        progress={null}
        hasMore={nextPage != null}
        loadingMore={loadingMore}
        remaining={Math.max(0, total - rows.length)}
        total={rows.length}
        onShowMore={loadMore}
        noun="SMS"
      />
    </div>
  );
}

export function SmsHistoryPage() {
  return <ModulePage>{() => <SmsHistory />}</ModulePage>;
}
