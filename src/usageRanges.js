// The time ranges of T3's Usage chart (Past 24h, 7, 30 and 90 days): reading
// the one shown, loading the others ahead of time, and the zoom between two
// of them. The frame math is pure, so it is unit-tested without a canvas.

const RANGE = /^(?:past\s+)?(\d+)\s*(h|hours?|d|days?)$/i;
const SLOW_RANGE = 'button[data-slot="toggle"][title^="Past 24h"]';
export const PRELOAD_DELAY_MS = 700;
export const ZOOM_MS = 520;

const pressed = (group) => [...(group?.querySelectorAll('button[aria-pressed="true"]') ?? [])].find((b) => RANGE.test(b.textContent.trim())) ?? null;

/** Points per day in the shown range: T3 draws one an hour for a range in hours, else one a day. */
export function pointsPerDay(doc) {
  const match = RANGE.exec(pressed(doc.querySelector(SLOW_RANGE)?.parentElement)?.textContent.trim() ?? "");
  return match && /^h/i.test(match[2]) ? 24 : 1;
}

/** "6B", "$2,000.00", "400M" as a number, or null. */
export function parseAmount(text) {
  const match = /^\$?([\d,]*\.?\d+)\s*([KMBT]?)$/i.exec(String(text ?? "").trim());
  return match ? Number(match[1].replaceAll(",", "")) * { "": 1, K: 1e3, M: 1e6, B: 1e9, T: 1e12 }[match[2].toUpperCase()] : null;
}

/** The amount at the very top of the plot, from T3's axis labels beside it (each placed by `top: n%`), or null. */
export function axisTop(plot) {
  let best = null;
  for (const label of plot.previousElementSibling?.querySelectorAll("span") ?? []) {
    const top = parseFloat(label.style.top) / 100;
    const value = parseAmount(label.textContent);
    if (value > 0 && top < 1) best = Math.max(best ?? 0, value / (1 - top));
  }
  return best;
}

/**
 * T3 asks its server for a range only when it is picked, which can take
 * seconds the first time (Past 24h always, the others on a busy server). This
 * picks each range in turn and returns to the one that was shown, all before
 * the browser can paint, so T3 loads and keeps them. Resolves to whether it did.
 */
export async function preloadRanges(doc) {
  const group = doc.querySelector(SLOW_RANGE)?.parentElement;
  const shown = pressed(group);
  if (!shown) return false;
  const isOn = (button) => button.getAttribute("aria-pressed") === "true";
  // T3 renders a click in a microtask. Microtasks run before the next paint.
  const settle = async (button) => { for (let i = 0; i < 50 && !isOn(button); i += 1) await null; };
  const others = [...group.querySelectorAll("button")].filter((b) => b !== shown && RANGE.test(b.textContent.trim()));
  // Past 24h last: it is the slow one, so the quick ones are asked for first.
  for (const button of others.reverse()) {
    button.click();
    await settle(button);
    if (isOn(button)) continue;
    // T3 took longer than expected: go back as soon as it has caught up, so the
    // viewer's own range is never left changed. Gives up after two seconds.
    const goBack = (tries) => {
      const late = isOn(button);
      if (!isOn(shown)) shown.click();
      if (!late && tries > 0 && button.isConnected) doc.defaultView.setTimeout(goBack, 20, tries - 1);
    };
    goBack(100);
    return false;
  }
  shown.click();
  await settle(shown);
  return isOn(shown);
}

/** `n` + 1 evenly spaced heights (0 at the baseline, in amounts per day) along a series. */
function sample(points, scale, from, to, n) {
  const out = new Float64Array(n + 1).fill(NaN);
  if (points.length < 2) return out;
  let i = 1;
  for (let k = 0; k <= n; k += 1) {
    const x = from + (k / n) * (to - from);
    if (x < points[0][0] - 1e-9 || x > points.at(-1)[0] + 1e-9) continue;
    while (i < points.length - 1 && points[i][0] < x) i += 1;
    const [x0, y0] = points[i - 1];
    const [x1, y1] = points[i];
    out[k] = (1 - (x1 === x0 ? y1 : y0 + ((x - x0) / (x1 - x0)) * (y1 - y0))) * scale;
  }
  return out;
}

/**
 * The chart partway (0..1) through a zoom between two ranges that end at the
 * same time. A view is { series, days, top }: the days its width covers and the
 * amount per day its full height stands for. Both are drawn on one time and
 * amount scale, which moves from the first view's to the second's; where both
 * have data, one turns into the other.
 */
export function zoomFrame(from, to, progress, samples = 240) {
  const between = (a, b) => a * (b / a) ** progress;
  const days = between(from.days, to.days);
  const top = between(from.top, to.top);
  const colors = [...new Set([...from.series, ...to.series].map((s) => s.color))];
  return colors.map((color) => {
    const heights = [from, to].map((view) => {
      const series = view.series.find((s) => s.color === color);
      return series ? sample(series.points, view.top, 1 - days / view.days, 1, samples) : new Float64Array(samples + 1);
    });
    const style = to.series.find((s) => s.color === color) ?? from.series.find((s) => s.color === color);
    const points = Array.from(heights[0], (a, k) => {
      const b = heights[1][k];
      const height = Number.isNaN(a) ? (Number.isNaN(b) ? 0 : b) : Number.isNaN(b) ? a : a + (b - a) * progress;
      return [k / samples, Math.max(0, Math.min(1, 1 - height / top))];
    });
    return { ...style, points };
  });
}

export const easeOut = (t) => 1 - (1 - t) ** 3;
