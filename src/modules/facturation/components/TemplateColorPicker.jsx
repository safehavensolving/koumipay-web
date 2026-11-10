/**
 * Couleurs d'un modèle A4 — version web simplifiée de
 * components/documents/TemplateColorPicker.js : deux sélecteurs natifs
 * (principale / secondaire), saisie hexadécimale et les 12 palettes du mobile.
 */
import { useEffect, useState } from 'react';
import { normalizeHex, readableTextOn } from '../lib/colorUtils';

const PRESETS = [
  { label: 'Océan', accent: '#0EA5E9', secondary: '#E0F2FE' },
  { label: 'Forêt', accent: '#16A34A', secondary: '#DCFCE7' },
  { label: 'Rubis', accent: '#DC2626', secondary: '#FEE2E2' },
  { label: 'Violet', accent: '#7C3AED', secondary: '#EDE9FE' },
  { label: 'Soleil', accent: '#D97706', secondary: '#FEF3C7' },
  { label: 'Rose', accent: '#DB2777', secondary: '#FCE7F3' },
  { label: 'Ardoise', accent: '#475569', secondary: '#F1F5F9' },
  { label: 'Nuit', accent: '#1E3A5F', secondary: '#EFF6FF' },
  { label: 'Corail', accent: '#F97316', secondary: '#FFEDD5' },
  { label: 'Teal', accent: '#0D9488', secondary: '#CCFBF1' },
  { label: 'Bordeaux', accent: '#9F1239', secondary: '#FFE4E6' },
  { label: 'Kaki', accent: '#65A30D', secondary: '#ECFCCB' },
];

function HexField({ label, value, onChange }) {
  const [text, setText] = useState(value.replace('#', ''));
  useEffect(() => setText(value.replace('#', '')), [value]);
  return (
    <div className="flex items-center gap-2 rounded-xl border border-border p-2">
      <input
        type="color"
        aria-label={label}
        value={value.toLowerCase()}
        onChange={(e) => onChange(e.target.value.toUpperCase())}
        className="size-10 rounded-lg cursor-pointer border-0 bg-transparent p-0"
      />
      <div className="flex-1 min-w-0">
        <p className="text-xs text-muted">{label}</p>
        <div className="flex items-center text-sm font-mono text-navy">
          #
          <input
            value={text}
            maxLength={6}
            onChange={(e) => {
              const v = e.target.value.replace(/[^0-9a-fA-F]/g, '');
              setText(v);
              if (v.length === 6) onChange(`#${v.toUpperCase()}`);
            }}
            className="w-20 outline-none bg-transparent uppercase"
          />
        </div>
      </div>
    </div>
  );
}

export function TemplateColorPicker({ colorA, colorB, onChange, onReset, onApply, applyLabel = 'Sélectionner ce modèle' }) {
  const accent = normalizeHex(colorA) || '#16A34A';
  const secondary = normalizeHex(colorB) || '#DCFCE7';

  return (
    <div className="rounded-2xl border border-border p-4">
      <p className="text-[15px] font-semibold text-navy">🎨 Personnaliser les couleurs</p>
      <div className="grid sm:grid-cols-2 gap-2 mt-3">
        <HexField label="1 · Couleur principale" value={accent} onChange={(v) => onChange({ accent: v, accentSecondary: secondary })} />
        <HexField label="2 · Couleur secondaire" value={secondary} onChange={(v) => onChange({ accent, accentSecondary: v })} />
      </div>

      <p className="text-xs font-semibold text-muted mt-4 mb-2">Palettes prédéfinies</p>
      <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
        {PRESETS.map((p) => {
          const active = p.accent === accent && p.secondary === secondary;
          return (
            <button
              key={p.label}
              type="button"
              onClick={() => onChange({ accent: p.accent, accentSecondary: p.secondary })}
              className={`flex flex-col items-center gap-1 rounded-xl p-1.5 cursor-pointer ${active ? 'bg-light-gray' : 'hover:bg-light-gray'}`}
            >
              <span className="flex rounded-lg overflow-hidden border border-border">
                <span className="size-5" style={{ backgroundColor: p.accent }} />
                <span className="size-5" style={{ backgroundColor: p.secondary }} />
              </span>
              <span className="text-[11px]" style={{ color: active ? accent : '#64748b' }}>
                {p.label}
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex gap-2 mt-4">
        {onReset ? (
          <button
            type="button"
            onClick={onReset}
            className="rounded-xl border border-border px-4 py-2.5 text-sm font-semibold text-navy hover:bg-light-gray cursor-pointer"
          >
            ↺ Réinitialiser
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => onApply({ accent, accentSecondary: secondary })}
          className="flex-1 rounded-xl px-4 py-2.5 text-sm font-semibold cursor-pointer"
          style={{ backgroundColor: accent, color: readableTextOn(accent) }}
        >
          ✓ {applyLabel}
        </button>
      </div>
    </div>
  );
}
