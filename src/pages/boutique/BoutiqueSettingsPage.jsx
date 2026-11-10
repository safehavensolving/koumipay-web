/** Paramètres de la boutique (Master 2 §3.1) : nom et lien public, Statistiques, Pixel Facebook. */
import { Link } from 'react-router-dom';
import { AppToast, useToast } from '../../components/ui';
import { BoutiqueLayout, PageHeader } from '../../components/boutique/BoutiqueLayout';
import { copyToClipboard, shareLinks } from '../../utils/shareLinks';

function SettingRow({ to, icon, title, subtitle, badge }) {
  return (
    <Link to={to} className="flex items-center gap-3 bg-white border border-border rounded-2xl p-4 hover:shadow-md transition">
      <span className="size-11 rounded-xl bg-success-bg flex items-center justify-center text-xl">{icon}</span>
      <span className="flex-1">
        <span className="flex items-center gap-2">
          <span className="text-[15px] font-semibold text-navy">{title}</span>
          {badge ? (
            <span className="text-[10px] font-bold bg-emerald text-white px-1.5 py-0.5 rounded">{badge}</span>
          ) : null}
        </span>
        <span className="block text-xs text-muted">{subtitle}</span>
      </span>
      <span className="text-muted">›</span>
    </Link>
  );
}

function Settings({ shop }) {
  const { toast, showToast } = useToast();
  const link = shareLinks.shop(shop.id);

  async function copy() {
    if (await copyToClipboard(link)) {
      showToast({ message: 'Lien copié : il ouvre votre boutique sur KOUMI.', type: 'success' });
    } else {
      showToast({ message: 'Copie impossible — sélectionnez le lien à la main.', type: 'error' });
    }
  }

  return (
    <>
      <PageHeader title="Paramètres boutique" subtitle={shop.name} backTo="/boutique" />
      <div className="flex flex-col gap-4 max-w-2xl">
        <section className="bg-white border border-border rounded-2xl p-4">
          <h2 className="text-[15px] font-semibold text-navy">ℹ️ Informations générales</h2>
          <p className="text-xs text-muted mt-3">Nom de la boutique</p>
          <p className="text-sm font-medium text-navy">{shop.name || '—'}</p>
          <p className="text-xs text-muted mt-3">Lien de la boutique</p>
          <div className="flex items-center gap-2 mt-1">
            <input
              readOnly
              value={link}
              onFocus={(e) => e.target.select()}
              className="flex-1 min-w-0 bg-light-gray border border-border rounded-xl px-3 py-2 text-sm text-navy"
            />
            <button
              type="button"
              onClick={copy}
              className="px-3 py-2 rounded-xl border border-emerald text-emerald text-sm font-medium hover:bg-success-bg cursor-pointer"
            >
              Copier
            </button>
            <a
              href={link}
              target="_blank"
              rel="noreferrer"
              className="px-3 py-2 rounded-xl border border-border text-navy text-sm font-medium hover:bg-light-gray"
            >
              Ouvrir
            </a>
          </div>
          <p className="text-xs text-muted mt-2">
            Le lien ouvre votre boutique sur le site KOUMI, avec ou sans l’application installée.
          </p>
        </section>
        <SettingRow to="/boutique/statistiques" icon="📊" title="Statistiques" subtitle="Données et analyses boutique" badge="NOUVEAU" />
        <SettingRow to="/boutique/pixel" icon="📉" title="Suivi et Analyses" subtitle="Performance Pixel Facebook" />
      </div>
      <AppToast {...toast} />
    </>
  );
}

export function BoutiqueSettingsPage() {
  return <BoutiqueLayout>{(shop) => <Settings shop={shop} />}</BoutiqueLayout>;
}
