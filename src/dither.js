import { bayerMatrix } from "./ditherMath.js";

// A tiny, deterministic 8x8 Bayer ordered-dither texture. It is generated
// once as an SVG tile and reused by CSS, so there is no canvas, animation, or
// per-frame work in the page. Ordered Bayer dithering breaks up smooth
// gradients without introducing noise shimmer or a large image dependency.

// Indexed [x][y]: the tile is the transpose of the backdrop's pattern.
const BAYER_8 = bayerMatrix(8);

const rects = BAYER_8.flatMap((_, y) =>
  BAYER_8.map((column, x) => {
    const threshold = column[y];
    const opacity = (0.025 + (threshold / 63) * 0.16).toFixed(3);
    return `<rect x="${x}" y="${y}" width="1" height="1" fill="#fff" opacity="${opacity}"/>`;
  }),
).join("");

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8" viewBox="0 0 8 8" shape-rendering="crispEdges">${rects}</svg>`;

export const BAYER_DITHER_DATA_URL = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;


/**
 * An 8x8 ordered-dither mask: the Bayer cells whose threshold is under
 * `density` (0..1) are opaque, the rest clear. The heatmap draws each day's
 * square through one, so a busier day lights more pixels on the same grid as
 * the backdrop and the charts.
 */
export function bayerMaskUrl(density) {
  const d = Math.max(0, Math.min(1, density));
  const cells = BAYER_8.flatMap((column, x) => column.flatMap((threshold, y) => ((threshold + 0.5) / 64 < d ? [`M${x} ${y}h1v1h-1z`] : [])));
  const body = cells.length ? `<path d="${cells.join("")}"/>` : "";
  const tile = `<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8" viewBox="0 0 8 8" shape-rendering="crispEdges">${body}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(tile)}")`;
}

/**
 * A mask for bars of any height: solid pixels along the top edge, thinning
 * downward like the area under the charts' lines, then an even `floor`. Rows
 * are dither cells, so it only repeats sideways.
 */
export function ditherFadeMaskUrl({ rows = 32, depth = 12, floor = 0.36 } = {}) {
  let d = "";
  for (let y = 0; y < rows; y += 1) {
    const density = Math.max(floor, 1 - (y / depth) * (1 - floor));
    for (let x = 0; x < 8; x += 1) if ((BAYER_8[x][y & 7] + 0.5) / 64 < density) d += `M${x} ${y}h1v1h-1z`;
  }
  const tile = `<svg xmlns="http://www.w3.org/2000/svg" width="8" height="${rows}" viewBox="0 0 8 ${rows}" shape-rendering="crispEdges"><path d="${d}"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(tile)}")`;
}

/** Heatmap pixel density per activity level (0 = no activity, a faint grid). */
export const HEAT_DENSITY = Object.freeze([0.25, 0.34, 0.56, 0.78, 1]);
