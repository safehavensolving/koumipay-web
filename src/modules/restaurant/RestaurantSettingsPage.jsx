/**
 * Paramètres du restaurant — portage de RestaurantSettingsScreen (Master 5 §3) :
 * nom, lien public `https://koumiapp.com/restaurant/<id>` (8 nov. 2026, plus
 * jamais `koumi-buyer://`), menu digital, description, Statistiques.
 * Pas de Pixel Facebook pour un restaurant.
 */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AppToast, useToast } from '../../components/ui';
import { PageHeader } from '../../components/layout/ModulePage';
import { copyToClipboard } from '../../utils/shareLinks';
import { getMenuLink } from './api';
import { LinkField, RestaurantPage } from './shared';
import { restaurantPublicLink, shareOrCopy } from './utils';

function Settings({ shop }) {
  const { toast, showToast } = useToast();
  const publicLink = restaurantPublicLink(shop);
  const [menuLink, setMenuLink] = useState('');

  useEffect(() => {
    let cancelled = false;
    getMenuLink({ shopId: shop.id })
      .then((res) => {
        const url = res?.url || res?.link || res?.menu_url || '';
        if (!cancelled && url) setMenuLink(String(url));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [shop.id]);

  async function copy(value, message) {
    if (!value) return;
    showToast(
      (await copyToClipboard(value))
        ? { message: `Lien copié : ${message}`, type: 'success', duration: 3500 }
        : { message: 'Copie impossible — sélectionnez le lien à la main.', type: 'error' }
    );
  }

  async function share() {
    const result = await shareOrCopy(publicLink, shop.name);
    if (result === 'copied') showToast({ message: 'Lien copié : il ouvre votre restaurant sur KOUMI.', type: 'success' });
    else if (result === 'failed') showToast({ message: 'Partage impossible sur ce navigateur.', type: 'error' });
  }

  return (
    <>
      <PageHeader title="Paramètres restaurant" subtitle={shop.name} backTo="/restaurant" />
      <div className="flex flex-col gap-4 max-w-2xl">
        <section className="bg-white border border-border rounded-2xl p-4">
          <h2 className="text-[15px] font-semibold text-navy">ℹ️ Informations générales</h2>
          <p className="text-xs text-muted mt-3">Nom du restaurant</p>
          <p className="text-sm font-medium text-navy">{shop.name || '—'}</p>

          <p className="text-xs text-muted mt-3">Lien de la page restaurant sur KOUMI</p>
          <LinkField
            value={publicLink}
            onCopy={() => copy(publicLink, 'partagez-le à vos clients, il ouvre votre restaurant sur KOUMI.')}
            extra={
              <button
                type="button"
                onClick={share}
                className="px-3 py-2 rounded-xl border border-border text-navy text-sm font-medium hover:bg-light-gray cursor-pointer"
              >
                Partager
              </button>
            }
          />
          <p className="text-xs text-muted mt-2">Le lien ouvre votre restaurant sur le site KOUMI, avec ou sans l’application installée.</p>

          {menuLink ? (
            <>
              <p className="text-xs text-muted mt-4">Menu digital (page web)</p>
              <LinkField value={menuLink} onCopy={() => copy(menuLink, 'votre menu digital est prêt à être partagé.')} />
            </>
          ) : null}

          <p className="text-xs text-muted mt-4">Description / horaires</p>
          <p className="text-sm text-navy whitespace-pre-line">
            {shop.description?.trim() ||
              'Aucune description. Renseignez-la dans le profil de votre établissement (onglet Compte).'}
          </p>
        </section>

        <Link
          to="/restaurant/statistiques"
          className="flex items-center gap-3 bg-white border border-border rounded-2xl p-4 hover:shadow-md transition"
        >
          <span className="size-11 rounded-xl bg-success-bg flex items-center justify-center text-xl">📊</span>
          <span className="flex-1">
            <span className="flex items-center gap-2">
              <span className="text-[15px] font-semibold text-navy">Statistiques</span>
              <span className="text-[10px] font-bold bg-emerald text-white px-1.5 py-0.5 rounded">NOUVEAU</span>
            </span>
            <span className="block text-xs text-muted">Plats consultés, visiteurs, plats vendus, ventes</span>
          </span>
          <span className="text-muted">›</span>
        </Link>
      </div>
      <AppToast {...toast} />
    </>
  );
}

export function RestaurantSettingsPage() {
  return <RestaurantPage>{(shop) => <Settings shop={shop} />}</RestaurantPage>;
}
