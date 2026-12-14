/**
 * Création de la boutique — portage de koumi-pay SellerSetupScreen.
 *
 * Étape où le serveur envoie un vendeur sans entreprise (`next_step === 'shop'`).
 * Nom, secteur, catégorie KOUMI (secteur Boutique) et ville, puis
 * `POST /seller/onboarding/complete/` et rechargement des entreprises.
 */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AuthLayout } from '../../components/auth/AuthLayout';
import { BoutiqueCategoryFields, useBoutiqueCategories } from '../../components/auth/BoutiqueCategoryFields';
import { AppButton, AppInput } from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { useShop } from '../../contexts/ShopContext';
import { getPartnerActivitySectors } from '../../api/meta';
import { ApiError } from '../../api/client';
import { GUINEA_CITY_CHOICES, saveSellerProfileExtras } from '../../utils/sellerProfileExtras';

export function SellerSetupPage() {
  const navigate = useNavigate();
  const { logout, completeSellerOnboarding } = useAuth();
  const { reloadShops } = useShop();
  const [choices, setChoices] = useState([]);
  const [loadingChoices, setLoadingChoices] = useState(true);
  const [name, setName] = useState('');
  const [sector, setSector] = useState('');
  const [activityCity, setActivityCity] = useState('');
  const [category, setCategory] = useState({ categoryId: '', subcategoryIds: [] });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const boutique = useBoutiqueCategories(sector === 'boutique');

  useEffect(() => {
    let cancelled = false;
    getPartnerActivitySectors()
      .then((json) => {
        const list = json?.data?.choices || [];
        if (cancelled) return;
        setChoices(list);
        if (list.length) setSector((prev) => prev || list[0].value);
      })
      .catch(() => {
        if (!cancelled) setError('Impossible de charger les secteurs.');
      })
      .finally(() => {
        if (!cancelled) setLoadingChoices(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const boutiqueReady = sector !== 'boutique' || (Boolean(category.categoryId) && category.subcategoryIds.length > 0);
  const isReady = Boolean(name.trim()) && Boolean(sector) && Boolean(activityCity) && boutiqueReady;

  async function onSubmit(e) {
    e?.preventDefault?.();
    if (saving || !isReady) return;
    setSaving(true);
    setError('');
    const isBoutique = sector === 'boutique';
    try {
      await completeSellerOnboarding({
        shop_name: name.trim(),
        sector,
        activity_city: activityCity,
        city: activityCity,
        business_city: activityCity,
        boutique_category: isBoutique ? category.categoryId : '',
        boutique_subcategories: isBoutique ? category.subcategoryIds : [],
      });
      saveSellerProfileExtras({ activityCity });
      await reloadShops();
      navigate('/', { replace: true });
    } catch (e2) {
      setError(
        e2 instanceof ApiError
          ? e2.firstCode === 'not_authenticated'
            ? 'Votre session a expiré. Reconnectez-vous pour continuer.'
            : e2.message
          : 'Impossible de créer la boutique.'
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <AuthLayout
      heroTag="Boutique"
      heroTitle="Créez votre entreprise"
      heroSubtitle="Nom, secteur et ville : votre espace vendeur s'adapte à votre activité."
    >
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        <AppInput label="Nom de l'entreprise" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex. Boutique Kaloum" />
        <div>
          <label className="block text-sm font-medium text-navy mb-1.5">Secteur d'activité</label>
          <select
            value={sector}
            onChange={(e) => {
              setSector(e.target.value);
              setCategory({ categoryId: '', subcategoryIds: [] });
            }}
            disabled={loadingChoices}
            className="w-full rounded-xl border border-border px-3.5 py-3 bg-white text-[15px] text-navy"
          >
            {choices.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </div>
        {sector === 'boutique' ? (
          <BoutiqueCategoryFields
            categories={boutique.categories}
            loading={boutique.loading}
            error={boutique.error}
            categoryId={category.categoryId}
            subcategoryIds={category.subcategoryIds}
            onChange={setCategory}
          />
        ) : null}
        <div>
          <label className="block text-sm font-medium text-navy mb-1.5">Ville d'activité</label>
          <select
            value={activityCity}
            onChange={(e) => setActivityCity(e.target.value)}
            className="w-full rounded-xl border border-border px-3.5 py-3 bg-white text-[15px] text-navy"
          >
            <option value="">Sélectionnez une ville</option>
            {GUINEA_CITY_CHOICES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        {error ? <p className="text-sm text-danger">{error}</p> : null}
        <AppButton label="Créer mon entreprise" onPress={onSubmit} loading={saving} disabled={!isReady} />
        <button type="button" onClick={logout} className="text-sm text-muted font-medium cursor-pointer hover:text-navy">
          Se déconnecter
        </button>
      </form>
    </AuthLayout>
  );
}
