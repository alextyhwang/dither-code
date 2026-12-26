// The pool chart's time axis: which part of the week is visible, and what that
// part contains. Zooming changes the visible times and the chart is drawn again
// for them. It is never a CSS scale of the painted chart, which stretched the
// dither cells into blocks and the labels with them. Pure functions, no DOM.

const HOUR = 3600000;
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** The closest view: one day of the week-long chart. */
export const MIN_SPAN = 1 / 7;
/** The whole week: the widest view. `start` and `span` are fractions of the chart's range. */
export const FULL_VIEW = Object.freeze({ start: 0, span: 1 });

/** Keeps a view between one day and the whole week, inside the chart's range. */
export function clampView({ start, span }) {
  const s = Math.max(MIN_SPAN, Math.min(1, span));
  return { start: Math.max(0, Math.min(1 - s, start)), span: s };
}

/** Zooms by `factor` (above 1 is closer), keeping the time at `anchor` (0..1 across the plot) in place. */
export function zoomView(view, factor, anchor) {
  const span = Math.max(MIN_SPAN, Math.min(1, view.span / factor));
  return clampView({ start: view.start + anchor * (view.span - span), span });
}

/** Moves the view by a fraction of the plot's width (positive is later). */
export const panView = (view, fraction) => clampView({ start: view.start + fraction * view.span, span: view.span });

const wheelPixels = (delta, mode) => delta * (mode === 1 ? 16 : mode === 2 ? 400 : 1);

/**
 * The view after a wheel event over a plot `width` px wide, or null when the
 * event is not the chart's. A trackpad pinch reaches Chromium as ctrl+wheel
 * with small deltas. A plain vertical wheel or two-finger scroll zooms too, so
 * a mouse works without a modifier. Sideways input pans once the view is
 * narrower than a week. At either bound, the page keeps its normal scroll.
 */
export function wheelView(view, event, anchor, width) {
  const dx = wheelPixels(event.deltaX || 0, event.deltaMode);
  const dy = wheelPixels(event.deltaY || 0, event.deltaMode);
  const shiftedSideways = event.shiftKey && !event.ctrlKey && !event.metaKey && dy !== 0;
  if (shiftedSideways) {
    if (view.span >= 1 || !(width > 0)) return null;
    const next = panView(view, dy / width);
    return next.start === view.start && next.span === view.span ? null : next;
  }
  const vertical = Math.abs(dy) >= Math.abs(dx) && dy !== 0;
  if ((event.ctrlKey || event.metaKey || vertical) && dy !== 0) {
    const delta = Math.max(-40, Math.min(40, dy));
    const next = zoomView(view, Math.exp(-delta * 0.01), anchor);
    return next.start === view.start && next.span === view.span ? null : next;
  }
  const sideways = event.shiftKey && !dx ? dy : Math.abs(dx) > Math.abs(dy) ? dx : 0;
  // The whole week has nowhere to pan to.
  if (!sideways || view.span >= 1 || !(width > 0)) return null;
  const next = panView(view, sideways / width);
  return next.start === view.start && next.span === view.span ? null : next;
}

/** The part of a time series inside [from, until], with interpolated ends. */
export function clipSeries(points, from, until) {
  const out = [];
  const at = (a, b, t) => ({ t, left: a.left + ((t - a.t) / (b.t - a.t)) * (b.left - a.left) });
  points.forEach((p, i) => {
    const prev = points[i - 1];
    if (prev && prev.t < from && p.t > from) out.push(at(prev, p, from));
    if (p.t >= from && p.t <= until) out.push(p);
    else if (prev && prev.t < until && p.t > until) out.push(at(prev, p, until));
  });
  return out;
}

/**
 * Axis labels for the visible times: weekdays for the week, then hours as the
 * view closes in, at most seven. An hour view always names its day.
 * @returns {{ t: number, frac: number, text: string }[]}
 */
export function axisTicks(from, until) {
  const span = until - from;
  const step = [3, 6, 12].find((h) => span / (h * HOUR) <= 7) ?? 24;
  const day = new Date(from);
  const ticks = [];
  for (let h = 0; ; h += step) {
    // Local wall-clock hours, so labels stay on the hour across a clock change.
    const d = new Date(day.getFullYear(), day.getMonth(), day.getDate(), h);
    const t = d.getTime();
    if (t > until) break;
    const frac = (t - from) / span;
    if (frac < 0.04 || frac > 0.96) continue;
    const hour = d.getHours();
    ticks.push({ t, frac, text: hour === 0 ? DAYS[d.getDay()] : `${hour % 12 || 12} ${hour < 12 ? "AM" : "PM"}` });
  }
  if (step < 24 && !ticks.some((tick) => new Date(tick.t).getHours() === 0)) {
    const first = ticks.find((tick) => tick.frac >= 0.1);
    if (first) first.text = `${DAYS[new Date(first.t).getDay()]} ${first.text}`;
  }
  return ticks;
}
