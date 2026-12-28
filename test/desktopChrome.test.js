import assert from "node:assert/strict";
import { test } from "node:test";
import { exportAll, importAll } from "../src/backup.js";
import { createRuntime, createStorage } from "../src/desktop/chrome.js";
import { createMemoryStore, openPageStore } from "../src/desktop/pageStore.js";
import { createRuntimeFetcher } from "../src/remoteConfig.js";
import { createKeyStore } from "../src/storage.js";

const storage = () => createStorage(createMemoryStore());

test("get, set and remove behave like chrome.storage.local for the calls dither-code makes", async () => {
  const { local } = storage();
  assert.deepEqual(await local.get("a"), {});
  await local.set({ a: { n: 1, gone: undefined }, b: [2], c: undefined });
  assert.deepEqual(await local.get("a"), { a: { n: 1 } });
  assert.deepEqual(await local.get(["a", "b", "c", "missing"]), { a: { n: 1 }, b: [2] });
  const read = await local.get("a");
  read.a.n = 9;
  assert.deepEqual(await local.get("a"), { a: { n: 1 } }, "callers get copies");
  await local.remove(["a", "missing"]);
  assert.deepEqual(await local.get(["a", "b"]), { b: [2] });
});

test("onChanged reports real changes only, with the value each write replaced", async () => {
  const { local, onChanged } = storage();
  const seen = [];
  const listener = (changes, area) => seen.push([area, changes]);
  onChanged.addListener(listener);
  await Promise.all([local.set({ a: 1 }), local.set({ a: 2, b: 1 }), local.set({ a: 2 })]);
  await local.remove(["a", "missing"]);
  assert.deepEqual(seen, [
    ["local", { a: { oldValue: undefined, newValue: 1 } }],
    ["local", { a: { oldValue: 1, newValue: 2 }, b: { oldValue: undefined, newValue: 1 } }],
    ["local", { a: { oldValue: 2, newValue: undefined } }],
  ]);
  onChanged.removeListener(listener);
  await local.set({ a: 3 });
  assert.equal(seen.length, 3);
});

test("a failed write rejects and does not block the next one", async () => {
  const store = createMemoryStore();
  const { local } = createStorage({ ...store, set: async (entries) => { if (entries[0][0] === "bad") throw new Error("full"); return store.set(entries); } });
  await assert.rejects(local.set({ bad: 1 }), /full/);
  await local.set({ good: 1 });
  assert.deepEqual(await local.get(["bad", "good"]), { good: 1 });
});

test("dither-code's stores, export and import run on it", async () => {
  const from = storage();
  const to = storage();
  const key = "t3plus.settings.v1";
  const values = [];
  const store = createKeyStore(to.local, to.onChanged, key, (value) => value ?? null);
  store.subscribe((value) => values.push(value));
  await from.local.set({ [key]: { version: 2 } });
  await importAll(to.local, await exportAll(from.local, "1.2.3"));
  assert.deepEqual(await store.load(), { version: 2 });
  assert.deepEqual(values, [{ version: 2 }]);
});

test("without IndexedDB, values last until the reload instead of failing", async () => {
  const warnings = [];
  const store = openPageStore({ console: { warn: (text) => warnings.push(text) } });
  await store.set([["a", 1]]);
  assert.deepEqual(await store.get(["a", "b"]), [1, undefined]);
  assert.equal(warnings.length, 1);
});

test("the runtime serves dither-code's own files and refuses every message", async () => {
  const runtime = createRuntime("1.2.3");
  assert.equal(runtime.getURL("assets/x.svg"), "/t3plus/assets/x.svg");
  assert.equal(runtime.getURL("/assets/x.svg"), "/t3plus/assets/x.svg");
  assert.equal(runtime.getManifest().version, "1.2.3");
  assert.ok(runtime.id);
  assert.equal((await runtime.sendMessage({ type: "t3plus/calendar" })).ok, false);
  const reply = await createRuntimeFetcher(runtime)("https://files.example.com/t3plus.json");
  assert.deepEqual([reply.ok, reply.status], [false, 0]);
  assert.match(reply.error, /desktop app/);
});
