import { botClipPath, botEdgeColor, botFillUrl, botShapeHasOwnColors } from "./botArt.js";
import { applyAvatarVars, resolveBotPresentation } from "./bots.js";
import {
  APPEARANCE_ROUTE,
  BOT_COLORS,
  BOT_SHAPES,
  DEFAULT_BOT_MARKER,
  DITHER_SIZE_OPTIONS,
  DITHER_STYLE_OPTIONS,
  IMAGE_LIMITS,
  T3_SELECTORS,
  T3PLUS,
  WALLPAPERS,
} from "./config.js";
import { createBuilder, setText, syncAttr, uniqueId as id } from "./dom.js";
import { INSTALL_COMMAND } from "./desktop/command.js";
import { CONFIG_SOURCES } from "./remoteConfig.js";
import { OWN_THEME, THEMES, themeOf } from "./themes.js";
import { isDesktopApp } from "./route.js";

/**
 * Finds where the dither-code section goes on Settings -> Appearance: the container of
 * T3's appearance sections. Returns null on any other page, or when the hooks
 * are missing, so dither-code never inserts itself somewhere unexpected.
 */
export function findAppearanceContainer(doc, pathname) {
  if (!APPEARANCE_ROUTE.test(pathname)) return null;
  let last = null;
  for (const selector of T3_SELECTORS.appearanceSections) {
    const found = doc.querySelector(selector);
    if (found) last = found;
  }
  return last?.parentElement ?? null;
}

/** Inserts or moves the panel to the end of the container. */
export function ensurePanelMounted(container, panel) {
  if (panel.parentElement !== container || container.lastElementChild !== panel) container.appendChild(panel);
}

/**
 * Builds the dither-code Appearance section once; `update(state)` syncs values in place
 * so focus and an in-progress slider drag survive re-renders.
 *
 * state: {
 *   settings, image, imageUrl, message,
 *   config: { source, diagnostic, errors, endpoint, fetchedAt, profiles, local: { use, text } },
 *   configMessage,
 *   bots: [{ key, title, titleLabel, prefs: { shape, color }, view, preview }], botMessage,
 * }
 */
export function createAppearancePanel(doc, actions, { assetUrl = (path) => path, drawTheme = null } = {}) {
  const h = createBuilder(doc);
  const desktop = isDesktopApp(doc.defaultView);
  const row = ({ title, description, control, extra }) => {
    const titleId = id("row-title");
    return h("div", { class: "t3plus-row", role: "group", "aria-labelledby": titleId }, [
      h("div", { class: "t3plus-row-main" }, [
        h("div", { class: "t3plus-row-text" }, [
          h("h3", { class: "t3plus-row-title", id: titleId, text: title }),
          description ? h("p", { class: "t3plus-row-desc", text: description }) : null,
        ]),
        control ? h("div", { class: "t3plus-row-control" }, control) : null,
      ]),
      extra ?? null,
    ]);
  };
  const switchButton = (label, onToggle) => {
    const el = h("button", { type: "button", role: "switch", class: "t3plus-switch", "aria-label": label }, [
      h("span", { class: "t3plus-switch-thumb", "aria-hidden": "true" }),
    ]);
    el.addEventListener("click", () => onToggle(el.getAttribute("aria-checked") !== "true"));
    return el;
  };
  const button = (text, onClick, extraClass = "") => {
    const el = h("button", { type: "button", class: `t3plus-button ${extraClass}`.trim(), text });
    el.addEventListener("click", onClick);
    return el;
  };
  const slider = (label, onPreview, onCommit, { min = 0, max = 100, step = 5, format = (v) => `${v}%` } = {}) => {
    const inputId = id("slider");
    const output = h("output", { class: "t3plus-output", for: inputId });
    const input = h("input", { type: "range", min: String(min), max: String(max), step: String(step), id: inputId, class: "t3plus-slider", "aria-label": label });
    const paint = () => {
      output.textContent = format(Number(input.value));
      input.style.setProperty("--t3plus-slider-progress", `${((Number(input.value) - min) / (max - min)) * 100}%`);
    };
    input.addEventListener("input", () => {
      paint();
      onPreview(Number(input.value));
    });
    input.addEventListener("change", () => onCommit(Number(input.value)));
    return {
      input,
      output,
      set(value) {
        if (doc.activeElement !== input) input.value = String(value);
        paint();
      },
    };
  };

  const backgroundToggle = switchButton("Background", (on) => actions.setEnabled(on));

  const fileInput = h("input", { type: "file", accept: IMAGE_LIMITS.acceptedTypes.join(","), class: "t3plus-sr-only", tabindex: "-1", "aria-hidden": "true" });
  fileInput.addEventListener("change", () => {
    const file = fileInput.files?.[0];
    fileInput.value = "";
    if (file) actions.chooseImage(file);
  });
  const thumb = h("span", { class: "t3plus-thumb", "aria-hidden": "true" });
  const uploadButton = button("Upload…", () => fileInput.click());
  const removeButton = button("Remove upload", () => actions.removeImage(), "t3plus-button-ghost");
  const wallpaperName = id("wallpaper");
  const wallpaperInputs = new Map();
  const wallpaperOption = (value, label, src) => {
    const input = h("input", { type: "radio", name: wallpaperName, value, class: "t3plus-sr-only", "aria-label": label });
    input.addEventListener("change", () => input.checked && actions.setImageSource(value));
    wallpaperInputs.set(value, input);
    return h("label", { class: "t3plus-wallpaper" }, [
      input,
      h("img", { src, alt: "", width: "160", height: "90", class: "t3plus-wallpaper-art" }),
      h("span", { class: "t3plus-wallpaper-label", text: label }),
    ]);
  };
  const uploadOption = wallpaperOption("upload", "Your upload");
  const uploadArt = uploadOption.querySelector("img");
  const wallpaperPicker = h("div", { class: "t3plus-wallpapers", role: "radiogroup", "aria-label": "Wallpaper" }, [
    ...WALLPAPERS.map(({ id, label, path }) => wallpaperOption(id, label, assetUrl(path))),
    uploadOption,
  ]);
  const imageCaption = h("p", { class: "t3plus-row-desc" });
  const imageRow = row({
    title: "Wallpaper",
    description: "Choose a background or upload your own. Uploads stay in this browser.",
    control: [thumb, uploadButton, removeButton, fileInput],
    extra: h("div", {}, [wallpaperPicker, imageCaption]),
  });

  // Ready-made themes, one click each. "Your own" opens the controls below it.
  const themeName = id("theme");
  const themeInputs = new Map();
  const themeCanvases = new Map();
  let ownOpen = false;
  const themeTile = (value, label, art) => {
    const input = h("input", { type: "radio", name: themeName, value, class: "t3plus-sr-only", "aria-label": label });
    input.addEventListener("change", () => {
      if (!input.checked) return;
      ownOpen = value === OWN_THEME;
      syncThemes();
      actions.setTheme(value);
    });
    themeInputs.set(value, input);
    return h("label", { class: "t3plus-theme" }, [input, art, h("span", { class: "t3plus-theme-label", text: label })]);
  };
  const themeRow = row({
    title: "Theme",
    description: "Pick one, or make your own.",
    extra: h("div", { class: "t3plus-themes", role: "radiogroup", "aria-label": "Theme" }, [
      ...THEMES.map((theme) => {
        const canvas = h("canvas", { class: "t3plus-theme-art", width: "112", height: "63", "aria-hidden": "true" });
        themeCanvases.set(theme, canvas);
        return themeTile(theme.id, theme.label, canvas);
      }),
      themeTile(OWN_THEME, "Your own", h("span", { class: "t3plus-theme-art t3plus-theme-own", "aria-hidden": "true" }, [h("i"), h("i"), h("i")])),
    ]),
  });
  function drawThemes() {
    if (!drawTheme) return;
    for (const [theme, canvas] of themeCanvases) {
      const path = WALLPAPERS.find(({ id }) => id === theme.look.imageSource)?.path;
      Promise.resolve(drawTheme(canvas, theme, path && assetUrl(path))).catch(() => {}); // a tile without its picture still works
    }
  }

  const colorInput = h("input", { type: "color", class: "t3plus-color", "aria-label": "Accent color" });
  colorInput.addEventListener("input", () => actions.previewAccent(colorInput.value));
  colorInput.addEventListener("change", () => actions.setAccent(colorInput.value));
  const themeButton = button("Theme", () => actions.setAccent("theme"));
  const accentRow = row({ title: "Accent", description: "Color of the glow. Theme follows your T3 theme's primary color.", control: [colorInput, themeButton] });

  const ditherSizeName = id("dither-size");
  const ditherSizeInputs = {};
  const ditherSizeGroup = h("div", { class: "t3plus-segmented", role: "radiogroup", "aria-label": "Dither pixel size" },
    DITHER_SIZE_OPTIONS.map(({ value, label }) => {
      const input = h("input", { type: "radio", name: ditherSizeName, value, class: "t3plus-sr-only" });
      input.addEventListener("change", () => input.checked && actions.setDitherSize(value));
      ditherSizeInputs[value] = input;
      return h("label", { class: "t3plus-segment" }, [input, h("span", { text: label })]);
    }),
  );
  const lookName = id("look");
  const lookInputs = {};
  const lookGroup = h("div", { class: "t3plus-segmented", role: "radiogroup", "aria-label": "Look" },
    [...DITHER_STYLE_OPTIONS, { value: "smooth", label: "Smooth" }, { value: "image", label: "Image" }].map(({ value, label }) => {
      const input = h("input", { type: "radio", name: lookName, value, class: "t3plus-sr-only" });
      input.addEventListener("change", () => {
        if (!input.checked) return;
        if (value === "image") actions.setMode("image");
        else {
          // Keep the selected wallpaper when returning from Image.
          actions.setMode("half-circle");
          actions.setLook(value);
        }
      });
      lookInputs[value] = input;
      return h("label", { class: "t3plus-segment" }, [input, h("span", { text: label })]);
    }),
  );
  const lookRow = row({
    title: "Style",
    description: "Pixels, a smooth glow, or an image.",
    control: lookGroup,
  });
  // An image has its own pixel style, or none.
  const imageStyleName = id("image-style");
  const imageStyleInputs = {};
  const imageStyleRow = row({
    title: "Image pixels",
    description: "Draw the image in pixels, or leave it smooth.",
    control: h("div", { class: "t3plus-segmented", role: "radiogroup", "aria-label": "Image pixels" },
      [...DITHER_STYLE_OPTIONS, { value: "smooth", label: "Smooth" }].map(({ value, label }) => {
        const input = h("input", { type: "radio", name: imageStyleName, value: `image-${value}`, class: "t3plus-sr-only" });
        input.addEventListener("change", () => input.checked && actions.setLook(value));
        imageStyleInputs[value] = input;
        return h("label", { class: "t3plus-segment" }, [input, h("span", { text: label })]);
      })),
  });
  const ditherSizeRow = row({ title: "Pixel size", description: "Size of each dither dot, the same on every screen.", control: ditherSizeGroup });
  const intensity = slider("Intensity", (v) => actions.previewIntensity(v), (v) => actions.setIntensity(v));

  const glassToggle = switchButton("Glass composer", (on) => actions.setGlass(on));
  const glassStrength = slider("Glass strength", (v) => actions.previewGlassStrength(v), (v) => actions.setGlassStrength(v));
  const glassStrengthRow = row({ title: "Glass strength", description: "How much of the background shows through.", control: [glassStrength.output, glassStrength.input] });

  const resetButton = button("Reset", () => actions.reset(), "t3plus-button-ghost");
  const exportButton = button("Export…", () => actions.exportSettings());
  const importFile = h("input", { type: "file", accept: "application/json,.json", class: "t3plus-sr-only", tabindex: "-1", "aria-hidden": "true" });
  importFile.addEventListener("change", () => {
    const file = importFile.files?.[0];
    importFile.value = "";
    if (file) actions.importSettings(file);
  });
  const importButton = button("Import…", () => importFile.click());

  // Live preview: a miniature T3 window. The sidebar shows your bots with
  // their real faces (the first one working and animated, the second idle and
  // receded, as T3 grays seen threads), and the conversation pane gets the
  // real dithered background (backdropRenderer renders into it on this page)
  // under a glass composer, at the real pixel size.
  const previewRow = (fav, favColor, project, title, time) =>
    h("div", { class: "t3plus-preview-row" }, [
      h("div", { class: "t3plus-preview-row-top" }, [
        h("span", { class: "t3plus-preview-fav", style: `--fav:${favColor}`, text: fav }),
        h("span", { class: "t3plus-preview-project", text: project }),
        h("span", { class: "t3plus-preview-time", text: time }),
      ]),
      h("div", { class: "t3plus-preview-row-title", text: title }),
    ]);
  const previewBots = h("div", { class: "t3plus-preview-bots" });
  const preview = h("div", { class: "t3plus-preview", "aria-hidden": "true" }, [
    h("div", { class: "t3plus-preview-sidebar" }, [
      h("div", { class: "t3plus-preview-search", text: "Search" }),
      previewBots,
      previewRow("AA", "#0e9f6e", "acme-api", "Fix login redirect", "5h"),
      previewRow("N", "#16a34a", "notes", "Weekly notes and reading list", "58m"),
    ]),
    h("div", { class: "t3plus-preview-pane" }, [
      h("div", { class: "t3plus-preview-header" }, [
        h("span", { class: "t3plus-preview-crumb", text: "acme-api" }),
        h("span", { class: "t3plus-preview-sep", text: "/" }),
        h("span", { text: "Fix login redirect" }),
      ]),
      h("div", { class: "t3plus-preview-thread" }, [
        h("div", { class: "t3plus-preview-user", text: "Can you make the login redirect keep the original page?" }),
        h("p", { class: "t3plus-preview-assistant", text: "Done. The original path now rides along in the state parameter and is restored after sign-in. All 48 auth tests pass." }),
      ]),
      h("div", { class: "t3plus-preview-card" }, [
        h("span", { class: "t3plus-preview-placeholder", text: "Ask anything..." }),
        h("span", { class: "t3plus-preview-toolbar" }, [
          h("span", { class: "t3plus-preview-chip" }),
          h("span", { class: "t3plus-preview-model", text: "Opus 5.5" }),
          h("span", { class: "t3plus-preview-send" }),
        ]),
      ]),
    ]),
  ]);

  const SAMPLE_PREVIEW_BOTS = [
    { key: "sample:orchestrator", titleLabel: "Orchestrator", preview: "2 threads running · 4 open", prefs: { shape: "circle", color: "blue" } },
    { key: "sample:inbox", titleLabel: "Inbox triage", preview: "All caught up", prefs: { shape: "hexagon", color: "purple" } },
  ];
  let previewBotsSignature = "";
  function updatePreviewBots(bots) {
    const list = (bots.length ? bots : SAMPLE_PREVIEW_BOTS).slice(0, 2);
    const signature = JSON.stringify(list.map((b) => [b.key, b.titleLabel, b.preview, b.prefs]));
    if (signature === previewBotsSignature) return;
    previewBotsSignature = signature;
    previewBots.replaceChildren(
      ...list.map((bot, index) => {
        // First bot: open and working (animated, full-strength name). Second: idle and receded.
        const status = index === 0 ? "working" : "idle";
        const view = resolveBotPresentation({ key: bot.key, titleLabel: bot.titleLabel, status }, bot.prefs);
        const avatar = h("span", { class: "t3plus-bot-avatar t3plus-preview-avatar", "data-status": status });
        applyAvatarVars(avatar, view);
        return h("div", { class: `t3plus-preview-bot${index === 0 ? " is-active" : ""}` }, [
          avatar,
          h("div", { class: "t3plus-preview-bot-text" }, [
            h("div", { class: "t3plus-preview-bot-top" }, [
              h("span", { class: "t3plus-preview-bot-name", text: view.label }),
              h("span", { class: "t3plus-preview-time", text: index === 0 ? "Working" : "2h" }),
            ]),
            h("div", { class: "t3plus-preview-bot-message", text: bot.preview || "Status unavailable" }),
          ]),
        ]);
      }),
    );
  }

  const status = h("p", { class: "t3plus-status", role: "status", "aria-live": "polite" });

  const intensityRow = row({ title: "Intensity", description: "How strongly the background shows.", control: [intensity.output, intensity.input] });
  const lookCard = h("div", { class: "t3plus-card" }, [
    row({
      title: "Background",
      description: "A pixel-art glow (or your own image) behind the conversation and composer.",
      control: backgroundToggle,
      extra: preview,
    }),
    themeRow,
    lookRow,
    accentRow,
    imageRow,
    imageStyleRow,
    ditherSizeRow,
    intensityRow,
    status,
  ]);

  const profilesToggle = switchButton("Sidebar profile tabs", (on) => actions.setSidebarFeature("profiles", on));
  const botsToggle = switchButton("Bot faces", (on) => actions.setSidebarFeature("bots", on));
  const setUsageGraphs = (on) => {
    actions.setHomeWidgets(on);
    actions.setUsagePage("limits", on);
    actions.setUsagePage("charts", on);
  };
  const homeToggle = switchButton("Usage graphs", setUsageGraphs);
  const moreHomeToggle = switchButton("Usage widgets", (on) => actions.setHomeWidgets(on));
  const usageLimitsToggle = switchButton("Usage page limits", (on) => actions.setUsagePage("limits", on));
  const usageChartsToggle = switchButton("Usage page charts", (on) => actions.setUsagePage("charts", on));
  const predictedResetsToggle = switchButton("Predicted resets", (on) => actions.setUsagePage("predictedResets", on));
  const matchToggle = switchButton("Match colors", (on) => actions.setMatchColors(on));
  const compactToggle = switchButton("Compact sidebar header", (on) => actions.setSidebarFeature("compactHeader", on));
  const titleFirstToggle = switchButton("Title first", (on) => actions.setSidebarFeature("titleFirst", on));
  const demoToggle = switchButton("Screenshot mode", (on) => actions.setDemo(on));
  const sourceName = id("source");
  const sourceInputs = {};
  const sourceGroup = h("div", { class: "t3plus-segmented", role: "radiogroup", "aria-label": "Profile source" },
    [["remote", "Server file"], ["local", "Local override"]].map(([value, label]) => {
      const input = h("input", { type: "radio", name: sourceName, value, class: "t3plus-sr-only" });
      input.addEventListener("change", () => input.checked && actions.setConfigSource(value));
      sourceInputs[value] = input;
      return h("label", { class: "t3plus-segment" }, [input, h("span", { text: label })]);
    }),
  );
  const refreshButton = button("Reload", () => actions.refreshConfig());
  const sourceSummary = h("p", { class: "t3plus-row-desc t3plus-source-summary" });
  const sourceDiagnostic = h("p", { class: "t3plus-diagnostic" });
  const sourceErrors = h("ul", { class: "t3plus-diagnostic-list" });
  const localTextId = id("local-json");
  const localText = h("textarea", {
    id: localTextId,
    class: "t3plus-textarea",
    rows: "8",
    spellcheck: "false",
    "aria-label": "Local t3plus.json override",
    placeholder: '{ "version": 1, "profiles": [ { "id": "work", "label": "Work", "projects": [], "threads": [] } ] }',
  });
  const saveLocalButton = button("Save override", () => actions.saveLocalConfig(localText.value));
  const localBlock = h("div", { class: "t3plus-local-config" }, [
    h("label", { class: "t3plus-row-desc", for: localTextId, text: "Local override (this browser only). Use it to try a file before publishing it, or while the server file is unreachable." }),
    localText,
    h("div", { class: "t3plus-row-control t3plus-row-control-start" }, [saveLocalButton]),
  ]);
  const configStatus = h("p", { class: "t3plus-status", role: "status", "aria-live": "polite" });
  const showCard = h("div", { class: "t3plus-card" }, [
    row({ title: "Usage graphs", description: "Limits, activity and spend, on the new-thread and Usage pages.", control: homeToggle }),
    row({ title: "Bot faces", description: `Add ${DEFAULT_BOT_MARKER} to a thread's title to give it a face.`, control: botsToggle }),
    row({ title: "Profile tabs", description: "Show profile tabs above the thread list.", control: profilesToggle }),
    row({ title: "Title first", description: "Put thread titles above project and branch.", control: titleFirstToggle }),
    row({ title: "Screenshot mode", description: "Made-up names for screenshots. Usage numbers stay real. Alt+Shift+D.", control: demoToggle }),
  ]);

  const profileSourceRow = row({
    title: "Profile source",
    description: "Choose where project profiles are read from.",
    control: [sourceGroup, refreshButton],
    extra: h("div", {}, [sourceSummary, sourceDiagnostic, sourceErrors, localBlock, configStatus]),
  });

  const moreOptions = h("details", { class: "t3plus-settings-group" }, [
    h("summary", { class: "t3plus-settings-summary", text: "More options" }),
    h("div", { class: "t3plus-card" }, [
      row({ title: "Match colors", description: "The send button, Activity and switches take the theme's color.", control: matchToggle }),
      row({ title: "Glass", description: "See-through composer and cards.", control: glassToggle }),
      glassStrengthRow,
      // The desktop app always keeps the logo row (app.js syncCompactHeader).
      desktop ? null : row({ title: "Compact sidebar header", description: "Hide the logo row and move the sidebar button up.", control: compactToggle }),
      row({ title: "Usage widgets", description: "Show graphs under the new-thread composer.", control: moreHomeToggle }),
      row({ title: "Usage page limits", description: "Show provider limits on the Usage page.", control: usageLimitsToggle }),
      row({ title: "Usage page charts", description: "Show pixel charts on the Usage page.", control: usageChartsToggle }),
      row({ title: "Predicted resets", description: "Mark announced Codex and Claude resets on the graphs. Asks public reset trackers.", control: predictedResetsToggle }),
      row({ title: "Backup", description: desktop
        ? "Settings stay in this app. To bring them over from the browser extension, export a file there and import it here."
        : "Settings already carry over between versions (fixed extension ID, Chrome Sync). Export a file to also keep an uploaded image.", control: [exportButton, importButton, importFile] }),
      row({ title: "Reset", description: "Restore appearance defaults. A stored upload is kept until you remove it.", control: resetButton }),
    ]),
  ]);

  const botsList = h("div", { class: "t3plus-bots" });
  const botsEmpty = h("p", { class: "t3plus-row-desc t3plus-bots-empty" });
  const botStatus = h("p", { class: "t3plus-status", role: "status", "aria-live": "polite" });
  const botsCard = h("div", { class: "t3plus-card" }, [
    row({ title: "Bots", description: "A shape and a color for each bot.", extra: h("div", {}, [botsEmpty, botsList, botStatus]) }),
  ]);

  const botEditors = new Map();
  let botSignature = "";

  function createBotEditor(bot) {
    const avatar = h("span", { class: "t3plus-bot-swatch", "aria-hidden": "true" });
    const name = h("strong", { class: "t3plus-bot-name" });
    const subtitle = h("span", { class: "t3plus-bot-key" });
    const forget = button("Forget", () => actions.forgetBot(bot.key), "t3plus-button-ghost");

    const swatchGroup = (label, entries, field, paint) => {
      const buttons = new Map();
      const group = h("div", { class: "t3plus-swatches", role: "group", "aria-label": `${label} for ${bot.key}` },
        entries.map(([value, text]) => {
          const mark = h("span", { class: "t3plus-swatch-mark", "aria-hidden": "true" });
          paint(mark, value);
          const el = h("button", { type: "button", class: "t3plus-swatch", title: text, "aria-label": text, "data-value": value }, [mark]);
          el.addEventListener("click", () => actions.updateBot(bot.key, { [field]: value }));
          buttons.set(value, el);
          return el;
        }));
      return {
        group,
        set(value) {
          for (const [v, el] of buttons) el.setAttribute("aria-pressed", String(v === value));
        },
      };
    };
    const cap = (w) => w[0].toUpperCase() + w.slice(1);
    const shapes = swatchGroup("Shape", Object.keys(BOT_SHAPES).map((k) => [k, cap(k)]), "shape", (mark, shape) => {
      mark.style.setProperty("--t3plus-bot-clip", botClipPath(shape));
    });
    const colors = swatchGroup("Color", Object.entries(BOT_COLORS).map(([k, v]) => [k, v.label]), "color", (mark, color) => {
      mark.style.setProperty("--t3plus-bot-edge", botEdgeColor(color));
    });
    const preview = h("p", { class: "t3plus-bot-preview" });
    const colorField = h("div", { class: "t3plus-field" }, [h("span", { text: "Color" }), colors.group]);

    const element = h("div", { class: "t3plus-bot-editor", "data-bot-key": bot.key }, [
      h("div", { class: "t3plus-bot-editor-head" }, [avatar, h("div", { class: "t3plus-bot-editor-names" }, [name, subtitle]), forget]),
      preview,
      h("div", { class: "t3plus-bot-editor-grid" }, [
        h("div", { class: "t3plus-field" }, [h("span", { text: "Shape" }), shapes.group]),
        colorField,
      ]),
    ]);
    return {
      element,
      update(next) {
        const current = next.prefs;
        setText(name, next.view.label);
        setText(subtitle, next.meta ? `${next.meta} · ${next.key}` : next.key);
        setText(preview, next.preview);
        preview.hidden = !next.preview;
        shapes.set(current.shape);
        colors.set(current.color);
        // Ball shapes (football, basketball) bring their own colors: no color to pick.
        colorField.style.display = botShapeHasOwnColors(current.shape) ? "none" : "";
        // Each swatch is the bot's face as it would look: shape buttons in the
        // bot's color, color buttons in the bot's shape (eyes follow the shape).
        for (const button of shapes.group.querySelectorAll(".t3plus-swatch")) {
          const mark = button.firstElementChild;
          mark.style.setProperty("--t3plus-bot-fill", botFillUrl(current.color, button.dataset.value));
          mark.style.setProperty("--t3plus-bot-edge", botEdgeColor(current.color, button.dataset.value));
        }
        for (const button of colors.group.querySelectorAll(".t3plus-swatch")) {
          const mark = button.firstElementChild;
          mark.style.setProperty("--t3plus-bot-fill", botFillUrl(button.dataset.value, current.shape));
          mark.style.setProperty("--t3plus-bot-clip", next.view.clip);
        }
        applyAvatarVars(avatar, next.view);
      },
    };
  }

  function updateBots(bots) {
    const signature = bots.map((b) => b.key).join("|");
    if (signature !== botSignature) {
      botSignature = signature;
      for (const key of [...botEditors.keys()]) if (!bots.some((b) => b.key === key)) botEditors.delete(key);
      botsList.replaceChildren(
        ...bots.map((bot) => {
          if (!botEditors.has(bot.key)) botEditors.set(bot.key, createBotEditor(bot));
          return botEditors.get(bot.key).element;
        }),
      );
    }
    for (const bot of bots) botEditors.get(bot.key).update(bot);
  }

  // Routine groups: names that group routines across projects (routineGroups.js),
  // and how the routines are grouped now.
  const groupRulesInput = h("input", { type: "text", class: "t3plus-input t3plus-routine-rules", "aria-label": "Routine group names", placeholder: "Reports, Backups", spellcheck: "false" });
  const saveRules = () => {
    const value = groupRulesInput.value;
    groupRulesInput.dataset.saved = value;
    actions.setRoutineGroupRules(value.split(","));
  };
  groupRulesInput.addEventListener("change", saveRules);
  groupRulesInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") saveRules();
  });
  const routineGroupsList = h("ul", { class: "t3plus-routine-groups" });
  const routineGroupsCard = h("div", { class: "t3plus-card" }, [
    row({
      title: "Routine groups",
      description: "Routines sit side by side with the others of their T3 project. A routine whose name starts with one of these names joins that group instead, from any project. Separate names with commas.",
      control: groupRulesInput,
      extra: routineGroupsList,
    }),
  ]);
  let routineGroupsKey = "";
  function updateRoutineGroups(rules, groups) {
    const text = rules.join(", ");
    if (doc.activeElement !== groupRulesInput && groupRulesInput.dataset.saved !== text) {
      groupRulesInput.value = text;
      groupRulesInput.dataset.saved = text;
    }
    const key = JSON.stringify(groups);
    if (key === routineGroupsKey) return;
    routineGroupsKey = key;
    routineGroupsList.replaceChildren(
      ...groups.map((group) => h("li", {}, [h("strong", { text: group.label }), h("span", { text: group.names.join(", ") })])),
    );
    routineGroupsList.hidden = groups.length === 0;
  }

  // Project profiles: which profile each project is in. "Server file" leaves it to t3plus.json.
  const projectsList = h("div", { class: "t3plus-projects" });
  const projectsEmpty = h("p", { class: "t3plus-row-desc t3plus-projects-empty" });
  const projectStatus = h("p", { class: "t3plus-status", role: "status", "aria-live": "polite" });
  const projectsCard = h("div", { class: "t3plus-card" }, [
    row({
      title: "Project profiles",
      description: `The profile tab each project shows under. Right-click a project folder or any of its threads in the sidebar to change it there. Server file keeps what t3plus.json says. Saved in this ${desktop ? "app" : "browser and Chrome Sync"}.`,
      extra: h("div", {}, [projectsEmpty, projectsList, projectStatus]),
    }),
  ]);
  const projectRows = new Map();
  let projectSignature = "";

  function createProjectRow(project) {
    const name = h("strong", { class: "t3plus-project-name" });
    const keyText = h("span", { class: "t3plus-project-key" });
    const group = h("div", { class: "t3plus-segmented", role: "radiogroup" });
    const groupName = id("project");
    const element = h("div", { class: "t3plus-project", "data-project-key": project.key }, [
      h("div", { class: "t3plus-project-names" }, [name, keyText]),
      group,
    ]);
    let optionsKey = "";
    const inputs = new Map();
    let serverLabel = null;
    return {
      element,
      update(next) {
        setText(name, next.label);
        setText(keyText, next.key);
        keyText.hidden = next.key === next.label;
        group.setAttribute("aria-label", `Profile for ${next.label}`);
        const options = [["", "Server file"], ...next.profiles.map((p) => [p.id, p.label])];
        const key = options.map((o) => o.join("=")).join("|");
        if (key !== optionsKey) {
          optionsKey = key;
          inputs.clear();
          group.replaceChildren(
            ...options.map(([value, label]) => {
              const input = h("input", { type: "radio", name: groupName, value, class: "t3plus-sr-only" });
              input.addEventListener("change", () => input.checked && actions.setProjectProfile(next.key, value || null));
              inputs.set(value, input);
              const text = h("span", { text: label });
              if (!value) serverLabel = text;
              return h("label", { class: "t3plus-segment" }, [input, text]);
            }),
          );
        }
        for (const [value, input] of inputs) input.checked = value === (next.assigned ?? "");
        // Under "Server file", say which profile t3plus.json puts it in.
        const from = next.profiles.filter((p) => p.checked).map((p) => p.label).join(", ") || "no profile";
        setText(serverLabel, next.assigned ? "Server file" : `Server file (${from})`);
      },
    };
  }

  function updateProjects(projects, profileCount) {
    const signature = projects.map((p) => p.key).join("|");
    if (signature !== projectSignature) {
      projectSignature = signature;
      for (const key of [...projectRows.keys()]) if (!projects.some((p) => p.key === key)) projectRows.delete(key);
      projectsList.replaceChildren(
        ...projects.map((project) => {
          if (!projectRows.has(project.key)) projectRows.set(project.key, createProjectRow(project));
          return projectRows.get(project.key).element;
        }),
      );
    }
    for (const project of projects) projectRows.get(project.key).update(project);
    setText(projectsEmpty, profileCount === 0
      ? "No profiles are defined in t3plus.json yet."
      : projects.length ? "" : "No projects yet. They appear here once their threads or folders show in the sidebar.");
    projectsEmpty.hidden = profileCount > 0 && projects.length > 0;
    projectsList.hidden = profileCount === 0;
  }

  const profilesHint = h("p", { class: "t3plus-row-desc t3plus-profiles-hint", text: "Profile tabs show one group of projects at a time, such as Work or Personal. To start, choose Local override and paste a profile file." });
  const profilesGroup = h("details", { class: "t3plus-settings-group" }, [
    h("summary", { class: "t3plus-settings-summary", text: "Profiles" }),
    profilesHint,
    profileSourceRow,
    projectsCard,
  ]);
  const routineGroup = h("details", { class: "t3plus-settings-group" }, [
    h("summary", { class: "t3plus-settings-summary", text: "Routine groups" }),
    routineGroupsCard,
  ]);
  const botsGroup = h("details", { class: "t3plus-settings-group" }, [
    h("summary", { class: "t3plus-settings-summary", text: "Bots" }),
    botsCard,
  ]);

  // Desktop only: T3 Code was updated after this copy was made (src/desktop/staleNotice.js).
  const staleText = h("p", { class: "t3plus-row-desc" });
  const staleDismiss = h("button", { type: "button", class: "t3plus-button", text: "Dismiss" });
  staleDismiss.addEventListener("click", () => actions.dismissStaleNotice());
  const staleNotice = h("div", { class: "t3plus-stale" }, [
    h("div", { class: "t3plus-stale-main" }, [staleText, h("code", { class: "t3plus-stale-command", text: INSTALL_COMMAND })]), staleDismiss,
  ]);

  const titleId = id("title");
  const section = h("section", { id: T3PLUS.panelId, class: "t3plus-section", "aria-labelledby": titleId }, [
    h("div", { class: "t3plus-section-header" }, [
      h("h2", { class: "t3plus-section-title", id: titleId }, ["dither-code", h("span", { class: "t3plus-badge", text: desktop ? "Desktop" : "Extension" })]),
    ]),
    h("h3", { class: "t3plus-subsection-title", text: "Look" }),
    lookCard,
    h("h3", { class: "t3plus-subsection-title", text: "Show" }),
    showCard,
    profilesGroup,
    routineGroup,
    botsGroup,
    moreOptions,
  ]);

  // Segments and wallpapers show their checked and keyboard-focused state
  // from attributes on the label. CSS read the radio with :has(input:checked)
  // before, and any :has() in dither-code's sheet made Chrome restyle more of T3.
  const CHOICES = ".t3plus-segment, .t3plus-wallpaper, .t3plus-theme";
  const syncChoices = () => {
    for (const label of section.querySelectorAll(CHOICES)) syncAttr(label, "data-checked", label.querySelector("input")?.checked ? "" : null);
  };
  section.addEventListener("change", syncChoices);
  section.addEventListener("focusin", (event) => {
    const label = event.target.closest?.(CHOICES);
    if (label) syncAttr(label, "data-focus-visible", event.target.matches?.(":focus-visible") ? "" : null);
  });
  section.addEventListener("focusout", (event) => event.target.closest?.(CHOICES)?.removeAttribute("data-focus-visible"));

  /** Checks the current theme's tile, and shows the controls of a look of one's own only while it is one. */
  let shown = null; // the settings on screen
  function syncThemes() {
    if (!shown) return;
    const g = shown.composerGradient;
    const current = ownOpen ? OWN_THEME : (themeOf(shown) ?? OWN_THEME);
    for (const [value, input] of themeInputs) input.checked = value === current;
    const own = current === OWN_THEME;
    lookRow.hidden = intensityRow.hidden = !own;
    imageRow.hidden = imageStyleRow.hidden = !own || g.mode !== "image";
    accentRow.hidden = !own || g.mode === "image";
    ditherSizeRow.hidden = !own || !g.dither;
  }

  function update(state) {
    const { settings, image, imageUrl, message } = state;
    shown = settings;
    syncThemes();
    drawThemes();
    if (!state.staleCopy) staleNotice.remove();
    else if (!staleNotice.isConnected) lookCard.before(staleNotice);
    if (state.staleCopy) setText(staleText, `T3 Code is now ${state.staleCopy.running}, but this copy was made from ${state.staleCopy.made}. To refresh it, run this in a terminal:`);
    const g = settings.composerGradient;
    backgroundToggle.setAttribute("aria-checked", String(g.enabled));
    for (const [value, input] of Object.entries(imageStyleInputs)) input.checked = (g.dither ? g.ditherStyle : "smooth") === value;

    const usingUpload = g.imageSource === "upload" && image;
    thumb.style.backgroundImage = imageUrl ? `url("${imageUrl.replace(/"/g, '\\"')}")` : "";
    const selected = usingUpload ? "upload" : WALLPAPERS.some(({ id }) => id === g.imageSource) ? g.imageSource : "sample";
    for (const [value, input] of wallpaperInputs) input.checked = value === selected;
    uploadOption.hidden = !image;
    if (image) {
      if (uploadArt.getAttribute("src") !== image.dataUrl) uploadArt.setAttribute("src", image.dataUrl);
    } else uploadArt.removeAttribute("src");
    thumb.hidden = !usingUpload;
    removeButton.disabled = !image;
    const wallpaper = WALLPAPERS.find(({ id }) => id === selected);
    setText(imageCaption, usingUpload
      ? `Using ${image.name} (${image.width}×${image.height}).`
      : image
        ? `Using ${wallpaper.label}. Your upload ${image.name} is still stored.`
        : `Using ${wallpaper.label}.`);

    themeButton.setAttribute("aria-pressed", String(g.accent === "theme"));
    // A color input cannot show "theme"; seed it with a neutral blue to pick from.
    if (doc.activeElement !== colorInput) colorInput.value = g.accent === "theme" ? "#6d7cff" : g.accent;
    matchToggle.setAttribute("aria-checked", String(g.matchColors));
    intensity.set(g.intensity);
    const look = g.mode === "image" ? "image" : g.dither ? g.ditherStyle : "smooth";
    for (const [value, input] of Object.entries(lookInputs)) input.checked = look === value;
    for (const [value, input] of Object.entries(ditherSizeInputs)) input.checked = g.ditherSize === value;

    glassToggle.setAttribute("aria-checked", String(settings.glass.enabled));
    glassStrength.set(settings.glass.strength);
    glassStrengthRow.hidden = !settings.glass.enabled;

    preview.dataset.backdrop = g.enabled ? g.mode : "off";
    updatePreviewBots(state.bots ?? []);
    preview.dataset.glass = String(settings.glass.enabled);
    setText(status, message);

    profilesToggle.setAttribute("aria-checked", String(settings.sidebar.profiles));
    botsToggle.setAttribute("aria-checked", String(settings.sidebar.bots));
    const usageValues = [settings.home.widgets, settings.usagePage.limits, settings.usagePage.charts];
    const usageAll = usageValues.every(Boolean);
    const usageNone = usageValues.every((value) => !value);
    const usageState = usageAll ? "true" : usageNone ? "false" : "mixed";
    homeToggle.setAttribute("aria-checked", usageState);
    moreHomeToggle.setAttribute("aria-checked", String(settings.home.widgets));
    usageLimitsToggle.setAttribute("aria-checked", String(settings.usagePage.limits));
    usageChartsToggle.setAttribute("aria-checked", String(settings.usagePage.charts));
    predictedResetsToggle.setAttribute("aria-checked", String(settings.usagePage.predictedResets));
    compactToggle.setAttribute("aria-checked", String(settings.sidebar.compactHeader));
    titleFirstToggle.setAttribute("aria-checked", String(settings.sidebar.titleFirst));
    demoToggle.setAttribute("aria-checked", String(settings.demo.enabled));
    const config = state.config;
    if (config) {
      for (const [value, input] of Object.entries(sourceInputs)) input.checked = config.local.use === value;
      const when = config.fetchedAt ? ` (${new Date(config.fetchedAt).toLocaleString()})` : "";
      const count = config.profiles.length;
      setText(sourceSummary, `${CONFIG_SOURCES[config.source]?.summary}${when}: ${count} profile${count === 1 ? "" : "s"}. Server file: ${config.endpoint}`);
      setText(sourceDiagnostic, config.diagnostic ?? "");
      // No server is set up, which is normal: nothing to warn about.
      const noServer = !config.endpoint && config.local.use !== "local" && config.source === "none";
      sourceSummary.hidden = noServer;
      refreshButton.hidden = noServer;
      projectsCard.hidden = noServer && !config.profiles.length;
      sourceDiagnostic.hidden = !config.diagnostic || noServer;
      const errorsKey = config.errors.join("\n");
      if (sourceErrors.dataset.key !== errorsKey) {
        sourceErrors.dataset.key = errorsKey;
        sourceErrors.replaceChildren(...config.errors.map((e) => h("li", { text: e })));
      }
      sourceErrors.hidden = config.errors.length === 0;
      localBlock.hidden = config.local.use !== "local";
      if (doc.activeElement !== localText && localText.dataset.saved !== config.local.text) {
        localText.value = config.local.text;
        localText.dataset.saved = config.local.text;
      }
    }
    setText(configStatus, state.configMessage);

    updateProjects(state.projects ?? [], config?.profiles.length ?? 0);
    updateRoutineGroups(settings.routines.groupRules, state.routineGroups ?? []);
    setText(projectStatus, state.projectMessage ?? "");

    const profileCount = config?.profiles.length ?? 0;
    const profileSourceConfigured = Boolean(config && (config.source !== "none" || config.local.use === "local" || config.local.text));
    profilesGroup.hidden = false;
    profilesHint.hidden = profileCount > 0 || profileSourceConfigured;
    routineGroup.hidden = !(settings.routines.groupRules.length || (state.routineGroups ?? []).length);

    const bots = state.bots ?? [];
    const marker = state.botMarker;
    setText(botsEmpty, bots.length
      ? ""
      : `No bots yet. In T3, rename a thread so its title starts with ${marker} (for example "${marker} Orchestrator") and pin it. It appears here after it shows in the sidebar.`);
    botsEmpty.hidden = bots.length > 0;
    updateBots(bots);
    setText(botStatus, state.botMessage);
    botsGroup.hidden = bots.length === 0;
    syncChoices();
  }

  return { element: section, update };
}
