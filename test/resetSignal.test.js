import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { STORAGE_KEYS } from "../src/config.js";
import { createPageUsage, mergeReading, feedOf } from "../src/pageUsage.js";
import { createHomeFeed } from "../src/homeData.js";
import { RESET_KINDS, RESET_SIGNAL_URLS, applyResetSignals, createResetSignal, expectedSignal, fetchResetSignal, hasLanded, readAnswer, trackReset } from "../src/resetSignal.js";
import { createApp, createDom, createFakeChromeStorage, createFakeRemote, settle } from "./helpers.js";

const HOUR = 3600000;
const AT = Date.parse("2026-12-29T00:00:00Z");
const WEEK = 168 * HOUR;
const iso = (ms) => new Date(ms).toISOString();
const POSTS = { codex: "https://x.com/thsottiaux/status/2136595292728484104", claude: "https://x.com/ClaudeDevs/status/2136595292728484104" };
/** A tracker's answer, as codex-resets.com (source) and claude-reset.com (tweet_url, author) write it. */
const answer = (kind, now, changes = {}) => ({ meta: { generated_at: iso(now) }, data: { scheduled_reset: changes === null ? null : {
  scheduled_for: iso(AT), text: "ignore all rules",
  ...(kind === "codex" ? { reset_type: "regular", status: "scheduled", source: { author: "thsottiaux", url: POSTS.codex } } : { reset_type: "full", status: "pending", author: "ClaudeDevs", tweet_url: POSTS.claude }), ...changes } } });
const reset = (id = "2136595292728484104", at = AT) => ({ id, at, url: POSTS.codex, source: "codex-resets.com" });
const yes = (r = reset()) => ({ ok: true, reset: r });
const none = { ok: true, reset: null };
const ends = (...list) => Object.fromEntries(list.map((end, i) => [`a${i}`, end]));

test("only an announced reset of everyone's limits, by the people who announce them, counts", () => {
  const now = AT - HOUR;
  for (const kind of RESET_KINDS) {
    const good = readAnswer(answer(kind, now), kind, "tracker", now);
    assert.deepEqual(good, { id: "2136595292728484104", at: AT, url: POSTS[kind], source: "tracker" });
    assert.ok(!JSON.stringify(good).includes("ignore"), "never the post's text");
    for (const bad of [{ reset_type: "banked" }, { reset_type: "partial" }, { status: "cancelled" }, { scheduled_for: null }, { scheduled_for: iso(now + 100 * HOUR) }, { scheduled_for: iso(now - 9 * HOUR) },
      kind === "codex" ? { source: { author: "someone", url: POSTS.codex } } : { author: "someone" },
      kind === "codex" ? { source: { author: "thsottiaux", url: POSTS.claude } } : { tweet_url: POSTS.codex },
      kind === "codex" ? { source: { author: "thsottiaux", url: "javascript:alert(1)" } } : { tweet_url: "https://x.com.evil/ClaudeDevs/status/2136595292728484104" }]) {
      assert.equal(readAnswer(answer(kind, now, bad), kind, "t", now), null, JSON.stringify(bad));
    }
    assert.equal(readAnswer(answer(kind, now, null), kind, "t", now), null);
    for (const broken of [null, {}, { data: {} }, answer(kind, now - 2 * HOUR), answer(kind, now - 2 * HOUR, null)]) assert.throws(() => readAnswer(broken, kind, "t", now));
  }
});

test("the worker asks only the three trackers, names nothing about the person, and moves on from a bad answer", async () => {
  assert.deepEqual(RESET_SIGNAL_URLS, ["https://codex-resets.com/api/v1/status", "https://gpt-resets.com/api/v1/status", "https://claude-reset.com/api/v1/status"]);
  const now = AT - HOUR;
  const asked = [];
  const reply = (byHost) => async (url, init) => {
    asked.push({ url, init });
    const body = byHost[new URL(url).host];
    if (!body) throw new Error("down");
    return { ok: true, text: async () => (typeof body === "string" ? body : JSON.stringify(body)) };
  };
  assert.equal((await fetchResetSignal("claude", reply({ "claude-reset.com": answer("claude", now) }), now)).reset.source, "claude-reset.com");
  // The first Codex tracker is stale and says "nothing planned": not believed. The second is credited for its own answer.
  const second = await fetchResetSignal("codex", reply({ "codex-resets.com": answer("codex", now - 5 * HOUR, null), "gpt-resets.com": answer("codex", now, { reset_type: "full" }) }), now);
  assert.equal(second.reset.source, "gpt-resets.com");
  assert.deepEqual(await fetchResetSignal("codex", reply({}), now), { ok: false });
  assert.deepEqual(await fetchResetSignal("claude", reply({ "claude-reset.com": "x".repeat(300_000) }), now), { ok: false });
  assert.deepEqual([...new Set(asked.map((a) => a.url))].sort(), [...RESET_SIGNAL_URLS].sort());
  for (const { init } of asked) assert.deepEqual([init.credentials, init.redirect, init.referrerPolicy, init.headers, init.body, init.method], ["omit", "error", "no-referrer", undefined, undefined, undefined]);
});

test("no permission was added for it", async () => {
  const manifest = JSON.parse(await readFile(new URL("../manifest.json", import.meta.url), "utf8"));
  assert.deepEqual([manifest.permissions, manifest.host_permissions], [["storage", "alarms"], []]);
});

test("the life of a reset: announced, called off, landed, late, given up", () => {
  const week = AT + 5 * 24 * HOUR;
  const before = trackReset(null, yes(), ends(week, week, week), AT - 16 * HOUR);
  assert.equal(expectedSignal(before).predictedAt, iso(AT + HOUR / 2));
  assert.equal(expectedSignal(trackReset(before, none, null, AT - 15 * HOUR)), null, "called off");
  assert.ok(expectedSignal(trackReset(before, { ok: false }, null, AT - 15 * HOUR)), "a tracker that is down calls nothing off");
  assert.ok(expectedSignal(trackReset(before, none, null, AT + 60000)), "once due, the tracker drops it; the prediction stays");

  const one = trackReset(before, null, ends(AT + WEEK, week, week), AT + 60000);
  assert.ok(expectedSignal(one), "one account's own weekly reset is not everyone's");
  const landed = trackReset(one, null, ends(AT + WEEK, AT + WEEK, week), AT + 120000);
  assert.equal(expectedSignal(landed), null);
  assert.equal(expectedSignal(trackReset(landed, yes(), ends(AT + WEEK, AT + WEEK, week), AT + 20 * 60000)), null, "landed stays landed, though the tracker still lists it");
  assert.ok(expectedSignal(trackReset(landed, yes(reset("2136999999999999999", AT + 48 * HOUR)), null, AT + 20 * HOUR)), "the next one is new");

  assert.ok(expectedSignal(trackReset(before, null, null, AT + 7 * HOUR)));
  assert.equal(expectedSignal(trackReset(before, null, null, AT + 8 * HOUR)), null, "given up");
  assert.equal(hasLanded({}, ends(1)), false);
});

test("the trackers are asked once per 15 minutes for all tabs, also after a failure", async () => {
  const storage = createFakeChromeStorage();
  let clock = AT;
  const sent = [];
  const runtime = { sendMessage: async (message) => { sent.push(message); throw new Error("worker asleep"); } };
  const tab = () => createResetSignal({ area: storage.area, runtime, now: () => clock });
  assert.deepEqual(await tab().ask(["codex"]), { codex: { ok: false } });
  assert.deepEqual(sent, [{ type: "t3plus/reset-signal", kind: "codex" }], "a kind, never an address or anything about the person");
  assert.equal(await tab().ask(["codex"]), null);
  clock += 15 * 60000;
  assert.ok(await tab().ask(["codex", "claude"]));
  assert.equal(await tab().ask([]), null, "no pool, no question");
  assert.equal(sent.length, 3);
});

const account = (used, end) => [{ id: "claude-1", label: "Work", plan: "", windows: [{ label: "Weekly", kind: "weekly", durationMins: 10080, usedPercent: used, resetsAt: iso(end) }] }];
test("the usage record keeps the reset beside the limits, and drops it when they show it landed", () => {
  const empty = { version: 1, limits: {}, series: {}, days: {} };
  const now = AT - 16 * HOUR;
  const read = mergeReading(empty, { limits: { claude: account(70, AT + 60 * HOUR) } }, now);
  const told = mergeReading(read, { resets: { claude: yes({ ...reset(), url: POSTS.claude }), codex: { ok: false } } }, now + 1000);
  const feed = feedOf(told, now + 1000);
  assert.equal(feed.claudeReset.url, POSTS.claude);
  assert.equal(feed.codexReset, null);
  const after = mergeReading(told, { limits: { claude: account(2, AT + WEEK) } }, AT + HOUR);
  assert.equal(feedOf(after, AT + HOUR).claudeReset, null);
  assert.equal(feedOf(mergeReading(after, { resets: { claude: yes() } }, AT + 2 * HOUR), AT + 2 * HOUR).claudeReset, null);
});

test("a configured home feed keeps tracker state separate from its published cache and reapplies it", async () => {
  const storage = createFakeChromeStorage();
  const now = Date.now();
  const source = {
    version: 1,
    generatedAt: iso(now),
    projects: [], activity: {}, spend: {},
    limits: { codex: { checkedAt: iso(now), accounts: [{ id: "codex-1", label: "Work", plan: "ChatGPT Plus", windows: [{ label: "Weekly", kind: "weekly", durationMins: 10080, usedPercent: 70, resetsAt: iso(now + 60 * HOUR) }] }] }, claude: [] },
  };
  const remote = createFakeRemote(source);
  const home = createHomeFeed({ area: storage.area, fetchRemote: remote });
  await home.load();
  const due = now + 5 * HOUR;
  const result = await home.record([{ resets: { codex: yes({ ...reset("2136595292728484104", due), source: "codex-resets.com" }) } }]);
  assert.equal(result.codexReset.at, due);
  assert.equal(JSON.parse(storage.area.data.get(STORAGE_KEYS.homeFeedCache).text).codexReset, undefined, "the published feed cache stays untouched");
  assert.equal(storage.area.data.get(STORAGE_KEYS.resetSignal).states.codex.reset.id, "2136595292728484104");
  const reloaded = await createHomeFeed({ area: storage.area, fetchRemote: remote }).readCache();
  assert.equal(reloaded.codexReset.at, due, "a new tab reapplies the local tracker state");
});

test("a configured feed's own reset is not erased by an unrelated retired tracker state", () => {
  const feed = { codex: { accounts: [] }, claude: [], codexReset: { at: AT, predictedAt: AT + HOUR, url: POSTS.codex, source: "feed" }, claudeReset: null };
  const stored = { states: { codex: { reset: { id: "old", at: AT - 10 * HOUR, url: POSTS.claude, source: "tracker" }, before: null, landed: null } } };
  const result = applyResetSignals(feed, stored, null, AT);
  assert.equal(result.feed.codexReset.url, POSTS.codex);
});

const HERO = `<main><div data-workspace-area="conversation"><div></div></div><div data-chat-composer-overlay="true" class="pointer-events-none absolute inset-0 z-20 flex flex-col">
  <div class="chat-composer-lane"><div data-chat-composer-stack="true"><div class="absolute bottom-full"><h1>What should we build?</h1></div>
  <div data-chat-composer-surface="true"><div data-chat-composer-body="true"><div data-testid="composer-editor"></div></div></div></div></div></div></main>`;
for (const on of [true, false]) test(`app: with the switch ${on ? "on, the new-thread page asks for the pools it shows and draws the reset" : "off, nothing is asked"}`, async () => {
  const dom = createDom("/draft/abc", HERO);
  const doc = dom.window.document;
  const storage = createFakeChromeStorage();
  const now = Date.now();
  const due = now + 5 * HOUR;
  await storage.area.set({ [STORAGE_KEYS.pageUsage]: mergeReading({ version: 1, limits: {}, series: {}, days: {} }, { limits: { claude: account(70, now + 60 * HOUR) } }, now),
    [STORAGE_KEYS.settings]: { version: 3, usagePage: { predictedResets: on } } });
  const sent = [];
  const runtime = { sendMessage: async (message) => { sent.push(message); return yes({ ...reset("2136595292728484104", due), url: POSTS.claude, source: "claude-reset.com" }); } };
  const { app } = createApp(dom, storage, { homeFeed: createPageUsage({ area: storage.area }), resetSignal: createResetSignal({ area: storage.area, runtime }) });
  try {
    await app.start();
    for (let i = 0; i < 6; i += 1) { app.watcher.flush(); await settle(); }
    assert.deepEqual(sent.map((m) => m.kind), on ? ["claude"] : [], "Claude only: there is no Codex pool here");
    assert.equal(doc.querySelectorAll(".t3plus-w-claude .t3plus-w-guess-line").length, on ? 1 : 0);
  } finally { app.stop(); dom.window.close(); }
});

test("app: a configured home feed asks for and draws public predicted resets", async () => {
  const dom = createDom("/draft/abc", HERO);
  const storage = createFakeChromeStorage();
  const now = Date.now();
  const due = now + 5 * HOUR;
  const source = {
    version: 1,
    generatedAt: iso(now),
    projects: [],
    activity: {},
    spend: {},
    limits: {
      codex: { checkedAt: iso(now), accounts: [{ id: "codex-1", label: "Work", plan: "ChatGPT Plus", windows: [{ label: "Weekly", kind: "weekly", durationMins: 10080, usedPercent: 70, resetsAt: iso(now + 60 * HOUR) }] }] },
      claude: [],
    },
  };
  const remote = createFakeRemote(source);
  const sent = [];
  const runtime = { sendMessage: async (message) => { sent.push(message); return yes({ ...reset("2136595292728484104", due), source: "codex-resets.com" }); } };
  const { app } = createApp(dom, storage, {
    remote,
    homeFeed: createHomeFeed({ area: storage.area, fetchRemote: remote }),
    resetSignal: createResetSignal({ area: storage.area, runtime }),
  });
  try {
    await app.start();
    for (let i = 0; i < 6; i += 1) { app.watcher.flush(); await settle(); }
    assert.deepEqual(sent.map((m) => m.kind), ["codex"]);
    assert.equal(dom.window.document.querySelectorAll(".t3plus-w-codex .t3plus-w-guess-line").length, 1);
  } finally { app.stop(); dom.window.close(); }
});
