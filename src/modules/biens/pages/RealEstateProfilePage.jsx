/**
 * Profil agence / propriétaire (Biens) ou profil hôtel (Hôtel) — onboarding et
 * modification (koumi-pay RealEstateProfileScreen). Ville obligatoire.
 * Les chambres d'hôtel héritent ville / commune / quartier / GPS du profil.
 */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppButton, AppToast, useToast } from '../../../components/ui';
import { PageHeader, Spinner } from '../../../components/layout/ModulePage';
import { Field, INPUT } from '../../../components/boutique/productForm/FormParts';
import { MapLocationPicker } from '../../../components/MapLocationPicker';
import { BiensPage } from '../BiensPage';
import { getRealEstateProfile, saveRealEstateProfile } from '../api';
import { errorMessage, isProfileMissing, modulePaths } from '../constants';
import { CityField } from '../components/CityField';
import { getBrowserPosition, useCities } from '../location';

const PROFILE_TYPES = [
  { key: 'agency', label: 'Agence' },
  { key: 'owner', label: 'Propriétaire' },
];
const HOTEL_PROFILE_TYPES = [{ key: 'hotel', label: 'Hôtel / Résidence' }];

function ProfileForm({ shop, variant }) {
  const isHotel = variant === 'hotel';
  const P = modulePaths(variant);
  const navigate = useNavigate();
  const { toast, showToast } = useToast();
  const cities = useCities();
  const profileTypes = isHotel ? HOTEL_PROFILE_TYPES : PROFILE_TYPES;
  const profileTitle = isHotel ? 'Profil hôtel' : 'Profil immobilier';

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [isNew, setIsNew] = useState(true);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState('');
  const [v, setV] = useState({
    profileType: isHotel ? 'hotel' : 'agency',
    displayName: '',
    description: '',
    whatsapp: '',
    city: '',
    commune: '',
    district: '',
    contactHours: '',
    latitude: '',
    longitude: '',
  });
  const set = (key) => (value) => setV((prev) => ({ ...prev, [key]: value }));

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await getRealEstateProfile();
        const p = res?.data ?? res;
        if (!alive) return;
        setIsNew(false);
        setV({
          profileType: p.profile_type || (isHotel ? 'hotel' : 'agency'),
          displayName: p.display_name || p.name || '',
          description: p.description || '',
          whatsapp: p.whatsapp_phone || '',
          city: p.city || '',
          commune: p.commune || '',
          district: p.district || '',
          contactHours: p.contact_hours || '',
          latitude: p.latitude ? String(p.latitude) : '',
          longitude: p.longitude ? String(p.longitude) : '',
        });
      } catch (e) {
        if (!alive) return;
        if (!isProfileMissing(e)) showToast({ message: errorMessage(e, 'Profil indisponible.'), type: 'error' });
        setIsNew(true);
        setV((prev) => ({ ...prev, displayName: shop.name || '' }));
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [isHotel, shop.name, showToast]);

  async function locateMe() {
    setLocating(true);
    try {
      const pos = await getBrowserPosition();
      setV((prev) => ({ ...prev, ...pos }));
    } catch (e) {
      showToast({ message: e.message, type: 'error', duration: 5000 });
    } finally {
      setLocating(false);
    }
  }

  async function handleSave() {
    if (saving) return;
    setError('');
    if (!v.displayName.trim()) {
      setError(isHotel ? 'Indiquez le nom de votre établissement.' : "Indiquez le nom de votre agence ou votre nom.");
      return;
    }
    if (!v.city.trim()) {
      setError(isHotel ? 'Indiquez la ville de votre établissement.' : 'Indiquez votre ville.');
      return;
    }
    setSaving(true);
    try {
      await saveRealEstateProfile({
        shop_id: shop.id || undefined,
        profile_type: v.profileType,
        display_name: v.displayName.trim(),
        description: v.description.trim(),
        whatsapp_phone: v.whatsapp.trim(),
        city: v.city.trim(),
        commune: v.commune.trim(),
        district: v.district.trim(),
        contact_hours: v.contactHours.trim(),
        latitude: v.latitude ? String(v.latitude).trim() : null,
        longitude: v.longitude ? String(v.longitude).trim() : null,
      });
      if (isNew) {
        navigate(P.home, { replace: true });
      } else {
        showToast({ message: 'Profil enregistré : vos informations ont été mises à jour.', type: 'success' });
        window.setTimeout(() => navigate(P.home), 900);
      }
    } catch (e) {
      setError(errorMessage(e, 'Échec.'));
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <>
        <PageHeader title={profileTitle} backTo={P.home} />
        <Spinner />
      </>
    );
  }

  return (
    <div className="max-w-3xl mx-auto">
      <PageHeader title={isNew ? 'Créer mon profil' : profileTitle} subtitle={shop.name || ''} backTo={P.home} />
      {isNew ? (
        <p className="text-sm text-muted mb-4">
          {isHotel
            ? 'Présentez votre établissement (localisation, WhatsApp, horaires) pour commencer à publier vos chambres dans KOUMI.'
            : 'Configurez votre agence ou votre profil propriétaire pour commencer à publier vos biens.'}
        </p>
      ) : null}

      <div className="flex flex-col gap-4">
        <section className="bg-white border border-border rounded-2xl p-4 sm:p-5 flex flex-col gap-4">
          <Field label="Type de profil" required>
            <div className="flex flex-wrap gap-2">
              {profileTypes.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => set('profileType')(t.key)}
                  className={`px-4 py-2 rounded-full text-sm font-medium border cursor-pointer ${
                    t.key === v.profileType ? 'bg-success-bg border-emerald text-emerald' : 'bg-white border-border text-navy hover:bg-light-gray'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </Field>
          <Field label={isHotel ? "Nom de l'établissement" : "Nom de l'agence ou du propriétaire"} required htmlFor="re-name">
            <input
              id="re-name"
              value={v.displayName}
              onChange={(e) => set('displayName')(e.target.value)}
              placeholder={isHotel ? 'Ex : Oumi Hotel' : 'Ex : Oums Immo'}
              className={INPUT}
            />
          </Field>
          <Field label="Description" htmlFor="re-desc">
            <textarea
              id="re-desc"
              rows={4}
              value={v.description}
              onChange={(e) => set('description')(e.target.value)}
              placeholder="Présentez votre activité…"
              className={INPUT}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="WhatsApp" helper="Si différent du numéro principal" htmlFor="re-wa">
              <input
                id="re-wa"
                type="tel"
                value={v.whatsapp}
                onChange={(e) => set('whatsapp')(e.target.value)}
                placeholder="+224 6XX XX XX XX"
                className={INPUT}
              />
            </Field>
            <Field label="Horaires de contact" htmlFor="re-hours">
              <input
                id="re-hours"
                value={v.contactHours}
                onChange={(e) => set('contactHours')(e.target.value)}
                placeholder="Ex : 08h00 – 18h00"
                className={INPUT}
              />
            </Field>
          </div>
        </section>

        <section className="bg-white border border-border rounded-2xl p-4 sm:p-5 flex flex-col gap-4">
          <h2 className="text-[15px] font-semibold text-navy">Localisation</h2>
          <AppButton
            variant="secondary"
            size="sm"
            className="w-fit"
            label="Utiliser ma position actuelle"
            icon={<span>📍</span>}
            loading={locating}
            onPress={locateMe}
          />
          <MapLocationPicker
            latitude={v.latitude}
            longitude={v.longitude}
            onChangeCoordinates={(lat, lng) => setV((prev) => ({ ...prev, latitude: lat.toFixed(6), longitude: lng.toFixed(6) }))}
          />
          <div className="grid gap-4 grid-cols-2">
            <Field label="Latitude" htmlFor="re-lat">
              <input
                id="re-lat"
                inputMode="decimal"
                value={v.latitude}
                onChange={(e) => set('latitude')(e.target.value.replace(/[^0-9.-]/g, ''))}
                placeholder="9.509167"
                className={INPUT}
              />
            </Field>
            <Field label="Longitude" htmlFor="re-lng">
              <input
                id="re-lng"
                inputMode="decimal"
                value={v.longitude}
                onChange={(e) => set('longitude')(e.target.value.replace(/[^0-9.-]/g, ''))}
                placeholder="-13.712222"
                className={INPUT}
              />
            </Field>
          </div>
          <Field label="Ville" required htmlFor="re-city">
            <CityField id="re-city" value={v.city} onChange={set('city')} cities={cities} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Commune" htmlFor="re-commune">
              <input id="re-commune" value={v.commune} onChange={(e) => set('commune')(e.target.value)} placeholder="Ratoma" className={INPUT} />
            </Field>
            <Field label="Quartier" htmlFor="re-district">
              <input id="re-district" value={v.district} onChange={(e) => set('district')(e.target.value)} placeholder="Kipé" className={INPUT} />
            </Field>
          </div>
        </section>

        {error ? <p className="text-sm text-danger bg-danger-bg-soft border border-danger-border rounded-xl px-3 py-2.5">{error}</p> : null}
        <AppButton
          size="lg"
          loading={saving}
          onPress={handleSave}
          label={isNew ? (isHotel ? 'Créer mon profil hôtel' : 'Créer mon profil immobilier') : 'Enregistrer'}
        />
      </div>
      <AppToast {...toast} />
    </div>
  );
}

export function RealEstateProfilePage({ variant = 'biens' }) {
  return <BiensPage variant={variant}>{(shop) => <ProfileForm shop={shop} variant={variant} />}</BiensPage>;
}
