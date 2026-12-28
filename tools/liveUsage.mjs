// Live check of T3's Usage page with the built dist/, in an agent-owned tab of
// General agent Chrome. T3 changes this page's markup without notice, and unit
// fixtures cannot see that: run it before shipping a change to usagePage.js,
// usageDither.js or their CSS, on app.t3.codes and nightly.app.t3.codes.
// Nothing is written to T3; dither-code settings live in a stub for this tab only.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { FETCH_ENDPOINTS, HOME_FEED_ENDPOINT } from "../src/hosts.js";
import { STORAGE_KEYS } from "../src/config.js";
import { connectCdp, parseArgs, wait } from "./cdp.mjs";

if (process.argv.includes("--help")) {
  console.log(`Run from the repository root after npm run build, with Node 22 or newer:
  node tools/liveUsage.mjs --cdp http://127.0.0.1:9334 --target <owned T3 tab's target id>

The tab must show T3's Usage page (/usage). It is reloaded first, and keeps the
build loaded afterwards for a visual check.`);
  process.exit(0);
}
const args = parseArgs();
for (const name of ["cdp", "target"]) assert.ok(args[name], `Missing --${name}`);

// Without a home feed (src/personal.js FEED_BASE) the panels have no pool graph.
const POOLS = HOME_FEED_ENDPOINT ? 2 : 0;
const feeds = {};
for (const url of FETCH_ENDPOINTS) {
  const response = await fetch(url).catch(() => null);
  feeds[url] = response?.ok ? await response.text() : null;
}
const css = await readFile(new URL("../dist/content.css", import.meta.url), "utf8");
const js = await readFile(new URL("../dist/content.js", import.meta.url), "utf8");

const cdp = await connectCdp(args.cdp);
let { sessionId } = await cdp.send("Target.attachToTarget", { targetId: args.target, flatten: true });
const evaluate = async (expression) => {
  const result = await cdp.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, sessionId);
  if (result.exceptionDetails) throw new Error(`Evaluation failed: ${JSON.stringify(result.exceptionDetails).slice(0, 400)}`);
  return result.result.value;
};
// As in liveRows.mjs: a fresh page, a fresh session, and the tab in front so frames run.
await cdp.send("Target.activateTarget", { targetId: args.target });
await cdp.send("Page.reload", {}, sessionId);
await cdp.send("Target.detachFromTarget", { sessionId });
await new Promise((resolve) => setTimeout(resolve, 3000));
({ sessionId } = await cdp.send("Target.attachToTarget", { targetId: args.target, flatten: true }));
const poll = (expression) => () => Promise.race([evaluate(expression), new Promise((resolve) => setTimeout(() => resolve(false), 2000))]).catch(() => false);
const tab = async (name, ready) => {
  await wait(poll(`(() => { const b = document.querySelector('button[data-slot="toggle"][title^="${name}"]'); if (!b) return false; if (b.getAttribute("aria-pressed") !== "true") b.click(); return true; })()`), `the ${name} tab`, { timeoutMs: 30000, intervalMs: 500 });
  await wait(poll(ready), `${name} renders`, { timeoutMs: 30000, intervalMs: 500 });
  await new Promise((resolve) => setTimeout(resolve, 800));
};
await tab("Limits", `[...document.querySelectorAll("section h2")].some((e) => e.textContent.trim() === "Codex")`);
assert.match(await evaluate("location.origin"), /^https:\/\/(nightly\.)?app\.t3\.codes$/, "Only a T3 tab");

await evaluate(`(() => {
  document.adoptedStyleSheets = [];
  const feeds = ${JSON.stringify(feeds)};
  const mem = new Map([[${JSON.stringify(STORAGE_KEYS.settings)}, { version: 3 }]]);
  const listeners = new Set();
  window.chrome = {
    runtime: { id: "t3plus-live-usage", lastError: undefined, getURL: (p) => "about:blank#" + p,
      sendMessage(message, callback) {
        const text = message.type === "t3plus/fetch-config" ? feeds[String(message.url)] : null;
        const response = text ? { ok: true, status: 200, text } : { ok: false, status: 404 };
        return new Promise((resolve) => setTimeout(() => { callback?.(response); resolve(response); }, 0));
      } },
    storage: { local: {
      async get(key) { return mem.has(key) ? { [key]: mem.get(key) } : {}; },
      async set(items) { const changes = {}; for (const [k, v] of Object.entries(items)) { changes[k] = { oldValue: mem.get(k), newValue: v }; mem.set(k, v); } for (const l of listeners) l(changes, "local"); },
      async remove(key) { mem.delete(key); } },
      onChanged: { addListener: (f) => listeners.add(f), removeListener: (f) => listeners.delete(f) } },
  };
  const style = document.createElement("style");
  style.textContent = ${JSON.stringify(css)};
  document.head.append(style);
})()`);
await evaluate(`${js}\n;0`);

await wait(poll(`document.querySelectorAll("[data-t3plus-limits-section]").length > 1 && document.querySelectorAll(".t3plus-limits-graph .t3plus-w-plot[data-t3plus-dithered]").length === ${POOLS}`), "the panels and their pool graphs", { timeoutMs: 20000 });
const limits = await evaluate(`["claude", "codex"].map((kind) => {
  const section = document.querySelector('[data-t3plus-limits-section="' + kind + '"]');
  const box = (el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; };
  const cards = [...section.children].filter((el) => el.getClientRects().length && el.querySelector('[class*="@container/pool"]'));
  const bars = [...section.querySelectorAll('button[aria-label]')].filter((b) => b.getClientRects().length && /% left/.test(b.getAttribute("aria-label")));
  return { kind, section: box(section), graph: box(section.querySelector(".t3plus-w-plot") ?? section.firstElementChild), cards: cards.map(box), names: cards.map((el) => el.firstElementChild.firstElementChild.textContent),
    bars: bars.length, legend: [...section.querySelectorAll('[class*="@container/pool"] button:not([aria-label])')].filter((b) => b.getClientRects().length).length,
    undithered: bars.filter((b) => !getComputedStyle(b.firstElementChild.firstElementChild).maskImage.includes("svg")).length,
    clipped: bars.filter((b) => [b.lastElementChild, ...[...b.lastElementChild.children].slice(1)].some((e) => e.scrollWidth > e.clientWidth + 1 && !/^Resets/.test(e.lastChild?.textContent ?? ""))).map((b) => b.getAttribute("aria-label")) };
})`);
console.log(JSON.stringify(limits, null, 1));
for (const p of limits) {
  assert.ok(!POOLS || p.graph.w > p.section.w * 0.9, `${p.kind}: the graph spans its section`);
  assert.ok(p.cards.length >= 2 && p.cards.every((c) => c.y >= p.graph.y + p.graph.h), `${p.kind}: the limits sit under the graph`);
  assert.equal(new Set(p.cards.map((c) => c.y)).size, 1, `${p.kind}: the limits sit side by side`);
  assert.ok(!p.names.some((n) => /fable|month/i.test(n)), `${p.kind}: Fable and monthly limits are left out`);
  assert.ok(p.bars > 0 && p.undithered === 0, `${p.kind}: every bar is dithered`);
  assert.equal(p.legend, 0, `${p.kind}: no duplicate account list`);
  assert.deepEqual(p.clipped, [], `${p.kind}: bar labels fit`);
}

for (const name of ["Tokens", "Cost"]) {
  await tab(name, `Boolean(document.querySelector("[data-t3plus-usage-plot][data-t3plus-dithered]"))`);
  const chart = await evaluate(`(() => { const plot = document.querySelector("[data-t3plus-usage-plot]").getBoundingClientRect(); return { w: plot.width, h: plot.height, themed: document.querySelectorAll("[data-t3plus-usage-page], [data-t3plus-limits-section], .t3plus-limits-graph").length }; })()`);
  console.log(name, JSON.stringify(chart));
  assert.ok(chart.w > 300 && chart.h > 100, `${name}: the chart keeps its size`);
  assert.equal(chart.themed, 0, `${name}: T3's own layout`);
}
// The slow range is loaded ahead of time, unseen; picking a range zooms to it.
await tab("Tokens", `Boolean(document.querySelector("[data-t3plus-usage-plot][data-t3plus-dithered]"))`);
await new Promise((resolve) => setTimeout(resolve, 3500));
const ranges = await evaluate(`(async () => {
  const button = (text) => [...document.querySelectorAll('button[data-slot="toggle"]')].find((b) => b.textContent.trim() === text);
  const line = () => document.querySelector('[data-t3plus-usage-plot] path[fill="none"][stroke]').getAttribute("d");
  const canvas = document.querySelector(".t3plus-usage-dither");
  const ink = () => { let h = 0; const d = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data; for (let i = 3; i < d.length; i += 97) h = (h * 31 + d[i]) | 0; return h; };
  const home = [...document.querySelectorAll('button[aria-pressed="true"]')].find((b) => /days|24h/.test(b.textContent)).textContent.trim();
  const out = { home };
  for (const text of [...["Past 24h", "7 days", "90 days", "30 days"].filter((t) => t !== home), home]) {
    const before = line(); const start = performance.now(); button(text).click();
    let drawn = null, last = start, slowest = 0; const looks = new Set();
    while (performance.now() - start < 1100) {
      const now = await new Promise((r) => requestAnimationFrame(r));
      if (drawn === null && line() !== before) drawn = Math.round(performance.now() - start);
      else if (drawn !== null) slowest = Math.max(slowest, now - last);
      last = now; looks.add(ink());
    }
    out[text] = { drawn, looks: looks.size, slowest: Math.round(slowest) };
  }
  return out;
})()`);
console.log("ranges", JSON.stringify(ranges));
for (const [text, r] of Object.entries(ranges)) {
  if (text === "home") continue;
  assert.ok(r.drawn !== null && r.drawn < 400, `${text}: opens at once`);
  assert.ok(r.looks >= 8, `${text}: zooms`);
}

await tab("Limits", `document.querySelectorAll(".t3plus-limits-graph").length === ${POOLS}`);
console.log("Usage page: ok");
cdp.close();
