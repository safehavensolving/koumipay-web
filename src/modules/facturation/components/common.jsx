/** Petites briques d'affichage partagées par les pages du module. */
import { useEffect, useState } from 'react';
import { fetchAuthBlob } from '../lib/binary';

export function Section({ title, hint, children, className = '' }) {
  return (
    <section className={`bg-white border border-border rounded-2xl p-4 ${className}`}>
      {title ? <h2 className="text-[15px] font-semibold text-navy">{title}</h2> : null}
      {hint ? <p className="text-xs text-muted mt-1">{hint}</p> : null}
      <div className={title || hint ? 'mt-3' : ''}>{children}</div>
    </section>
  );
}

export function Pill({ label, color, bg, className = '' }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${className}`}
      style={{ color, backgroundColor: bg }}
    >
      {label}
    </span>
  );
}

export function FieldLabel({ children }) {
  return <label className="block text-sm font-medium text-navy mb-1.5">{children}</label>;
}

export const INPUT_CLASS =
  'w-full rounded-xl border border-border bg-white px-3.5 py-2.5 text-[15px] text-navy placeholder:text-muted outline-none focus:border-emerald';

/** Pied de liste paginée : « Chargement… n / total », « Voir plus (n restants) » ou « N … affichés ». */
export function ListPaginationFooter({ loading, progress, hasMore, remaining, total, onShowMore, noun = 'éléments' }) {
  if (loading) return null;
  return (
    <div className="flex flex-col items-center gap-2 py-4 text-sm text-muted">
      {progress ? (
        <p className="flex items-center gap-2">
          <span className="size-4 rounded-full border-2 border-emerald border-t-transparent animate-spin" />
          Chargement… {progress.loaded} / {progress.total}
        </p>
      ) : null}
      {hasMore ? (
        <button
          type="button"
          onClick={onShowMore}
          className="px-4 py-2 rounded-xl border border-border bg-white text-navy font-medium hover:bg-light-gray cursor-pointer"
        >
          Voir plus ({remaining} restant{remaining > 1 ? 's' : ''})
        </button>
      ) : !progress && total > 0 ? (
        <p>
          {total} {noun} affiché{total > 1 ? 's' : ''}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Image servie par un endpoint authentifié (miniatures de modèles, aperçu PNG
 * d'un reçu). `path` change → nouvelle requête ; l'ancien blob est libéré.
 */
export function AuthImage({ path, alt, className = '', fallback = null }) {
  const [state, setState] = useState({ url: '', error: '', loading: true });

  useEffect(() => {
    if (!path) return undefined;
    const ctrl = new AbortController();
    let objectUrl = '';
    setState({ url: '', error: '', loading: true });
    fetchAuthBlob(path, { accept: 'image/png', signal: ctrl.signal })
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        setState({ url: objectUrl, error: '', loading: false });
      })
      .catch((e) => {
        if (e?.name === 'AbortError') return;
        setState({ url: '', error: e?.message || 'Aperçu indisponible.', loading: false });
      });
    return () => {
      ctrl.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [path]);

  if (state.loading) {
    return (
      <div className={`flex items-center justify-center bg-neutral-bg animate-pulse ${className}`}>
        <span className="size-6 rounded-full border-2 border-emerald border-t-transparent animate-spin" />
      </div>
    );
  }
  if (state.error) {
    return (
      fallback || (
        <div className={`flex items-center justify-center bg-neutral-bg text-xs text-muted text-center p-3 ${className}`}>
          {state.error}
        </div>
      )
    );
  }
  return <img src={state.url} alt={alt} className={className} />;
}
