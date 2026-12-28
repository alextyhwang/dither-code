import assert from "node:assert/strict";
import { test } from "node:test";
import { JSDOM } from "jsdom";
import { axisTop, parseAmount, pointsPerDay, preloadRanges, zoomFrame } from "../src/usageRanges.js";
import { createUsageDither } from "../src/usageDither.js";

const RANGES = ["Past 24h", "7 days", "30 days", "90 days"];
const line = (steps, y) => `M0,${y}${Array.from({ length: steps }, (_, i) => ` C${[0, 0, 1].map((k) => `${((i + k) / steps) * 960},${y}`).join(" ")}`).join("")}`;
/** T3's ranges and chart. T3 renders a click in a microtask and loads Past 24h only when it is picked. */
function page(shown = "30 days") {
  const dom = new JSDOM(`<div id="ranges">${RANGES.map((r) => `<button data-slot="toggle" title="${r} (key)" aria-pressed="${r === shown}">${r}</button>`).join("")}</div>
    <div><div><span style="top: 100%">0</span><span style="top: 50%">1B</span></div><div id="plot"><svg viewBox="0 0 960 260" preserveAspectRatio="none"><path fill="none" stroke="#d97757" d="${line(29, 130)}"></path></svg></div></div>`, { pretendToBeVisual: true });
  const doc = dom.window.document;
  const picked = [];
  for (const button of doc.querySelectorAll("button")) button.addEventListener("click", () => {
    picked.push(button.textContent);
    queueMicrotask(() => { for (const b of doc.querySelectorAll("button")) b.setAttribute("aria-pressed", String(b === button)); });
  });
  const on = () => doc.querySelector('[aria-pressed="true"]').textContent;
  return { dom, doc, picked, on };
}

test("every other range is picked, then the shown one again, without giving the browser a chance to paint", async () => {
  const { dom, doc, picked, on } = page();
  let tasks = 0;
  const timer = setInterval(() => { tasks += 1; }, 0);
  assert.equal(await preloadRanges(doc), true);
  clearInterval(timer);
  assert.deepEqual(picked, ["90 days", "7 days", "Past 24h", "30 days"]);
  assert.equal(on(), "30 days");
  assert.equal(tasks, 0, "all in microtasks");
  dom.window.close();
  const day = page("Past 24h");
  assert.equal(await preloadRanges(day.doc), true);
  assert.equal(day.on(), "Past 24h");
  day.dom.window.close();
});

test("a T3 that is slow to switch is still put back on the range that was shown", async () => {
  const { dom, doc, on } = page();
  const slow = doc.querySelector("button");
  const switched = new Promise((resolve) => slow.addEventListener("click", (event) => {
    event.stopImmediatePropagation();
    dom.window.setTimeout(() => { for (const b of doc.querySelectorAll("button")) b.setAttribute("aria-pressed", String(b === slow)); resolve(); }, 90);
  }, true));
  assert.equal(await preloadRanges(doc), false);
  await switched; // T3 caught up late; now wait for the way back, however busy the computer is
  for (let i = 0; i < 100 && on() !== "30 days"; i += 1) await new Promise((r) => dom.window.setTimeout(r, 20));
  assert.equal(on(), "30 days");
  dom.window.close();
});

test("the chart's scale: amounts, the plot's top edge, and points per day", () => {
  assert.deepEqual(["6B", "$2,000.00", "400M", "0", "Nov 27"].map(parseAmount), [6e9, 2000, 4e8, 0, null]);
  const { dom, doc } = page();
  assert.equal(axisTop(doc.getElementById("plot")), 2e9);
  assert.equal(pointsPerDay(doc), 1);
  dom.window.close();
  const day = page("Past 24h");
  assert.equal(pointsPerDay(day.doc), 24);
  day.dom.window.close();
});

test("a zoom starts and ends on the two charts, and keeps shared days in place on one scale", () => {
  const series = (points) => [{ color: "c", points }];
  const month = { days: 30, top: 100, series: series([[0, 1], [0.8, 1], [1, 0.5]]) }; // the last 6 days climb to 50
  const week = { days: 6, top: 50, series: series([[0, 1], [1, 0]]) }; // the same 6 days
  const at = (p, x) => zoomFrame(month, week, p, 100)[0].points[Math.round(x * 100)][1];
  assert.ok(Math.abs(at(0, 0.9) - 0.75) < 1e-9);
  assert.ok(Math.abs(at(1, 0.5) - 0.5) < 1e-9);
  assert.ok(Math.abs(at(0, 1) - 0.5) < 1e-9 && Math.abs(at(1, 1)) < 1e-9, "today's value stays, its scale changes");
  const spans = [0, 0.5, 1].map((p) => zoomFrame(month, week, p, 100)[0].points.filter(([, y]) => y < 0.999).length);
  assert.ok(spans[0] < spans[1] && spans[1] < spans[2], "the climb widens steadily");
  assert.ok(zoomFrame(month, { ...week, series: [] }, 0.5)[0].points.every(([, y]) => y >= 0 && y <= 1), "a series only one range has");
});

test("picking a range zooms once, through T3's follow-up numbers, and reduced motion skips it", async () => {
  for (const reduced of [false, true]) {
    const { dom, doc } = page();
    const { window: win } = dom;
    win.matchMedia = () => ({ matches: reduced });
    let frames = 0;
    const raf = win.requestAnimationFrame.bind(win);
    win.requestAnimationFrame = (f) => raf((t) => { frames += 1; f(t); });
    const usage = createUsageDither(doc);
    usage.sync();
    const path = doc.querySelector("path");
    // Waits for frames, not for a fixed time: a busy computer draws fewer.
    const until = async (count) => { for (let i = 0; i < 100 && frames < count; i += 1) await new Promise((r) => win.setTimeout(r, 5)); };
    path.setAttribute("d", line(6, 100));
    await until(reduced ? Infinity : 1);
    const before = frames;
    path.setAttribute("d", line(6, 90));
    await until(reduced ? Infinity : before + 2);
    if (reduced) assert.equal(frames, 0);
    else assert.ok(before >= 1 && frames >= before + 2, `kept zooming (${before}, then ${frames} frames)`);
    usage.clear();
    const after = frames;
    await new Promise((r) => win.setTimeout(r, 50));
    assert.equal(frames, after, "stopped with dither-code");
    win.close();
  }
});
