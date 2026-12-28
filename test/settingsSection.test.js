import assert from "node:assert/strict";
import { test } from "node:test";
import { STORAGE_KEYS, T3PLUS } from "../src/config.js";
import { createApp, createDom, createFakeChromeStorage, settle, T3_APPEARANCE_HTML, sidebarHtml } from "./helpers.js";

// T3's Settings sidebar, as on app.t3.codes (ui/sidebar.tsx menu items).
const navItem = (path, label, active = false) => `
  <li data-slot="sidebar-menu-item" class="group/menu-item relative">
    <button type="button" class="peer/menu-button flex h-8 data-[active=true]:font-medium" data-slot="sidebar-menu-button"
      data-settings-section="${path}" data-active="${active}" role="treeitem"><svg></svg><span>${label}</span></button>
  </li>`;
const SETTINGS_HTML = `
  <div role="tree" aria-label="Settings sections"><ul data-slot="sidebar-menu" id="nav">
    ${navItem("/settings/general", "General")}
    ${navItem("/settings/appearance", "Appearance", true)}
    ${navItem("/settings/chat", "Chat")}
  </ul></div>
  ${T3_APPEARANCE_HTML}`;

const click = (dom, el) => el.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
const navButton = (doc) => doc.querySelector("[data-t3plus-settings-nav]");

test("dither-code has its own Settings entry after Appearance and opens as its own section", async () => {
  const dom = createDom("/settings/appearance", SETTINGS_HTML);
  const doc = dom.window.document;
  const { app } = createApp(dom);
  await app.start();

  const button = navButton(doc);
  assert.ok(button, "nav entry inserted");
  assert.equal(button.textContent, "dither-code");
  const items = [...doc.querySelectorAll("#nav > li")];
  assert.equal(items.indexOf(button.closest("li")), 2, "right after Appearance");
  assert.equal(button.className, doc.querySelector('[data-settings-section="/settings/appearance"]').className, "copies T3's classes");
  assert.equal(doc.getElementById(T3PLUS.panelId), null, "panel waits for the entry");

  click(dom, button);
  const panel = doc.getElementById(T3PLUS.panelId);
  assert.ok(panel, "panel shown");
  assert.equal(panel.parentElement.id, "page-container");
  assert.ok(doc.documentElement.hasAttribute(T3PLUS.settingsAttr));
  assert.equal(button.getAttribute("data-active"), "true");

  // A T3 settings link closes dither-code (T3 then navigates as usual).
  click(dom, doc.querySelector('[data-settings-section="/settings/chat"]'));
  assert.equal(doc.getElementById(T3PLUS.panelId), null);
  assert.ok(!doc.documentElement.hasAttribute(T3PLUS.settingsAttr));
  assert.equal(button.getAttribute("data-active"), "false");

  // Opening, then navigating elsewhere, closes it too.
  click(dom, button);
  assert.ok(doc.getElementById(T3PLUS.panelId));
  dom.window.history.pushState({}, "", "/settings/general");
  app.watcher.flush();
  assert.equal(doc.getElementById(T3PLUS.panelId), null);

  // Leaving Settings removes the entry; stop() cleans up.
  dom.window.history.pushState({}, "", "/");
  app.watcher.flush();
  assert.equal(navButton(doc), null);
  app.stop();
  assert.ok(!doc.documentElement.hasAttribute(T3PLUS.settingsAttr));
});

test("settings saved by v0.14 load unchanged, and Title first is turned on once (settings v3)", async () => {
  const storage = createFakeChromeStorage();
  const v14 = {
    version: 2,
    composerGradient: { enabled: true, mode: "half-circle", accent: "#112233", intensity: 60, imageSource: "sample", dither: true, ditherSize: "large", ditherStyle: "grain" },
    glass: { enabled: true, strength: 70 },
    sidebar: { profiles: false, bots: true, compactHeader: false },
    home: { widgets: false },
  };
  await storage.area.set({ [STORAGE_KEYS.settings]: v14 });
  const dom = createDom("/settings/appearance", SETTINGS_HTML);
  const doc = dom.window.document;
  const { app } = createApp(dom, storage);
  await app.start();
  click(dom, navButton(doc));
  const panel = doc.getElementById(T3PLUS.panelId);

  assert.equal(panel.querySelector('input[value="grain"]').checked, true, "look shows the saved dither style");
  assert.equal(panel.querySelector('input[value="large"]').checked, true, "pixel size kept");
  const switchFor = (label) => panel.querySelector(`[role="switch"][aria-label="${label}"]`);
  assert.equal(switchFor("Sidebar profile tabs").getAttribute("aria-checked"), "false");
  assert.equal(switchFor("Compact sidebar header").getAttribute("aria-checked"), "false");
  assert.equal(switchFor("Usage graphs").getAttribute("aria-checked"), "mixed");
  assert.equal(switchFor("Title first").getAttribute("aria-checked"), "true", "v2 settings: Title first is turned on");
  assert.ok(doc.documentElement.hasAttribute(T3PLUS.titleFirstAttr));

  // Smooth is the old "Pixel dither" off; the style underneath is kept.
  const smooth = panel.querySelector('input[value="smooth"]');
  smooth.checked = true;
  smooth.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
  await settle();
  const saved = storage.area.data.get(STORAGE_KEYS.settings);
  assert.equal(saved.composerGradient.dither, false);
  assert.equal(saved.composerGradient.ditherStyle, "grain");
  assert.equal(saved.composerGradient.accent, "#112233");

  // Turned off after the upgrade, it stays off (v3 keeps the choice).
  click(dom, switchFor("Title first"));
  await settle();
  assert.equal(storage.area.data.get(STORAGE_KEYS.settings).sidebar.titleFirst, false);
  assert.equal(storage.area.data.get(STORAGE_KEYS.settings).version, 3);
  app.watcher.flush();
  assert.ok(!doc.documentElement.hasAttribute(T3PLUS.titleFirstAttr));
  app.stop();
});

test("the toolbar icon's #t3plus link opens the dither-code section once", async () => {
  const dom = createDom("/settings/appearance#t3plus", SETTINGS_HTML);
  const doc = dom.window.document;
  const { app } = createApp(dom);
  await app.start();
  app.watcher.flush();
  assert.ok(doc.getElementById(T3PLUS.panelId), "opened from the hash");
  click(dom, doc.querySelector('[data-settings-section="/settings/appearance"]'));
  app.watcher.flush();
  assert.equal(doc.getElementById(T3PLUS.panelId), null, "a T3 link still closes it");
  app.stop();
});

test("the merged Look keeps images, and Usage graphs reports mixed state", async () => {
  const storage = createFakeChromeStorage();
  await storage.area.set({
    [STORAGE_KEYS.settings]: {
      composerGradient: { mode: "image", dither: true, ditherStyle: "grain", imageSource: "aurora" },
      home: { widgets: true },
      usagePage: { limits: false, charts: true },
      routines: { groupRules: [] },
    },
  });
  const dom = createDom("/settings/appearance", SETTINGS_HTML);
  const { app } = createApp(dom, storage);
  await app.start();
  click(dom, navButton(dom.window.document));
  const panel = dom.window.document.getElementById(T3PLUS.panelId);
  const look = (value) => panel.querySelector(`input[type="radio"][value="${value}"]`);
  assert.equal(look("image").checked, true);
  assert.equal(look("grain").checked, false);
  assert.equal(look("image").closest(".t3plus-row")?.hidden ?? false, false);
  const graphs = panel.querySelector('[role="switch"][aria-label="Usage graphs"]');
  assert.equal(graphs.getAttribute("aria-checked"), "mixed");

  look("bayer").checked = true;
  look("bayer").dispatchEvent(new dom.window.Event("change", { bubbles: true }));
  await settle();
  const saved = storage.area.data.get(STORAGE_KEYS.settings);
  assert.equal(saved.composerGradient.mode, "half-circle");
  assert.equal(saved.composerGradient.ditherStyle, "bayer");
  assert.equal(saved.composerGradient.imageSource, "aurora");
  assert.equal(panel.querySelector('input[value="image"]').checked, false);

  graphs.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
  await settle();
  const allOn = storage.area.data.get(STORAGE_KEYS.settings);
  assert.equal(allOn.home.widgets, true);
  assert.equal(allOn.usagePage.limits, true);
  assert.equal(allOn.usagePage.charts, true);
  const widgets = panel.querySelector('[role="switch"][aria-label="Usage widgets"]');
  widgets.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
  await settle();
  const widgetsOff = storage.area.data.get(STORAGE_KEYS.settings);
  assert.deepEqual([widgetsOff.home.widgets, widgetsOff.usagePage.limits, widgetsOff.usagePage.charts], [false, true, true], "its own switch changes only itself");
  assert.equal(graphs.getAttribute("aria-checked"), "mixed");
  // An image keeps its own choice of pixels.
  look("image").checked = true;
  look("image").dispatchEvent(new dom.window.Event("change", { bubbles: true }));
  await settle();
  look("image-smooth").checked = true;
  look("image-smooth").dispatchEvent(new dom.window.Event("change", { bubbles: true }));
  await settle();
  const image = storage.area.data.get(STORAGE_KEYS.settings).composerGradient;
  assert.deepEqual([image.mode, image.dither, image.imageSource], ["image", false, "aurora"]);
  assert.equal(look("image").checked, true);
  app.stop();
});

test("empty optional settings groups stay hidden", async () => {
  const storage = createFakeChromeStorage();
  await storage.area.set({ [STORAGE_KEYS.settings]: { routines: { groupRules: [] } } });
  const dom = createDom("/settings/appearance", SETTINGS_HTML);
  const { app } = createApp(dom, storage);
  await app.start();
  click(dom, navButton(dom.window.document));
  const panel = dom.window.document.getElementById(T3PLUS.panelId);
  const groups = [...panel.querySelectorAll(".t3plus-settings-group")];
  assert.equal(groups.find((group) => group.querySelector("summary")?.textContent === "Bots").hidden, true);
  assert.equal(groups.find((group) => group.querySelector("summary")?.textContent === "Routine groups").hidden, true);
  assert.match(panel.textContent, /To start, choose Local override/);
  app.stop();
});

test("a new setup without profiles or a server gets no lone All tab and no warning", async () => {
  const dom = createDom("/settings/appearance", `${SETTINGS_HTML}${sidebarHtml()}`);
  const doc = dom.window.document;
  const { app } = createApp(dom);
  await app.start();
  app.watcher.flush();
  const bar = () => doc.getElementById(T3PLUS.profileBarId);
  assert.ok(bar(), "a server is set up in this test setup");
  app.state.loaded = { ...app.state.loaded, config: { ...app.state.loaded.config, profiles: [] }, source: "none", endpoint: "", diagnostic: "No feed folder is set" };
  await app.actions.setGlass(true);
  app.watcher.schedule();
  app.watcher.flush();
  assert.equal(bar(), null);
  app.stop();
});
