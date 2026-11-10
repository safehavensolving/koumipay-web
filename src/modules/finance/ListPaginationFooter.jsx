/** Pied de liste commun (copie de ListPaginationFooter.js mobile). */
import { LIST_WINDOW_STEP } from './pagination';

export function ListPaginationFooter({ loading, progress, hasMore, remaining = 0, total = 0, onShowMore, noun = 'éléments' }) {
  if (loading) return null;
  if (progress) {
    return (
      <div className="flex items-center justify-center gap-2 py-4 text-sm text-muted">
        <span className="size-4 rounded-full border-2 border-emerald border-t-transparent animate-spin" />
        Chargement… {progress.loaded} / {progress.total}
      </div>
    );
  }
  if (hasMore) {
    return (
      <div className="flex justify-center py-4">
        <button
          type="button"
          onClick={onShowMore}
          className="px-4 py-2 rounded-full border border-emerald text-emerald text-sm font-semibold hover:bg-success-bg cursor-pointer"
        >
          ▾ Voir plus ({remaining} restant{remaining > 1 ? 's' : ''})
        </button>
      </div>
    );
  }
  if (total > LIST_WINDOW_STEP) {
    return <p className="text-center text-xs text-muted py-4">{total} {noun} affichées</p>;
  }
  return null;
}
