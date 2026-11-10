/**
 * Cadre commun des pages Boutique : en-tête (retour, titre, entreprise
 * active, actions) et garde-fous « pas d'entreprise » / « autre module ».
 */
import { Link, Navigate } from 'react-router-dom';
import { AppShell } from '../layout/AppShell';
import { AppCard } from '../ui';
import { useShop } from '../../contexts/ShopContext';
import { hasDedicatedModule, shopTabPath } from '../../utils/sector';

export function PageHeader({ title, subtitle, backTo, actions }) {
  return (
    <div className="flex flex-wrap items-center gap-3 mb-5">
      {backTo ? (
        <Link
          to={backTo}
          className="size-9 rounded-xl bg-white border border-border flex items-center justify-center text-navy hover:bg-light-gray"
          aria-label="Retour"
        >
          ←
        </Link>
      ) : null}
      <div className="flex-1 min-w-0">
        <h1 className="text-xl font-bold text-navy truncate">{title}</h1>
        {subtitle ? <p className="text-sm text-muted truncate">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function CenterMessage({ title, message, action }) {
  return (
    <AppCard className="p-8 text-center">
      {title ? <p className="text-base font-semibold text-navy">{title}</p> : null}
      {message ? <p className="text-sm text-muted mt-2">{message}</p> : null}
      {action ? <div className="mt-4 flex justify-center">{action}</div> : null}
    </AppCard>
  );
}

export function Spinner() {
  return (
    <div className="py-12 flex justify-center">
      <span className="size-8 rounded-full border-4 border-emerald border-t-transparent animate-spin" />
    </div>
  );
}

/**
 * Rend `children(shop)` seulement quand une entreprise de type Boutique est
 * active. Restaurant, Biens et Hôtel ont leur propre module (pas encore sur le web).
 */
export function BoutiqueLayout({ children }) {
  const { activeShop, shopsLoaded, shopsLoading, shopsError } = useShop();

  let body;
  if (!shopsLoaded || shopsLoading) {
    body = <Spinner />;
  } else if (shopsError) {
    body = <CenterMessage title="Entreprises indisponibles" message={shopsError} />;
  } else if (!activeShop) {
    body = (
      <CenterMessage
        title="Aucune entreprise active"
        message="Créez ou sélectionnez votre entreprise pour ouvrir la boutique."
      />
    );
  } else if (hasDedicatedModule(activeShop.sector)) {
    // Restaurant, Biens et Hôtel ont leur propre onglet : jamais de repli sur Boutique.
    return <Navigate to={shopTabPath(activeShop.sector)} replace />;
  } else {
    body = children(activeShop);
  }

  return (
    <AppShell>
      <div className="max-w-5xl mx-auto">{body}</div>
    </AppShell>
  );
}

export const CHIP_BASE = 'whitespace-nowrap flex-shrink-0 px-3.5 py-2 rounded-full text-[13px] font-medium border transition cursor-pointer';
export const CHIP_ON = 'bg-success-bg border-emerald text-emerald';
export const CHIP_OFF = 'bg-white border-border text-navy hover:bg-light-gray';

export function Chip({ active, onClick, children }) {
  return (
    <button type="button" onClick={onClick} className={`${CHIP_BASE} ${active ? CHIP_ON : CHIP_OFF}`}>
      {children}
    </button>
  );
}

export const PERIODS = [
  { key: 'today', label: "Aujourd'hui" },
  { key: 'yesterday', label: 'Hier' },
  { key: 'week', label: 'Semaine' },
  { key: 'month', label: 'Mois' },
];

export function PeriodChips({ value, onChange }) {
  return (
    <div className="flex flex-wrap gap-2">
      {PERIODS.map((p) => (
        <Chip key={p.key} active={value === p.key} onClick={() => onChange(p.key)}>
          {p.label}
        </Chip>
      ))}
    </div>
  );
}
