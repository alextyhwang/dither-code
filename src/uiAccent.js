// The interface's accent color, taken from the background theme: T3's send
// button, the Activity cells and dither-code's own switches follow the glow's
// color, or the main color of the picture. Pure functions, so they are tested
// without a canvas; backdropRenderer.js reads the picture's pixels.

const channel = (v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
/** WCAG relative luminance of [r, g, b] bytes. */
export const luminance = ([r, g, b]) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
const hex = (rgb) => `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
export const parseHex = (text) => (/^#[0-9a-f]{6}$/i.test(text ?? "") ? [1, 3, 5].map((i) => Number.parseInt(text.slice(i, i + 2), 16)) : null);

const HUES = 24;
/** A pixel this grey or dark says nothing about a picture's color. */
const MIN_CHROMA = 0.18;
/** At least this share of the picture must be colorful, or it has no main color. */
const MIN_SHARE = 0.02;

/**
 * The color a picture is remembered by, or null for a grey one: the hue with the
 * most vivid pixels (with its neighbours), averaged. Bright, strong pixels weigh
 * more than large dull areas.
 * @param {ArrayLike<number>} pixels RGBA bytes
 */
export function mainColor(pixels) {
  const bins = Array.from({ length: HUES }, () => ({ weight: 0, rgb: [0, 0, 0] }));
  const count = pixels.length / 4;
  let vivid = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    const rgb = [pixels[i], pixels[i + 1], pixels[i + 2]];
    const max = Math.max(...rgb);
    const spread = max - Math.min(...rgb);
    if (pixels[i + 3] < 128 || spread / 255 < MIN_CHROMA) continue;
    vivid += 1;
    const [r, g, b] = rgb;
    const hue = (max === r ? (g - b) / spread + 6 : max === g ? (b - r) / spread + 2 : (r - g) / spread + 4) % 6;
    const weight = (spread / 255) ** 1.5 * (max / 255);
    const bin = bins[Math.floor((hue / 6) * HUES) % HUES];
    bin.weight += weight;
    for (let c = 0; c < 3; c += 1) bin.rgb[c] += rgb[c] * weight;
  }
  if (!count || vivid / count < MIN_SHARE) return null;
  const around = (i) => [bins[(i + HUES - 1) % HUES], bins[i], bins[(i + 1) % HUES]];
  const total = (list) => list.reduce((sum, bin) => sum + bin.weight, 0);
  const best = around(bins.map((_, i) => i).reduce((a, b) => (total(around(b)) > total(around(a)) ? b : a)));
  return [0, 1, 2].map((c) => best.reduce((sum, bin) => sum + bin.rgb[c], 0) / total(best));
}

/** { color, foreground } that stay visible: lighter on a dark page or darker on a light one where needed, with the readable icon color on it. */
export function uiColors(rgb, dark) {
  const goal = dark ? 255 : 0;
  const page = dark ? 0.003 : 1;
  let color = [...rgb];
  for (let i = 0; i < 40 && contrast(luminance(color), page) < 3; i += 1) color = color.map((v) => v + (goal - v) * 0.06);
  return { color: hex(color), foreground: contrast(luminance(color), 1) >= 3 ? "#ffffff" : "#000000" };
}
