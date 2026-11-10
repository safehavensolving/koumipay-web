/** Copie de koumi-pay/src/utils/colorUtils.js (pur JS). */
function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

export function normalizeHex(value) {
  const raw = String(value || '').trim().replace('#', '').toUpperCase();
  if (raw.length === 3 && /^[0-9A-F]{3}$/i.test(raw)) {
    return `#${raw.split('').map((char) => char + char).join('')}`;
  }
  if (/^[0-9A-F]{6}$/i.test(raw)) {
    return `#${raw}`;
  }
  return null;
}

export function hexToRgb(hex) {
  const normalized = normalizeHex(hex) || '#000000';
  return {
    r: parseInt(normalized.slice(1, 3), 16),
    g: parseInt(normalized.slice(3, 5), 16),
    b: parseInt(normalized.slice(5, 7), 16),
  };
}

export function rgbToHex(r, g, b) {
  const toHex = (value) => clamp(Math.round(value), 0, 255).toString(16).padStart(2, '0').toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function rgbToHsv(r, g, b) {
  const rr = r / 255;
  const gg = g / 255;
  const bb = b / 255;
  const max = Math.max(rr, gg, bb);
  const min = Math.min(rr, gg, bb);
  const delta = max - min;

  let h = 0;
  if (delta !== 0) {
    if (max === rr) {
      h = ((gg - bb) / delta) % 6;
    } else if (max === gg) {
      h = (bb - rr) / delta + 2;
    } else {
      h = (rr - gg) / delta + 4;
    }
  }
  h = Math.round(h * 60);
  if (h < 0) {
    h += 360;
  }

  const s = max === 0 ? 0 : delta / max;
  const v = max;
  return { h, s, v };
}

export function hexToHsv(hex) {
  const { r, g, b } = hexToRgb(hex);
  return rgbToHsv(r, g, b);
}

export function hsvToRgb(h, s, v) {
  const hue = ((h % 360) + 360) % 360;
  const chroma = v * s;
  const x = chroma * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = v - chroma;

  let rr;
  let gg;
  let bb;

  if (hue < 60) {
    rr = chroma; gg = x; bb = 0;
  } else if (hue < 120) {
    rr = x; gg = chroma; bb = 0;
  } else if (hue < 180) {
    rr = 0; gg = chroma; bb = x;
  } else if (hue < 240) {
    rr = 0; gg = x; bb = chroma;
  } else if (hue < 300) {
    rr = x; gg = 0; bb = chroma;
  } else {
    rr = chroma; gg = 0; bb = x;
  }

  return {
    r: Math.round((rr + m) * 255),
    g: Math.round((gg + m) * 255),
    b: Math.round((bb + m) * 255),
  };
}

export function hsvToHex(h, s, v) {
  const { r, g, b } = hsvToRgb(h, s, v);
  return rgbToHex(r, g, b);
}

export function mixHex(baseHex, mixHexValue, weight = 0.5) {
  const base = hexToRgb(baseHex);
  const mix = hexToRgb(mixHexValue);
  const amount = clamp(weight, 0, 1);
  return rgbToHex(
    base.r + (mix.r - base.r) * amount,
    base.g + (mix.g - base.g) * amount,
    base.b + (mix.b - base.b) * amount
  );
}

export function darkenHex(hex, amount = 0.2) {
  return mixHex(hex, '#000000', amount);
}

export function lightenHex(hex, amount = 0.2) {
  return mixHex(hex, '#FFFFFF', amount);
}

export function readableTextOn(hex) {
  const { r, g, b } = hexToRgb(hex);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.68 ? '#0D1B2A' : '#FFFFFF';
}
