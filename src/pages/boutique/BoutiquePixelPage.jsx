/**
 * Suivi et Analyses — Pixel Facebook (Master 2 §3.3). KOUMI PAI enregistre
 * seulement l'ID ; le site acheteur le lit et l'injecte sur les pages de la boutique.
 */
import { useEffect, useState } from 'react';
import { AppButton, AppToast, useToast } from '../../components/ui';
import { BoutiqueLayout, PageHeader, Spinner } from '../../components/boutique/BoutiqueLayout';
import { getShopMarketing, saveShopPixel } from '../../api/boutiqueOnline';
import { ApiError } from '../../api/client';

const EVENTS = [
  ['PageView', 'À chaque visite de la page boutique ou produit'],
  ['ViewContent', 'Le client ouvre un produit'],
  ['AddToCart', 'Le client ajoute un produit au panier'],
  ['InitiateCheckout', 'Le client commence sa commande'],
  ['Purchase', 'Commande confirmée et payée'],
];

function Pixel({ shop }) {
  const { toast, showToast } = useToast();
  const [pixelId, setPixelId] = useState('');
  const [saved, setSaved] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    getShopMarketing(shop.id)
      .then((data) => {
        if (!alive) return;
        setPixelId(data?.facebook_pixel_id || '');
        setSaved(data?.facebook_pixel_id || '');
      })
      .catch(() => {})
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [shop.id]);

  async function save() {
    setSaving(true);
    try {
      const data = await saveShopPixel(shop.id, pixelId.trim());
      const id = data?.facebook_pixel_id || '';
      setSaved(id);
      setPixelId(id);
      showToast({
        message: id ? 'Pixel enregistré : KOUMI l’injectera sur vos pages du site acheteur.' : 'Le Pixel a été retiré de votre boutique.',
        type: 'success',
      });
    } catch (e) {
      showToast({ message: e instanceof ApiError ? e.message : 'Enregistrement impossible, réessayez.', type: 'error', duration: 5000 });
    } finally {
      setSaving(false);
    }
  }

  const dirty = pixelId.trim() !== saved;

  return (
    <>
      <PageHeader title="Suivi et Analyses" subtitle={shop.name} backTo="/boutique/parametres" />
      <div className="grid gap-4 lg:grid-cols-2 items-start">
        <section className="bg-white border border-border rounded-2xl p-4">
          <h2 className="text-[15px] font-semibold text-navy">Pixel Facebook</h2>
          <p className="text-sm text-muted mt-1">
            Mesurez l’efficacité de vos publicités Meta : quand un client clique sur votre pub et arrive sur votre
            boutique KOUMI, le Pixel enregistre son parcours jusqu’à l’achat.
          </p>
          <label className="block text-xs font-medium text-navy mt-4 mb-1" htmlFor="pixel-id">
            Pixel ID
          </label>
          {loading ? (
            <Spinner />
          ) : (
            <input
              id="pixel-id"
              value={pixelId}
              onChange={(e) => setPixelId(e.target.value.replace(/[^0-9]/g, ''))}
              placeholder="123456789012345"
              inputMode="numeric"
              maxLength={20}
              className="w-full border border-border rounded-xl px-3 py-2.5 text-sm outline-none focus:border-emerald"
            />
          )}
          <div className="bg-info-bg/50 rounded-xl p-3 mt-3">
            <p className="text-xs font-semibold text-info-text">Comment trouver mon Pixel ID ?</p>
            <p className="text-xs text-info-text mt-1">
              Meta Business Manager → Gestionnaire d’événements → Votre Pixel → Copier l’ID
            </p>
          </div>
          <AppButton
            label={saved && !pixelId.trim() ? 'Retirer le Pixel' : 'Enregistrer'}
            loading={saving}
            disabled={!dirty || loading}
            onPress={save}
            className="w-full mt-4"
          />
          {saved ? (
            <p className="text-xs text-emerald mt-3">✓ Pixel actif : injecté automatiquement sur vos pages KOUMI Web.</p>
          ) : null}
        </section>
        <section className="bg-white border border-border rounded-2xl p-4">
          <h2 className="text-[15px] font-semibold text-navy mb-2">Événements suivis sur KOUMI Web</h2>
          {EVENTS.map(([name, when]) => (
            <div key={name} className="py-2 border-t border-border first:border-t-0">
              <p className="text-sm font-semibold text-navy font-mono">{name}</p>
              <p className="text-xs text-muted">{when}</p>
            </div>
          ))}
          <p className="text-xs text-muted mt-2">Le Pixel s’injecte uniquement sur le site acheteur KOUMI, jamais dans KOUMI PAI.</p>
        </section>
      </div>
      <AppToast {...toast} />
    </>
  );
}

export function BoutiquePixelPage() {
  return <BoutiqueLayout>{(shop) => <Pixel shop={shop} />}</BoutiqueLayout>;
}
