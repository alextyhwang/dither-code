import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_SETTINGS, IMAGE_SOURCES, STORAGE_KEYS, WALLPAPERS } from "../src/config.js";
import { access } from "node:fs/promises";
import { defaultSettings, normalizeSettings } from "../src/settings.js";
import { THEMES, themeOf, withTheme } from "../src/themes.js";
import { createApp, createDom, createFakeChromeStorage, settle, T3_APPEARANCE_HTML } from "./helpers.js";

test("every theme is valid settings, is found again after a save, and its picture is in the package", async () => {
  assert.equal(new Set(THEMES.map((t) => t.id)).size, THEMES.length);
  for (const theme of THEMES) {
    const saved = normalizeSettings(JSON.parse(JSON.stringify(withTheme(defaultSettings(), theme.id))));
    assert.equal(themeOf(saved), theme.id);
    if (theme.look.mode === "image") assert.ok(IMAGE_SOURCES.includes(theme.look.imageSource));
  }
  for (const { path } of WALLPAPERS) await access(new URL(`../${path}`, import.meta.url));
  assert.equal(themeOf(defaultSettings()), "glow", "a new install shows Glow");
  assert.equal(DEFAULT_SETTINGS.ownLook, null);
});

test("one's own look is kept while trying themes and comes back; other settings stay", () => {
  const mine = normalizeSettings({ version: 3, composerGradient: { accent: "#123456", intensity: 33, ditherStyle: "grain", matchColors: false }, glass: { strength: 20 }, demo: { enabled: true } });
  assert.equal(themeOf(mine), null);
  const wave = withTheme(mine, "wave");
  const planet = withTheme(wave, "planet");
  assert.equal(planet.composerGradient.matchColors, false, "Match colors is a separate choice");
  assert.equal(planet.demo.enabled, true);
  assert.deepEqual(planet.ownLook, { composerGradient: mine.composerGradient, glass: mine.glass }, "the second theme does not overwrite it");
  const back = withTheme(normalizeSettings(planet), "own");
  assert.deepEqual([back.composerGradient, back.glass], [mine.composerGradient, mine.glass]);
  assert.equal(withTheme(back, "own"), back, "already one's own");
  const fresh = withTheme(defaultSettings(), "coral");
  assert.equal(fresh.ownLook, null);
  assert.equal(withTheme(fresh, "own"), fresh, "nothing kept: start from the theme");
  assert.equal(withTheme(fresh, "nope"), fresh);
  const off = normalizeSettings({ version: 3, composerGradient: { enabled: false } });
  assert.equal(withTheme(off, "sunset").composerGradient.enabled, true, "picking a theme shows it");
  assert.equal(normalizeSettings({ ownLook: "x" }).ownLook, null);
  assert.equal(normalizeSettings({ ownLook: { glass: { strength: 900 } } }).ownLook.glass.strength, 100);
});

test("settings page: a tile sets the whole look, and Your own opens the controls and brings one's look back", async () => {
  const dom = createDom("/settings/appearance", T3_APPEARANCE_HTML);
  const doc = dom.window.document;
  const storage = createFakeChromeStorage();
  await storage.area.set({ [STORAGE_KEYS.settings]: { version: 3 } });
  const drawn = [];
  const { app } = createApp(dom, storage, { backdropRenderer: { update() {}, clear() {}, imageColor: async () => null, themeArt: async (canvas, theme, src) => { drawn.push([theme.id, src]); if (theme.id === "wave") throw new Error("no picture"); } } });
  await app.start();
  await settle();
  const panel = doc.getElementById("t3plus-appearance");
  assert.ok(panel, "the panel is on the page");
  const tile = (id) => panel.querySelector(`.t3plus-themes input[value="${id}"]`);
  const checked = () => [...panel.querySelectorAll(".t3plus-theme[data-checked] input")].map((i) => i.value);
  const rowOf = (title) => [...panel.querySelectorAll(".t3plus-row")].find((r) => r.querySelector(".t3plus-row-title")?.textContent === title);
  const open = () => ["Style", "Accent", "Wallpaper", "Image pixels", "Pixel size", "Intensity"].filter((t) => !rowOf(t).hidden);
  const pick = async (id) => { tile(id).checked = true; tile(id).dispatchEvent(new dom.window.Event("change", { bubbles: true })); await settle(); };
  const saved = async () => (await storage.area.get(STORAGE_KEYS.settings))[STORAGE_KEYS.settings];
  assert.deepEqual([checked(), open()], [["glow"], []]);
  assert.match(drawn.find(([id]) => id === "planet")[1], /wallpaper-planet\.webp/);
  await pick("planet");
  assert.deepEqual([checked(), open()], [["planet"], []]);
  assert.equal((await saved()).composerGradient.imageSource, "planet");
  await pick("own");
  assert.deepEqual([checked(), open()], [["own"], ["Style", "Wallpaper", "Image pixels", "Pixel size", "Intensity"]]);
  assert.equal((await saved()).composerGradient.imageSource, "planet", "starts from the theme that was on");
  await app.actions.setIntensity(12);
  await settle();
  await pick("coral");
  assert.deepEqual([checked(), open()], [["coral"], []]);
  await pick("own");
  assert.deepEqual([(await saved()).composerGradient.intensity, (await saved()).composerGradient.imageSource], [12, "planet"]);
  await app.actions.setMode("half-circle");
  await settle();
  assert.deepEqual(open(), ["Style", "Accent", "Pixel size", "Intensity"]);
  app.stop();
});
