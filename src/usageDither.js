import { T3_SELECTORS } from "./config.js";
import { createDitherCanvas } from "./ditherChart.js";
import { PRELOAD_DELAY_MS, ZOOM_MS, axisTop, easeOut, pointsPerDay, preloadRanges, zoomFrame } from "./usageRanges.js";

// T3's Usage page chart (UsageProviderChart.tsx) in the widgets' dither style.
// T3 renders it with React as one SVG: gridlines, an area per provider, then a
// line per provider. dither-code never edits that SVG. It reads the line paths, paints
// the dithered fill on a canvas placed under the SVG, and marks the plot so
// CSS hides T3's own area and line paths (gridlines and the hover rule stay).
// Picking another time range zooms from the old one to the new (usageRanges.js).

/** Cubic segments sampled per segment: smooth enough at one cell per column. */
const SAMPLES = 12;

/**
 * Points (fractions of the viewBox) along an "M x,y C ... C ..." path, the only
 * shape T3's chart emits. Returns [] for anything else.
 * @returns {[number, number][]}
 */
export function samplePath(d, width, height) {
  const head = /^\s*M\s*(-?[\d.]+)[\s,]+(-?[\d.]+)/.exec(d ?? "");
  if (!head || !width || !height) return [];
  let x0 = Number(head[1]);
  let y0 = Number(head[2]);
  const points = [[x0 / width, y0 / height]];
  for (const seg of d.slice(head[0].length).matchAll(/C\s*([^C]+)/g)) {
    const n = seg[1].trim().split(/[\s,]+/).map(Number);
    if (n.length !== 6 || n.some((v) => !Number.isFinite(v))) return [];
    const [x1, y1, x2, y2, x3, y3] = n;
    for (let i = 1; i <= SAMPLES; i += 1) {
      const t = i / SAMPLES;
      const u = 1 - t;
      const x = u * u * u * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3;
      const y = u * u * u * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3;
      points.push([x / width, y / height]);
    }
    x0 = x3;
    y0 = y3;
  }
  return points.length > 1 ? points : [];
}

/** The series in one of T3's chart SVGs, heaviest first (T3's paint order). */
export function readUsageSeries(svg) {
  const [, , width, height] = (svg.getAttribute("viewBox") ?? "").split(/[\s,]+/).map(Number);
  return [...svg.querySelectorAll('path[fill="none"][stroke]')]
    .map((path) => ({ points: samplePath(path.getAttribute("d"), width, height), color: path.getAttribute("stroke"), fillAlpha: 0.6 }))
    .filter((s) => s.points.length > 1);
}

const LINES = 'path[fill="none"][stroke]';

export function createUsageDither(doc) {
  const win = doc.defaultView;
  const charts = new Map(); // T3's chart <svg> -> { dither, signature, view, frame, observer }
  let preload = null; // the timer, once per visit to the page
  let held = false; // the preload is switching T3 to another range and back, unseen

  function stopZoom(entry) {
    if (entry.frame !== null) win.cancelAnimationFrame(entry.frame);
    entry.frame = null;
  }

  function drop(svg, entry) {
    stopZoom(entry);
    entry.observer?.disconnect();
    entry.dither.disconnect();
    const plot = entry.dither.canvas.parentElement;
    entry.dither.canvas.remove();
    plot?.removeAttribute("data-t3plus-dithered");
    plot?.removeAttribute("data-t3plus-usage-plot");
    charts.delete(svg);
  }

  /** What the chart shows: its series, the days it covers and the amount per day at its top edge. */
  function readView(svg) {
    const series = readUsageSeries(svg);
    const steps = (svg.querySelector(LINES)?.getAttribute("d").match(/C/g) ?? []).length;
    const perDay = pointsPerDay(doc);
    const top = axisTop(svg.parentElement);
    return { series, days: steps / perDay, top: top === null ? null : top * perDay };
  }

  function zoom(entry, from) {
    const start = win.performance.now();
    const step = (now) => {
      const t = Math.max(0, Math.min(1, (now - start) / ZOOM_MS));
      entry.frame = t < 1 ? win.requestAnimationFrame(step) : null;
      entry.dither.setSeries(t < 1 ? zoomFrame(from, entry.view, easeOut(t)) : entry.view.series);
    };
    step(start);
  }

  function update(svg, entry) {
    const signature = [...svg.querySelectorAll(LINES)].map((p) => `${p.getAttribute("stroke")}|${p.getAttribute("d")}`).join("\n");
    if (entry.signature === signature) {
      // No-op unless the pixel ratio or cell size changed (size: its ResizeObserver).
      if (entry.frame === null) entry.dither.refresh();
      return;
    }
    const from = entry.view;
    entry.signature = signature;
    entry.view = readView(svg);
    // More numbers for the range being zoomed to (T3 adds each machine's as it
    // arrives): the running zoom heads for them.
    if (entry.frame !== null && from.days === entry.view.days && entry.view.top) return;
    stopZoom(entry);
    const zooms = from && from.days > 0 && entry.view.days > 0 && from.days !== entry.view.days && from.top && entry.view.top
      && !win.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (zooms) zoom(entry, from);
    else entry.dither.setSeries(entry.view.series);
  }

  async function loadAhead() {
    held = true;
    try {
      await preloadRanges(doc);
    } finally {
      held = false;
      for (const [svg, entry] of charts) if (svg.isConnected) update(svg, entry);
    }
  }

  return {
    /** Cheap when nothing changed: compares path data, repaints only on a change. */
    sync() {
      if (held) return;
      for (const [svg, entry] of charts) if (!svg.isConnected || entry.dither.canvas.parentElement !== svg.parentElement) drop(svg, entry);
      const found = doc.querySelectorAll(T3_SELECTORS.usageChart);
      for (const svg of found) {
        const plot = svg.parentElement;
        if (!plot) continue;
        let entry = charts.get(svg);
        if (!entry) {
          entry = { dither: createDitherCanvas(doc, [], { className: "t3plus-usage-dither" }), signature: null, view: null, frame: null, observer: null };
          charts.set(svg, entry);
          plot.setAttribute("data-t3plus-usage-plot", "");
          // First child, so it paints under the SVG; React only appends after it.
          plot.prepend(entry.dither.canvas);
          // T3 redraws by changing the paths, which the page watcher does not see:
          // follow it before the next paint, so a new range never flashes the old one.
          const own = entry;
          entry.observer = new win.MutationObserver(() => { if (!held && svg.isConnected) update(svg, own); });
          entry.observer.observe(svg, { childList: true, subtree: true, attributes: true, attributeFilter: ["d"] });
        }
        update(svg, entry);
      }
      if (!found.length) {
        win.clearTimeout(preload);
        preload = null;
      } else preload ??= win.setTimeout(loadAhead, PRELOAD_DELAY_MS);
    },
    /** Runs `work`, which shows other tabs or ranges and returns before a paint, without following it. */
    async hold(work) {
      held = true;
      try {
        return await work();
      } finally {
        held = false;
        this.sync();
      }
    },
    /** Puts T3's chart back exactly as it was (dither-code stopped). */
    clear() {
      win.clearTimeout(preload);
      preload = null;
      for (const [svg, entry] of charts) drop(svg, entry);
    },
  };
}
