/** Variantes, livraison et frais KOUMI — copies des composants mobiles. */
import { formatGnf } from '../../../utils/money';
import { computeKoumiFee, deliveryVehiclesWithTariffs, useOrderFees } from '../../../hooks/useOrderFees';
import { AmountInput, INPUT, Toggle } from './FormParts';
import { VARIANT_TYPES, emptyVariantOption } from './productValues';

export function VariantsEditor({ enabled, onToggle, variantType, onTypeChange, typeLabel, onTypeLabelChange, options, onOptionsChange, defaultPrice, stockable, rowErrors = {}, error }) {
  const typeMeta = VARIANT_TYPES.find((t) => t.id === variantType) || null;
  const typeName = variantType === 'autre' ? typeLabel || 'Autre' : typeMeta?.label || 'variante';
  const update = (key, patch) => onOptionsChange(options.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  return (
    <div className="flex flex-col gap-3">
      <Toggle
        checked={enabled}
        onChange={onToggle}
        label="Ce produit a des variantes"
        sub="Un seul type à la fois (taille OU couleur…), avec un stock et un prix par option."
      />
      {enabled ? (
        <>
          <div>
            <p className="text-xs font-semibold text-navy mb-2">Type de variante</p>
            <div className="flex flex-wrap gap-2" role="radiogroup">
              {VARIANT_TYPES.map((t) => {
                const active = t.id === variantType;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => onTypeChange(t.id)}
                    className={`px-3.5 py-2 rounded-full text-[13px] font-medium border cursor-pointer ${
                      active ? 'bg-success-bg border-emerald text-emerald' : 'bg-white border-border text-navy hover:bg-light-gray'
                    }`}
                  >
                    {active ? '◉ ' : '○ '}
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>
          {variantType === 'autre' ? (
            <input
              value={typeLabel}
              onChange={(e) => onTypeLabelChange(e.target.value)}
              placeholder="Nom de la variante (ex : Modèle, Conditionnement)"
              className={INPUT}
            />
          ) : null}
          {variantType ? (
            <div className="flex flex-col gap-2">
              <p className="text-xs font-semibold text-navy">Options « {typeName} »</p>
              {options.map((row, i) => {
                const rowError = rowErrors[row.key];
                return (
                  <div key={row.key} className={`border rounded-xl p-3 ${rowError ? 'border-danger' : 'border-border'}`}>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-semibold text-muted">Option {i + 1}</span>
                      <button
                        type="button"
                        onClick={() => onOptionsChange(options.filter((r) => r.key !== row.key))}
                        className="text-xs text-danger font-medium cursor-pointer"
                      >
                        Supprimer
                      </button>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-[2fr_1fr_1.4fr]">
                      <input
                        value={row.label}
                        onChange={(e) => update(row.key, { label: e.target.value })}
                        placeholder={typeMeta?.placeholder || 'Valeur'}
                        aria-label="Valeur de l'option"
                        className={INPUT}
                      />
                      {stockable ? (
                        <input
                          value={row.stock}
                          inputMode="numeric"
                          onChange={(e) => update(row.key, { stock: e.target.value.replace(/[^0-9]/g, '') })}
                          placeholder="Stock"
                          aria-label="Stock de l'option"
                          className={INPUT}
                        />
                      ) : null}
                      <AmountInput value={row.price} onChange={(raw) => update(row.key, { price: raw })} placeholder="Prix" />
                    </div>
                    {rowError ? <p className="text-xs text-danger mt-1">{rowError}</p> : null}
                  </div>
                );
              })}
              <button
                type="button"
                onClick={() => onOptionsChange([...options, emptyVariantOption(defaultPrice)])}
                className="w-fit px-3.5 py-2 rounded-xl border border-dashed border-emerald text-emerald text-sm font-medium cursor-pointer hover:bg-success-bg/40"
              >
                ＋ Ajouter une option
              </button>
            </div>
          ) : (
            <p className="text-xs text-muted">Choisissez le type de variante pour ajouter des options.</p>
          )}
          {error ? <p className="text-xs text-danger">{error}</p> : null}
        </>
      ) : null}
    </div>
  );
}

export function DeliverySection({ vehicle, onVehicleChange }) {
  const { deliveryTariffs } = useOrderFees();
  const vehicles = deliveryVehiclesWithTariffs(deliveryTariffs);
  const current = vehicles.find((v) => v.id === vehicle) || vehicles[0];
  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs font-semibold text-navy">Type de véhicule</p>
      <div className="grid grid-cols-2 gap-3" role="radiogroup">
        {vehicles.map((v) => {
          const active = v.id === vehicle;
          return (
            <button
              key={v.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onVehicleChange(v.id)}
              className={`text-left border rounded-2xl p-3 cursor-pointer ${
                active ? 'border-emerald bg-success-bg/40' : 'border-border hover:bg-light-gray'
              }`}
            >
              <span className="text-2xl">{v.icon}</span>
              <p className={`text-sm font-semibold ${active ? 'text-emerald' : 'text-navy'}`}>
                {v.label}
                {v.isDefault ? ' · par défaut' : ''}
              </p>
              <p className="text-sm font-bold text-navy">{formatGnf(v.tariff)}</p>
              <p className="text-xs text-muted">{v.hint}</p>
            </button>
          );
        })}
      </div>
      <p className="text-xs rounded-xl px-3 py-2.5 bg-info-bg/50 text-info-text">
        {formatGnf(current.tariff)} payés par le client, en plus du prix.
      </p>
    </div>
  );
}

function formatRate(rate) {
  const value = Number(rate) || 0;
  return value > 0 ? `${String(Math.round(value * 100) / 100).replace('.', ',')} %` : '';
}

/** Montants affichés à partir du prix défini et de la case « Le client paie les frais KOUMI ». */
export function useKoumiPricing(price, promoPrice, paidByCustomer) {
  const { koumiCommissionRate, loaded } = useOrderFees();
  const sellerPrice = Number(price) || 0;
  const promo = Number(promoPrice) || 0;
  const basePrice = promo > 0 && promo < sellerPrice ? promo : sellerPrice;
  const rawFee = computeKoumiFee(basePrice, koumiCommissionRate);
  const fee = paidByCustomer ? rawFee : Math.min(rawFee, basePrice);
  return {
    basePrice,
    fee,
    displayed: paidByCustomer ? basePrice + fee : basePrice,
    payout: paidByCustomer ? basePrice : basePrice - fee,
    rateLabel: formatRate(koumiCommissionRate),
    ready: loaded || koumiCommissionRate > 0,
  };
}

export function KoumiFeeSection({ price, promoPrice, paidByCustomer, onPaidByCustomerChange }) {
  const p = useKoumiPricing(price, promoPrice, paidByCustomer);
  return (
    <div className="flex flex-col gap-3">
      <label className="flex items-center gap-3 cursor-pointer">
        <input
          type="checkbox"
          checked={paidByCustomer}
          onChange={(e) => onPaidByCustomerChange(e.target.checked)}
          className="size-5 accent-emerald"
        />
        <span className="text-sm font-medium text-navy">Le client paie les frais KOUMI</span>
      </label>
      <p className="text-xs text-muted -mt-1">
        {paidByCustomer
          ? 'Coché : ajoutés au prix affiché. Vous recevez votre prix entier.'
          : 'Décoché : retenus sur votre règlement. Le prix affiché ne bouge pas.'}
      </p>
      <div className="border border-border rounded-xl overflow-hidden text-sm">
        <div className="flex justify-between px-3 py-2">
          <span className="text-muted">Prix de vente défini</span>
          <span className="text-navy">{formatGnf(p.basePrice)}</span>
        </div>
        <div className="flex justify-between px-3 py-2 border-t border-border">
          <span className="text-muted">Frais KOUMI{p.rateLabel ? ` (${p.rateLabel})` : ''}</span>
          <span className="text-navy">{p.ready ? `${paidByCustomer ? '+' : '−'} ${formatGnf(p.fee)}` : '…'}</span>
        </div>
        <div className="flex justify-between px-3 py-2 border-t border-border bg-light-gray font-semibold">
          <span className="text-navy">Prix affiché sur KOUMI</span>
          <span className="text-emerald">{formatGnf(p.displayed)}</span>
        </div>
        <p className="px-3 py-2 border-t border-border text-xs text-emerald">✓ Vous recevez {formatGnf(p.payout)}</p>
      </div>
    </div>
  );
}
