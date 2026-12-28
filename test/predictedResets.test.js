import assert from "node:assert/strict";
import { test } from "node:test";
import { parseHomeFeedText, poolModel } from "../src/homeData.js";
import { createHomeView } from "../src/homeWidgets.js";
import { createDom } from "./helpers.js";

const HOUR = 3600000;
const now = Date.UTC(2026, 11, 26, 8);
const AT = Date.UTC(2026, 11, 27);
const iso = (ms) => new Date(ms).toISOString();
const weekly = (usedPercent, resetsAt) => [{ label: "Weekly", kind: "weekly", durationMins: 10080, usedPercent, resetsAt: iso(resetsAt) }];
const RESET = { at: iso(AT), predictedAt: iso(AT + HOUR / 2), url: "https://x.com/thsottiaux/status/2136595292728484104", source: "codex-resets.com", checkedAt: iso(now) };
// Three Plus accounts: 40 + 50 + 90 = 180 of 300 left, falling 5 an hour.
const feed = (codexReset, burn = 5) => parseHomeFeedText(JSON.stringify({
  version: 1,
  limits: { claude: [{ id: "c", label: "Claude", windows: weekly(50, now + 40 * HOUR) }], codex: { accounts: [
    { id: "a", label: "A", plan: "Plus", windows: weekly(60, now + 6 * HOUR) },
    { id: "b", label: "B", plan: "Plus", windows: weekly(50, now + 30 * HOUR) },
    { id: "c", label: "C", plan: "Plus", windows: weekly(10, now + 60 * HOUR) },
  ] } },
  codexSeries: Array.from({ length: 25 }, (_, i) => [(now - (24 - i) * HOUR) / 1000, 180 + (24 - i) * burn, 300]),
  codexReset,
}));

test("an announced Codex reset fills the pool at its predicted time and moves later weekly resets a week on", () => {
  const pool = poolModel(feed(RESET), "codex", now, { ahead: 8 });
  const left = (t) => pool.projected.find((p) => p.t === t).left;
  assert.ok(left(AT) < 250, "not at the announced time");
  assert.equal(left(AT + HOUR / 2), 300);
  assert.deepEqual(pool.refills.map((r) => r.id), ["a"], "only A's own reset comes first; B's and C's are replaced");
  const [own, reset, next] = pool.resets;
  assert.equal(own.at, now + 6 * HOUR);
  assert.equal(pool.nextRefill, own);
  assert.equal(reset.at, AT + HOUR / 2);
  assert.ok(reset.predicted && reset.amount > 50 && reset.amount < 300, "what it adds, not the whole pool");
  assert.equal(next.at, AT + HOUR / 2 + 7 * 24 * HOUR);
  assert.ok(next.predicted);
  assert.equal(next.parts.length, 3);
  assert.ok(poolModel(feed(RESET), "claude", now).resets.every((g) => !g.predicted), "Claude is untouched");
});

test("a late reset stays due, then is given up; bad blocks are ignored", () => {
  const at = (t) => poolModel(feed(RESET), "codex", t).resets.find((g) => g.announced);
  assert.equal(at(AT + 10 * 60000).announced.late, false);
  const late = at(AT + 3 * HOUR);
  assert.equal(late.announced.late, true);
  assert.equal(late.at, AT + 3.5 * HOUR);
  assert.equal(at(AT + 8 * HOUR), undefined);
  for (const bad of [undefined, null, 5, {}, { ...RESET, at: "x" }, { ...RESET, predictedAt: iso(AT - HOUR) }]) assert.equal(feed(bad).codexReset, null);
  assert.equal(feed({ ...RESET, url: "javascript:alert(1)" }).codexReset.url, null);
});

for (const kind of ["codex", "claude"]) test(`${kind}: the pool card marks the reset as predicted, links its post, and the switch hides it at once`, () => {
  const url = kind === "codex" ? RESET.url : "https://x.com/ClaudeDevs/status/2136595292728484104";
  const reset = { ...RESET, url, source: kind === "codex" ? "codex-resets.com" : "claude-reset.com" };
  const of = (value) => {
    const base = feed(null);
    return kind === "codex" ? { ...base, codexReset: feed(value).codexReset } : { ...base, claude: base.codex.accounts, claudeSeries: base.codexSeries, claudeReset: feed(value).codexReset };
  };
  const name = kind === "codex" ? "Codex" : "Claude";
  const { document } = createDom("/usage", "").window;
  const view = createHomeView(document, { variant: "limits" });
  const render = (f, at = now, predictedResets = true) => view.update({ feed: f, kind, now: new Date(at), profile: null, predictedResets });
  const later = now + 7 * HOUR;
  render(of(reset), later);
  const labels = [...view.element.querySelectorAll(".t3plus-w-refill")];
  assert.equal(labels.length, 1);
  assert.equal(labels[0].textContent, "Predicted");
  assert.ok(labels[0].classList.contains("t3plus-w-guess"), "not drawn like a real reset");
  assert.match(labels[0].title, new RegExp(`^${name} reset for everyone, predicted ~.*\\nAnnounced for .*\\nEvery account's next weekly reset, predicted: ~.*Jan [23]`));
  assert.equal(view.element.querySelectorAll("path.t3plus-w-guess-line").length, 1);
  assert.equal(view.element.querySelectorAll("path.t3plus-w-line-guess").length, 1, "the graph after it has its own look");
  const next = view.element.querySelector("a.t3plus-w-next");
  assert.equal(next.href, url);
  assert.match(next.textContent, /^Predicted reset~\+\d+% ~.*, next weekly ~Jan [23]$/);
  render(of(reset), later, false);
  assert.equal(view.element.querySelector("[class*=guess], a.t3plus-w-next"), null, "off, in the same minute");
  render(of(reset), AT + 2 * HOUR);
  assert.match(view.element.querySelector(".t3plus-w-next").textContent, /reset due, next weekly ~Jan [23]$/);
  render(of(null), later);
  assert.equal(view.element.querySelector("[class*=guess], a.t3plus-w-next"), null);
  view.destroy();
});

test("a pool that only lasts because of the reset says so", () => {
  assert.equal(poolModel(feed(RESET, 8), "codex", now, { ahead: 2 }).needsReset, true);
  assert.equal(poolModel(feed(RESET, 1), "codex", now, { ahead: 2 }).needsReset, false);
});
