/**
 * Briques communes du module Restaurant : cadre réservé aux entreprises du
 * secteur restaurant, statuts des plats, liens publics, petits éléments
 * d'interface repris de l'onglet Restaurant mobile.
 */
import { Link } from 'react-router-dom';
import { CenterMessage, ModulePage } from '../../components/layout/ModulePage';
import { resolveApiAssetUrl } from '../../api/client';
import { shopTabLabel } from '../../utils/sector';
import { DISH_STATUS_COLORS, DISH_STATUS_LABELS, isRestaurantSector } from './utils';

/** `children(shop)` seulement pour une entreprise du secteur restaurant. */
export function RestaurantPage({ children, wide = false }) {
  return (
    <ModulePage wide={wide}>
      {(shop) =>
        isRestaurantSector(shop) ? (
          children(shop)
        ) : (
          <CenterMessage
            title="Module réservé aux restaurants"
            message={`Votre entreprise « ${shop.name || '—'} » relève du module ${shopTabLabel(
              shop.sector
            )}. L'onglet Restaurant (plats, menus, commandes de nourriture) n'est ouvert qu'aux entreprises du secteur restaurant.`}
          />
        )
      }
    </ModulePage>
  );
}

export function DishStatusBadge({ status, long = false }) {
  const tone = DISH_STATUS_COLORS[status] || '#64748b';
  const label = long && status === 'out_of_stock' ? 'Rupture de stock' : DISH_STATUS_LABELS[status] || status;
  return (
    <span
      className="inline-block text-[11px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap"
      style={{ color: tone, backgroundColor: `${tone}20` }}
    >
      {label}
    </span>
  );
}

export function DishThumb({ url, size = 'size-16', rounded = 'rounded-xl' }) {
  const src = url ? resolveApiAssetUrl(url) : '';
  return src ? (
    <img src={src} alt="" className={`${size} ${rounded} object-cover flex-shrink-0 bg-neutral-bg`} />
  ) : (
    <span className={`${size} ${rounded} bg-light-gray flex items-center justify-center text-xl flex-shrink-0`}>🍽️</span>
  );
}

export function QuickTile({ to, icon, label, badge, highlight }) {
  return (
    <Link
      to={to}
      className={`relative flex flex-col items-center justify-center gap-1 rounded-2xl border py-4 text-sm font-medium transition hover:shadow-md ${
        highlight ? 'border-navy bg-info-bg/40 text-navy' : 'border-border bg-white text-navy'
      }`}
    >
      <span className="text-xl">{icon}</span>
      {label}
      {badge > 0 ? (
        <span className="absolute top-2 right-2 min-w-5 h-5 px-1.5 rounded-full bg-danger text-white text-[11px] font-bold flex items-center justify-center">
          {badge > 99 ? '99+' : badge}
        </span>
      ) : null}
    </Link>
  );
}

export function RetryButton({ onClick }) {
  return (
    <button type="button" onClick={onClick} className="text-sm font-semibold text-emerald cursor-pointer">
      Réessayer
    </button>
  );
}

/** Champ lien en lecture seule avec Copier / Ouvrir (Paramètres, Menus). */
export function LinkField({ value, onCopy, extra }) {
  return (
    <div className="flex flex-wrap items-center gap-2 mt-1">
      <input
        readOnly
        value={value}
        onFocus={(e) => e.target.select()}
        className="flex-1 min-w-0 basis-56 bg-light-gray border border-border rounded-xl px-3 py-2 text-sm text-navy"
      />
      <button
        type="button"
        onClick={onCopy}
        disabled={!value}
        className="px-3 py-2 rounded-xl border border-emerald text-emerald text-sm font-medium hover:bg-success-bg cursor-pointer disabled:opacity-50"
      >
        Copier
      </button>
      {value ? (
        <a
          href={value}
          target="_blank"
          rel="noreferrer"
          className="px-3 py-2 rounded-xl border border-border text-navy text-sm font-medium hover:bg-light-gray"
        >
          Ouvrir
        </a>
      ) : null}
      {extra}
    </div>
  );
}
