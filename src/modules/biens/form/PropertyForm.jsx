/**
 * Formulaire unique de publication d'un bien / d'une chambre (koumi-pay
 * components/realEstate/PropertyForm.js) : type → identité → photos → vidéo →
 * nom et description → pièces et espaces → caractéristiques → ce que propose
 * ce bien → documents → localisation GPS → prix et unité → statut → Publier.
 * Tout vient du catalogue `GET /real-estate/types/` ; la mention commission
 * est le texte servi par le catalogue (`commission.notice`).
 */
import { useCallback, useMemo, useState } from 'react';
import { AppButton } from '../../../components/ui';
import { AmountInput, Field, FormSection, INPUT } from '../../../components/boutique/productForm/FormParts';
import { MapLocationPicker } from '../../../components/MapLocationPicker';
import { CityField } from '../components/CityField';
import { getBrowserPosition, useCities } from '../location';
import { CharacteristicInput, ChoiceChips, IconCheckList, RoomsCounter, SwitchRow } from './FieldWidgets';
import { NewPhotosPicker, PropertyGalleryEditor, PropertyVideoField } from './MediaFields';
import {
  DEFAULT_MAX_PHOTOS,
  HIDDEN_KEYS_BY_TYPE,
  HOTEL_TYPE_LABELS,
  IDENTITY_KEYS,
  LEGACY_KEYS,
  PRICE_KEYS,
  PROPERTY_VIDEO_MAX_DURATION_SECONDS,
  SELLER_PROPERTY_TYPES,
  STAY_TYPES,
  emptyPropertyValues,
  isEmptyValue,
  propertyValuesFromApi,
  validatePropertyValues,
} from './propertyValues';

function scrollToFirstError(errors) {
  const order = ['type', 'images', 'videoUrl', 'title', 'characteristics', 'location', 'city', 'price', 'priceUnit'];
  const first = order.find((key) => errors[key]);
  const target = first ? document.getElementById(`pf-${first}`) : null;
  target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/**
 * @param {object} props
 * @param {'create'|'edit'} props.mode
 * @param {Array} props.catalog
 * @param {(values, typeInfo) => void} props.onSubmit
 */
export function PropertyForm({
  mode = 'create',
  catalog = [],
  propertyId = null,
  initial = null,
  onSubmit,
  submitting = false,
  videoUploading = false,
  globalError = '',
  serverErrors = {},
  existingVideo = null,
  onVideoSelected,
  onRemoveExistingVideo,
  onCancel,
  onToast,
  allowedTypes = SELLER_PROPERTY_TYPES,
  defaultType = '',
  variant = 'biens',
}) {
  const isEdit = mode === 'edit';
  const isHotel = variant === 'hotel';
  const cities = useCities();
  const [values, setValues] = useState(() => (isEdit ? propertyValuesFromApi(initial) : emptyPropertyValues(defaultType)));
  const [errors, setErrors] = useState({});
  const [locating, setLocating] = useState(false);

  const types = useMemo(() => catalog.filter((entry) => allowedTypes.includes(entry.value)), [catalog, allowedTypes]);
  const typeInfo = useMemo(() => catalog.find((entry) => entry.value === values.propertyType) || null, [catalog, values.propertyType]);

  // Type présélectionné (onglet Hôtel) : l'unité de prix suit le catalogue.
  const priceUnit = values.priceUnit || (isEdit ? '' : typeInfo?.price_units?.[0]?.value || '');

  const set = useCallback((key, value) => {
    setValues((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => (prev[key] ? { ...prev, [key]: undefined } : prev));
  }, []);

  const setCharacteristic = useCallback((key, value) => {
    setValues((prev) => ({ ...prev, characteristics: { ...prev.characteristics, [key]: value } }));
    setErrors((prev) =>
      prev.characteristics?.[key] ? { ...prev, characteristics: { ...prev.characteristics, [key]: undefined } } : prev
    );
  }, []);

  function selectType(value) {
    const info = catalog.find((entry) => entry.value === value);
    setValues((prev) => ({
      ...emptyPropertyValues(value),
      title: prev.title,
      description: prev.description,
      city: prev.city,
      commune: prev.commune,
      district: prev.district,
      address: prev.address,
      latitude: prev.latitude,
      longitude: prev.longitude,
      images: prev.images,
      videoMode: prev.videoMode,
      video: prev.video,
      videoUrl: prev.videoUrl,
      priceUnit: info?.price_units?.[0]?.value || '',
    }));
    setErrors({});
  }

  async function locateMe() {
    setLocating(true);
    try {
      const pos = await getBrowserPosition();
      setValues((prev) => ({ ...prev, ...pos }));
      setErrors((prev) => ({ ...prev, location: undefined }));
    } catch (e) {
      setErrors((prev) => ({ ...prev, location: e.message }));
    } finally {
      setLocating(false);
    }
  }

  function handleSubmit() {
    const current = { ...values, priceUnit };
    const nextErrors = validatePropertyValues(current, typeInfo, { mode });
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) {
      scrollToFirstError(nextErrors);
      return;
    }
    onSubmit?.(current, typeInfo);
  }

  // ── Découpage du schéma en sections ──────────────────────────────────────
  const specs = typeInfo?.characteristics || [];
  const hasValue = (key) => !isEmptyValue({ type: 'str' }, values.characteristics[key]);
  const identitySpecs = specs.filter((spec) => IDENTITY_KEYS.includes(spec.key));
  const roomsSpec = specs.find((spec) => spec.type === 'rooms');
  const priceSpecs = specs.filter((spec) => PRICE_KEYS.includes(spec.key));
  const hiddenKeys = HIDDEN_KEYS_BY_TYPE[typeInfo?.value] || [];
  const detailSpecs = specs.filter(
    (spec) =>
      !IDENTITY_KEYS.includes(spec.key) &&
      !PRICE_KEYS.includes(spec.key) &&
      !hiddenKeys.includes(spec.key) &&
      spec.type !== 'rooms' &&
      (!LEGACY_KEYS.includes(spec.key) || hasValue(spec.key))
  );
  const isStay = STAY_TYPES.includes(typeInfo?.value);
  const isVehicle = typeInfo?.value === 'vehicle_rent';
  const needsLocation = typeInfo && typeInfo.value !== 'hotel_room';
  const withDriver = values.characteristics.with_driver === true;
  const characteristicErrors = errors.characteristics || {};
  const serverError = (key) => {
    const raw = serverErrors?.[key];
    if (!raw) return '';
    return Array.isArray(raw) ? String(raw[0]) : String(raw);
  };
  const typeOptions = types.map((entry) => ({ value: entry.value, label: (isHotel && HOTEL_TYPE_LABELS[entry.value]) || entry.label }));
  const identityTitle = isVehicle ? 'Véhicule' : isStay ? "Type d'hébergement" : 'Type de logement';
  const amenitiesTitle = isVehicle ? 'Ce que propose ce véhicule' : isHotel ? 'Ce que propose cette chambre' : 'Ce que propose ce bien';
  const subjectLabel = isHotel ? 'la chambre' : 'le bien';
  const maxPhotos = typeInfo?.max_photos || DEFAULT_MAX_PHOTOS;
  const priceUnits = typeInfo?.price_units || [];

  return (
    <div className="flex flex-col gap-4">
      <div id="pf-type">
        <FormSection
          title={isHotel ? "Type d'hébergement" : 'Type de bien'}
          subtitle={isEdit ? 'Le type ne change pas après publication' : 'Choisissez le formulaire adapté'}
          required={!isEdit}
          complete={Boolean(typeInfo)}
          hasError={Boolean(errors.type)}
        >
          {isEdit ? (
            <p className="inline-flex items-center gap-2 text-sm text-muted bg-neutral-bg rounded-xl px-3 py-2 w-fit">
              🔒 {typeInfo?.label || initial?.type_label}
            </p>
          ) : (
            <ChoiceChips options={typeOptions} value={values.propertyType} onChange={selectType} />
          )}
          {errors.type ? <p className="text-xs text-danger">{errors.type}</p> : null}
        </FormSection>
      </div>

      {typeInfo ? (
        <>
          {identitySpecs.length ? (
            <FormSection title={identityTitle} hasError={identitySpecs.some((spec) => characteristicErrors[spec.key])}>
              {identitySpecs.map((spec) => (
                <Field
                  key={spec.key}
                  label={spec.label}
                  required={spec.required}
                  error={characteristicErrors[spec.key] || serverError(spec.key)}
                  htmlFor={`pf-c-${spec.key}`}
                >
                  <CharacteristicInput
                    id={`pf-c-${spec.key}`}
                    spec={spec}
                    value={values.characteristics[spec.key]}
                    onChange={(next) => setCharacteristic(spec.key, next)}
                    error={characteristicErrors[spec.key]}
                  />
                </Field>
              ))}
            </FormSection>
          ) : null}

          <div id="pf-images">
            <FormSection
              title="Photos"
              subtitle={
                typeInfo.value === 'land_sale'
                  ? "Vue au sol et vue d'ensemble si possible"
                  : `Plusieurs images, ${maxPhotos} maximum — la première est la principale`
              }
              required={!isEdit}
              hasError={Boolean(errors.images)}
              complete={!isEdit && values.images.length > 0}
            >
              {isEdit ? (
                <PropertyGalleryEditor propertyId={propertyId} maxPhotos={maxPhotos} onToast={onToast} />
              ) : (
                <NewPhotosPicker images={values.images} onChange={(imgs) => set('images', imgs)} maxPhotos={maxPhotos} />
              )}
              {errors.images ? <p className="text-xs text-danger">{errors.images}</p> : null}
            </FormSection>
          </div>

          <div id="pf-videoUrl">
            <FormSection
              title="Vidéo de présentation"
              subtitle="Optionnelle — import (30 à 90 s recommandées) ou lien YouTube, une seule option"
              hasError={Boolean(errors.videoUrl)}
            >
              <PropertyVideoField
                mode={values.videoMode}
                onModeChange={(next) => set('videoMode', next)}
                selected={isEdit ? null : values.video}
                onSelect={(video) => (isEdit ? video && onVideoSelected?.(video) : set('video', video))}
                existing={isEdit ? existingVideo : null}
                onRemoveExisting={onRemoveExistingVideo}
                link={values.videoUrl}
                onLinkChange={(text) => set('videoUrl', text)}
                linkError={errors.videoUrl || serverError('video_url')}
                uploading={videoUploading}
                maxDurationSeconds={typeInfo.video?.max_duration_seconds || PROPERTY_VIDEO_MAX_DURATION_SECONDS}
              />
            </FormSection>
          </div>

          <div id="pf-title">
            <FormSection title="Nom et description" required hasError={Boolean(errors.title)} complete={Boolean(values.title.trim())}>
              <Field label="Nom du produit" required error={errors.title || serverError('title')} htmlFor="pf-title-input">
                <input
                  id="pf-title-input"
                  value={values.title}
                  onChange={(e) => set('title', e.target.value)}
                  placeholder={
                    isVehicle
                      ? 'Ex : Corolla climatisée avec chauffeur'
                      : isStay
                        ? 'Ex : Suite Deluxe Vue Mer — Résidence Kaloum'
                        : 'Ex : Villa 4 pièces à Kipé'
                  }
                  className={INPUT}
                />
              </Field>
              <Field label="Description" error={serverError('description')} htmlFor="pf-description">
                <textarea
                  id="pf-description"
                  rows={5}
                  value={values.description}
                  onChange={(e) => set('description', e.target.value)}
                  placeholder="Présentez le bien, son état, son environnement…"
                  className={INPUT}
                />
              </Field>
            </FormSection>
          </div>

          {roomsSpec ? (
            <FormSection title="Pièces et espaces" subtitle="Sélectionnez chaque pièce et indiquez sa quantité">
              <RoomsCounter
                options={typeInfo.room_options || roomsSpec.rooms || []}
                value={values.characteristics.rooms || {}}
                onChange={(next) => setCharacteristic('rooms', next)}
              />
            </FormSection>
          ) : null}

          {detailSpecs.length ? (
            <div id="pf-characteristics">
              <FormSection
                title={isStay ? 'Capacité et séjour' : 'Caractéristiques'}
                subtitle={
                  isStay ? "Capacité d'accueil, lits, heures d'arrivée et de départ" : isVehicle ? 'Chauffeur, places, carburant' : undefined
                }
                hasError={detailSpecs.some((spec) => characteristicErrors[spec.key])}
              >
                {detailSpecs.map((spec) =>
                  spec.type === 'bool' ? (
                    <div key={spec.key}>
                      <SwitchRow
                        label={spec.label}
                        hint={spec.key === 'with_driver' ? 'Obligatoire — change le modèle tarifaire.' : undefined}
                        value={values.characteristics[spec.key]}
                        onChange={(next) => setCharacteristic(spec.key, next)}
                      />
                      {characteristicErrors[spec.key] ? <p className="text-xs text-danger mt-1">{characteristicErrors[spec.key]}</p> : null}
                    </div>
                  ) : (
                    <Field
                      key={spec.key}
                      label={spec.key === 'area' ? 'Superficie (m²)' : spec.label}
                      required={spec.required}
                      error={characteristicErrors[spec.key] || serverError(spec.key)}
                      htmlFor={`pf-c-${spec.key}`}
                    >
                      <CharacteristicInput
                        id={`pf-c-${spec.key}`}
                        spec={spec}
                        value={values.characteristics[spec.key]}
                        onChange={(next) => setCharacteristic(spec.key, next)}
                        error={characteristicErrors[spec.key]}
                      />
                    </Field>
                  )
                )}
              </FormSection>
            </div>
          ) : null}

          {(typeInfo.amenity_options || []).length ? (
            <FormSection title={amenitiesTitle} subtitle="Cochez tout ce qui est disponible — plusieurs choix possibles">
              <IconCheckList
                options={typeInfo.amenity_options}
                values={values.amenities}
                onChange={(next) => set('amenities', next)}
                exclusivePairs={typeInfo.exclusive_amenity_pairs || []}
              />
              {serverError('amenities') ? <p className="text-xs text-danger">{serverError('amenities')}</p> : null}
            </FormSection>
          ) : null}

          {(typeInfo.document_options || []).length ? (
            <FormSection title="Documents disponibles" subtitle="Indiquez les documents que vous pouvez présenter">
              <IconCheckList options={typeInfo.document_options} values={values.documents} onChange={(next) => set('documents', next)} />
            </FormSection>
          ) : null}

          {needsLocation ? (
            <div id="pf-location">
              <FormSection
                title="Localisation"
                subtitle={typeInfo.value === 'land_sale' ? 'GPS obligatoire — un terrain se décrit mal en mots' : 'Géolocalisation GPS obligatoire'}
                required
                hasError={Boolean(errors.location || errors.city)}
                complete={Boolean(values.latitude && values.longitude && values.city)}
              >
                <AppButton
                  size="sm"
                  className="w-fit"
                  label="Utiliser ma position actuelle"
                  icon={<span>📍</span>}
                  loading={locating}
                  onPress={locateMe}
                />
                <MapLocationPicker
                  latitude={values.latitude}
                  longitude={values.longitude}
                  onChangeCoordinates={(lat, lng) => {
                    setValues((prev) => ({ ...prev, latitude: lat.toFixed(6), longitude: lng.toFixed(6) }));
                    setErrors((prev) => ({ ...prev, location: undefined }));
                  }}
                />
                <p className="text-xs text-muted -mt-2">Cliquez sur la carte ou déplacez le repère pour placer le bien.</p>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Latitude" required htmlFor="pf-lat">
                    <input
                      id="pf-lat"
                      inputMode="decimal"
                      value={values.latitude}
                      onChange={(e) => set('latitude', e.target.value.replace(/[^0-9.-]/g, ''))}
                      placeholder="9.509167"
                      className={INPUT}
                    />
                  </Field>
                  <Field label="Longitude" required htmlFor="pf-lng">
                    <input
                      id="pf-lng"
                      inputMode="decimal"
                      value={values.longitude}
                      onChange={(e) => set('longitude', e.target.value.replace(/[^0-9.-]/g, ''))}
                      placeholder="-13.712222"
                      className={INPUT}
                    />
                  </Field>
                </div>
                {errors.location || serverError('latitude') || serverError('longitude') ? (
                  <p className="text-xs text-danger">{errors.location || serverError('latitude') || serverError('longitude')}</p>
                ) : null}
                <div id="pf-city">
                  <Field label="Ville" required error={errors.city || serverError('city')} htmlFor="pf-city-select">
                    <CityField id="pf-city-select" value={values.city} onChange={(city) => set('city', city)} cities={cities} />
                  </Field>
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  <Field label="Commune" htmlFor="pf-commune">
                    <input id="pf-commune" value={values.commune} onChange={(e) => set('commune', e.target.value)} placeholder="Ex : Ratoma" className={INPUT} />
                  </Field>
                  <Field label="Quartier" htmlFor="pf-district">
                    <input id="pf-district" value={values.district} onChange={(e) => set('district', e.target.value)} placeholder="Ex : Kipé" className={INPUT} />
                  </Field>
                </div>
                <Field label="Adresse / repère" htmlFor="pf-address">
                  <input
                    id="pf-address"
                    value={values.address}
                    onChange={(e) => set('address', e.target.value)}
                    placeholder="Ex : Face à la pharmacie centrale"
                    className={INPUT}
                  />
                </Field>
              </FormSection>
            </div>
          ) : null}

          <div id="pf-price">
            <FormSection
              title="Prix"
              subtitle={priceUnits.length > 1 ? 'Montant et unité de récurrence' : 'Montant fixe'}
              required
              hasError={Boolean(errors.price || errors.priceUnit)}
              complete={Number(values.price) > 0}
            >
              <Field
                label={withDriver && isVehicle ? 'Prix sans chauffeur (GNF)' : 'Montant (GNF)'}
                required
                error={errors.price || serverError('price')}
                htmlFor="pf-price-input"
              >
                <AmountInput id="pf-price-input" value={values.price} onChange={(raw) => set('price', raw)} />
              </Field>
              {priceUnits.length > 1 ? (
                <div id="pf-priceUnit">
                  <Field label="Unité" required error={errors.priceUnit || serverError('price_unit')}>
                    <ChoiceChips
                      options={priceUnits.map((u) => ({ value: u.value, label: u.suffix ? `GNF ${u.suffix}` : u.label }))}
                      value={priceUnit}
                      onChange={(next) => set('priceUnit', next)}
                    />
                  </Field>
                </div>
              ) : null}
              {priceSpecs.map((spec) => {
                if (spec.key === 'driver_price' && !withDriver) return null;
                if (spec.type === 'bool') {
                  return (
                    <SwitchRow
                      key={spec.key}
                      label={spec.label}
                      value={values.characteristics[spec.key]}
                      onChange={(next) => setCharacteristic(spec.key, next)}
                    />
                  );
                }
                return (
                  <Field
                    key={spec.key}
                    label={`${spec.label} (GNF)`}
                    helper="Laissez vide si le prix est identique avec ou sans chauffeur."
                    error={characteristicErrors[spec.key]}
                    htmlFor={`pf-c-${spec.key}`}
                  >
                    <AmountInput
                      id={`pf-c-${spec.key}`}
                      value={values.characteristics[spec.key] || ''}
                      onChange={(raw) => setCharacteristic(spec.key, raw)}
                    />
                  </Field>
                );
              })}
            </FormSection>
          </div>

          <FormSection
            title={isStay ? 'Statut de disponibilité globale' : 'Statut de disponibilité'}
            subtitle={typeInfo.is_date_based ? 'Les dates se bloquent et se débloquent depuis le calendrier de la fiche du bien' : undefined}
          >
            <ChoiceChips options={typeInfo.availability_options || []} value={values.availability} onChange={(next) => set('availability', next)} />
          </FormSection>
        </>
      ) : (
        <p className="text-sm text-muted text-center py-6">Sélectionnez un type de bien pour afficher le formulaire.</p>
      )}

      {globalError ? <p className="text-sm text-danger bg-danger-bg-soft border border-danger-border rounded-xl px-3 py-2.5">{globalError}</p> : null}

      {/* Mention commission KOUMI : texte du catalogue, jamais de taux écrit ici. */}
      {typeInfo?.commission?.notice ? (
        <div className="flex gap-3 items-start bg-warning-bg-soft border border-warning-border rounded-2xl p-4">
          <span aria-hidden>⚠️</span>
          <p className="text-sm text-warning-text-soft">{typeInfo.commission.notice}</p>
        </div>
      ) : null}

      {typeInfo ? (
        <div className="flex flex-col-reverse sm:flex-row gap-2 sm:justify-end">
          {isEdit && onCancel ? <AppButton variant="ghost" label="Annuler" onPress={onCancel} disabled={submitting} /> : null}
          <AppButton
            size="lg"
            loading={submitting}
            onPress={handleSubmit}
            label={submitting ? (videoUploading ? 'Envoi de la vidéo…' : 'Enregistrement…') : isEdit ? 'Enregistrer les modifications' : `Publier ${subjectLabel}`}
          />
        </div>
      ) : null}
    </div>
  );
}
