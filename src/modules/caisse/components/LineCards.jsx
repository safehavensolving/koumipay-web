/** Lignes service et hors stock de la vente — ServiceLineCard / OffstockLineCard (mobile). */
import { formatGnf } from '../../../utils/money';
import { formatStay, parseAmount } from '../helpers';
import { AmountField, FieldLabel, INPUT_CLASS } from './fields';

function CardHeader({ tag, tone, onRemove, canRemove }) {
  return (
    <div className="flex items-center justify-between mb-3">
      <span
        className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold"
        style={tone}
      >
        {tag}
      </span>
      {canRemove ? (
        <button type="button" onClick={onRemove} className="text-muted hover:text-danger cursor-pointer" aria-label="Retirer la ligne">
          ✕
        </button>
      ) : null}
    </div>
  );
}

function QtyPriceRow({ line, onUpdate, qtyLabel, priceLabel }) {
  return (
    <div className="flex items-end gap-2">
      <div className="w-20">
        <FieldLabel>{qtyLabel}</FieldLabel>
        <input
          className={INPUT_CLASS}
          inputMode="decimal"
          value={line.qty}
          onChange={(e) => onUpdate('qty', e.target.value)}
          onFocus={(e) => e.target.select()}
          placeholder="1"
        />
      </div>
      <span className="pb-3 text-muted">×</span>
      <div className="flex-1">
        <FieldLabel>{priceLabel}</FieldLabel>
        <AmountField value={line.unitPrice} onChange={(v) => onUpdate('unitPrice', v)} placeholder="0" />
      </div>
    </div>
  );
}

export function ServiceLineCard({ line, onUpdate, onRemove, onPickProduct, onPickStay, hotelMode = false, canRemove }) {
  const isServiceManual = line.serviceMode === 'manual';
  const qtyNum = parseAmount(line.qty || '1') || 1;
  const lineTotal = qtyNum * parseAmount(line.unitPrice);
  const showStay = hotelMode && !isServiceManual && Boolean(line.productId);
  const modeBtn = (active) =>
    `flex-1 py-2 rounded-lg text-[13px] font-medium cursor-pointer ${active ? 'bg-navy text-white' : 'text-muted hover:bg-light-gray'}`;

  return (
    <div className="rounded-xl border border-border p-3 mb-3">
      <CardHeader
        tag="💼 Service"
        tone={{ borderColor: '#A7F3D0', backgroundColor: '#ECFDF5', color: '#059669' }}
        onRemove={onRemove}
        canRemove={canRemove}
      />
      <div className="flex gap-1 rounded-xl bg-light-gray p-1 mb-3">
        <button
          type="button"
          className={modeBtn(!isServiceManual)}
          onClick={() => {
            onUpdate('serviceMode', 'catalog');
            onUpdate('label', '');
            onUpdate('productId', null);
          }}
        >
          Du catalogue
        </button>
        <button
          type="button"
          className={modeBtn(isServiceManual)}
          onClick={() => {
            onUpdate('serviceMode', 'manual');
            onUpdate('productId', null);
          }}
        >
          Saisie libre
        </button>
      </div>

      {isServiceManual ? (
        <>
          <FieldLabel>Description du service</FieldLabel>
          <input
            className={`${INPUT_CLASS} mb-2`}
            value={line.label}
            onChange={(e) => onUpdate('label', e.target.value)}
            placeholder="Ex. Coiffure, Livraison…"
          />
          <QtyPriceRow line={line} onUpdate={onUpdate} qtyLabel="Qté" priceLabel="Prix de vente (GNF)" />
        </>
      ) : (
        <>
          <button
            type="button"
            onClick={onPickProduct}
            className="w-full flex items-center gap-2 rounded-xl border border-border px-3 py-2.5 mb-2 text-left cursor-pointer hover:bg-light-gray"
          >
            <span>{line.productId ? '💼' : '＋'}</span>
            <span className={`flex-1 truncate text-[14px] ${line.productId ? 'text-navy font-medium' : 'text-muted'}`}>
              {line.label || (hotelMode ? 'Choisir une chambre…' : 'Choisir un service du catalogue…')}
            </span>
            <span className="text-muted">›</span>
          </button>
          {showStay ? (
            <div className="grid grid-cols-2 gap-2 mb-2">
              {[
                ['Date de début', line.stayStart],
                ['Date de fin', line.stayEnd],
              ].map(([label, value]) => (
                <button
                  key={label}
                  type="button"
                  onClick={onPickStay}
                  className={`flex flex-col items-start rounded-xl border px-3 py-2 text-left cursor-pointer ${value ? 'border-emerald bg-success-bg' : 'border-border hover:bg-light-gray'}`}
                >
                  <span className="text-[11px] text-muted">📅 {label}</span>
                  <span className={`text-[14px] ${value ? 'text-navy font-medium' : 'text-muted'}`}>
                    {value ? formatStay(value) : 'JJ/MM/AAAA'}
                  </span>
                </button>
              ))}
            </div>
          ) : null}
          <QtyPriceRow line={line} onUpdate={onUpdate} qtyLabel={showStay ? 'Nuits' : 'Qté'} priceLabel="Prix unitaire (GNF)" />
        </>
      )}
      {lineTotal > 0 ? <p className="text-right text-sm font-bold text-emerald mt-2">= {formatGnf(lineTotal)}</p> : null}
    </div>
  );
}

export function OffstockLineCard({ line, onUpdate, onRemove, canRemove }) {
  const qtyNum = parseAmount(line.qty || '1') || 1;
  const lineTotal = qtyNum * parseAmount(line.unitPrice);
  return (
    <div className="rounded-xl border border-border p-3 mb-3">
      <CardHeader
        tag="✏️ Hors stock"
        tone={{ borderColor: '#FDE68A', backgroundColor: '#FFFBEB', color: '#D97706' }}
        onRemove={onRemove}
        canRemove={canRemove}
      />
      <p className="flex gap-2 rounded-lg bg-success-bg text-[12px] text-navy p-2 mb-3">
        <span>ℹ️</span>
        Cette ligne ne vient pas du catalogue. Le prix d'achat permet de calculer le bénéfice.
      </p>
      <FieldLabel>Désignation</FieldLabel>
      <input
        className={INPUT_CLASS}
        value={line.label}
        onChange={(e) => onUpdate('label', e.target.value)}
        placeholder="Ex. Plat du jour"
      />
      <div className="grid grid-cols-[72px_1fr_1fr] gap-2 mt-2">
        <div>
          <FieldLabel>Qté</FieldLabel>
          <input
            className={INPUT_CLASS}
            inputMode="decimal"
            value={line.qty}
            onChange={(e) => onUpdate('qty', e.target.value)}
            onFocus={(e) => e.target.select()}
          />
        </div>
        <div>
          <FieldLabel>Prix d'achat</FieldLabel>
          <AmountField value={line.unitCost} onChange={(v) => onUpdate('unitCost', v)} placeholder="0" />
        </div>
        <div>
          <FieldLabel>Prix de vente</FieldLabel>
          <AmountField value={line.unitPrice} onChange={(v) => onUpdate('unitPrice', v)} placeholder="0" />
        </div>
      </div>
      {lineTotal > 0 ? <p className="text-right text-sm font-bold text-emerald mt-2">= {formatGnf(lineTotal)}</p> : null}
    </div>
  );
}
