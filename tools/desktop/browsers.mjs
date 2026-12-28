// Finds the Chromium browsers on this computer and the default one, and keeps the
// unpacked extension for them in one folder.
//
// No program can add an extension to a browser by itself: Chrome dropped
// --load-extension in version 137 because malware used it, and it ignores
// chrome:// addresses from the command line. So the person clicks Load unpacked
// once. After that dither-code reloads itself when these files change (src/selfUpdate.js).
import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { lstat, mkdir, readFile, readdir, realpath, rename, rm, rmdir, stat, writeFile } from "node:fs/promises";
import { basename, delimiter, dirname, join } from "node:path";
import { promisify } from "node:util";
import { isInside, refuse } from "./stamp.mjs";

const run = promisify(execFile);
const quiet = (command, args) => run(command, args, { windowsHide: true, timeout: 4000 }).then(({ stdout }) => stdout, () => "");

// exe and data: Windows paths under Program Files or %LOCALAPPDATA%, or `store`, the
// start of a Microsoft Store package's folder. app, id and support: the macOS app, its
// bundle id and its folder in Application Support. The paths agree with the list that
// Ardia's importer uses (ardia-browser/ardia, crates/ardia-app/src/import/browsers.rs).
const KNOWN = [
  { name: "Chrome", scheme: "chrome", exe: "Google/Chrome/Application/chrome.exe", data: "Google/Chrome/User Data", app: "Google Chrome", id: "com.google.chrome", support: "Google/Chrome", commands: ["google-chrome", "google-chrome-stable"], config: "google-chrome" },
  { name: "Edge", scheme: "edge", exe: "Microsoft/Edge/Application/msedge.exe", data: "Microsoft/Edge/User Data", app: "Microsoft Edge", id: "com.microsoft.edgemac", support: "Microsoft Edge", commands: ["microsoft-edge", "microsoft-edge-stable"], config: "microsoft-edge" },
  { name: "Brave", scheme: "brave", exe: "BraveSoftware/Brave-Browser/Application/brave.exe", data: "BraveSoftware/Brave-Browser/User Data", app: "Brave Browser", id: "com.brave.browser", support: "BraveSoftware/Brave-Browser", commands: ["brave-browser", "brave"], config: "BraveSoftware/Brave-Browser" },
  { name: "Helium", scheme: "chrome", exe: "imput/Helium/Application/chrome.exe", data: "imput/Helium/User Data", app: "Helium", id: "net.imput.helium", support: "net.imput.helium", commands: ["helium", "helium-browser"], config: "net.imput.helium" },
  { name: "Ardia", scheme: "ardia", exe: "Programs/Ardia/Ardia.exe", data: "Ardia/User Data", app: "Ardia", id: "com.ardia.browser", support: "com.ardia.browser/Chromium", commands: ["ardia"] },
  { name: "Arc", scheme: "arc", store: "thebrowsercompany.arc_", data: "LocalCache/Local/Arc/User Data", app: "Arc", id: "company.thebrowser.browser", support: "Arc/User Data" },
  { name: "Dia", scheme: "dia", store: "thebrowsercompany.dia_", data: "LocalCache/Local/Dia/User Data", app: "Dia", id: "company.thebrowser.dia", support: "Dia/User Data" },
  { name: "Comet", scheme: "comet", exe: "Perplexity/Comet/Application/comet.exe", data: "Perplexity/Comet/User Data", app: "Comet", id: "ai.perplexity.comet", support: "Comet" },
  { name: "Vivaldi", scheme: "vivaldi", exe: "Vivaldi/Application/vivaldi.exe", data: "Vivaldi/User Data", app: "Vivaldi", id: "com.vivaldi.vivaldi", support: "Vivaldi", commands: ["vivaldi", "vivaldi-stable"], config: "vivaldi" },
  { name: "Opera", scheme: "opera", exe: "Programs/Opera/opera.exe", app: "Opera", id: "com.operasoftware.opera", support: "com.operasoftware.Opera", commands: ["opera"], config: "opera" },
  { name: "Chromium", scheme: "chrome", exe: "Chromium/Application/chrome.exe", data: "Chromium/User Data", app: "Chromium", id: "org.chromium.chromium", support: "Chromium", commands: ["chromium", "chromium-browser"], config: "chromium" },
];
const exists = (path) => stat(path).then(() => true, () => false);
const same = (a, b) => a.replaceAll("\\", "/").toLowerCase() === b.replaceAll("\\", "/").toLowerCase();

/** The default browser: { exe }, { id } or { command }, by platform. {} when the system does not say. */
export async function readDefault({ platform, read = quiet }) {
  if (platform === "win32") {
    const key = "HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\https\\UserChoice";
    const progId = /ProgId\s+REG_SZ\s+([\w.-]+)/.exec(await read("reg.exe", ["query", key, "/v", "ProgId"]))?.[1];
    const command = progId ? await read("reg.exe", ["query", `HKCR\\${progId}\\shell\\open\\command`, "/ve"]) : "";
    return { exe: /REG_\w*SZ\s+"([^"]+)"/.exec(command)?.[1] };
  }
  if (platform === "darwin") {
    const saved = await read("/usr/bin/defaults", ["read", "com.apple.LaunchServices/com.apple.launchservices.secure", "LSHandlers"]);
    const handler = saved.split(/\n\s*\},?/).find((entry) => /LSHandlerURLScheme\s*=\s*"?https"?;/.test(entry));
    return { id: /LSHandlerRoleAll\s*=\s*"?([\w.-]+)"?;/.exec(handler ?? "")?.[1]?.toLowerCase() };
  }
  return { command: (await read("xdg-settings", ["get", "default-web-browser"])).trim().replace(/\.desktop$/, "") };
}

/**
 * The browsers dither-code can run in, the default one first: { name, page, open, profiles, isDefault }.
 * `open` starts it, `profiles` is where it keeps its profiles, `page` lists its extensions.
 */
export async function findBrowsers({ platform, home, env, read = quiet, macPlaces = ["/Applications", join(home, "Applications")] }) {
  const chosen = await readDefault({ platform, read });
  const packages = platform === "win32" && env.LOCALAPPDATA ? join(env.LOCALAPPDATA, "Packages") : null;
  const store = packages ? await readdir(packages).catch(() => []) : [];
  const found = await Promise.all(KNOWN.map(async (browser) => {
    const entry = { name: browser.name, page: `${browser.scheme}://extensions` };
    if (platform === "win32") {
      if (browser.store) {
        // A Store app has no program to start by path, so the person opens it.
        const folder = store.find((name) => name.toLowerCase().startsWith(browser.store));
        return folder ? { ...entry, open: null, profiles: join(packages, folder, browser.data), isDefault: false } : null;
      }
      if (!browser.exe) return null;
      for (const place of [env.LOCALAPPDATA, env.ProgramFiles, env["ProgramFiles(x86)"]].filter(Boolean)) {
        const exe = join(place, browser.exe);
        if (await exists(exe)) return { ...entry, open: [exe], profiles: browser.data && env.LOCALAPPDATA ? join(env.LOCALAPPDATA, browser.data) : null, isDefault: Boolean(chosen.exe) && same(chosen.exe, exe) };
      }
      return null;
    }
    if (platform === "darwin") {
      for (const place of macPlaces) {
        const app = join(place, `${browser.app}.app`);
        if (await exists(app)) return { ...entry, open: ["/usr/bin/open", "-a", app], profiles: join(home, "Library", "Application Support", browser.support), isDefault: chosen.id === browser.id };
      }
      return null;
    }
    for (const command of browser.commands ?? []) {
      for (const place of (env.PATH ?? "").split(delimiter).filter(Boolean)) {
        const path = join(place, command);
        // Ubuntu's Chromium is a Snap: it keeps its profile elsewhere and cannot open hidden folders.
        const snap = await exists(path) && (/^\/snap\//.test(path.replaceAll("\\", "/")) || /\/snap(\/|$)/.test((await realpath(path).catch(() => "")).replaceAll("\\", "/")));
        if (snap) return { ...entry, open: [path], snap: true, profiles: browser.config ? join(home, "snap", command, "common", browser.config) : null, isDefault: browser.commands.includes(chosen.command.replace(/_.*$/, "")) };
        if (await exists(path)) return { ...entry, open: [join(place, command)], profiles: browser.config ? join(env.XDG_CONFIG_HOME || join(home, ".config"), browser.config) : null, isDefault: browser.commands.includes(chosen.command) };
      }
    }
    return null;
  }));
  const known = found.filter(Boolean);
  // A default browser that is not in the list, when it is a Chromium one.
  const other = known.some(({ isDefault }) => isDefault) ? null : await otherChromium({ platform, chosen, read });
  return [...(other ? [other] : []), ...known].sort((a, b) => Number(b.isDefault) - Number(a.isDefault));
}

/** The default browser by its own files: every Chromium browser ships this one beside its engine. */
async function otherChromium({ platform, chosen, read }) {
  const PAK = "chrome_100_percent.pak";
  const entry = { page: "chrome://extensions", profiles: null, isDefault: true };
  if (platform === "win32" && chosen.exe) {
    const folder = dirname(chosen.exe);
    const inside = await readdir(folder).catch(() => []);
    if (!(await Promise.all(["", ...inside.filter((name) => /^\d+\./.test(name))].map((name) => exists(join(folder, name, PAK))))).some(Boolean)) return null;
    // "chrome.exe" says nothing: many are called that, in <maker>/<browser>/Application.
    const file = basename(chosen.exe).replace(/\.exe$/i, "");
    const above = /^application$/i.test(basename(folder)) ? basename(dirname(folder)) : "";
    return { ...entry, name: /^(chrome|browser|launcher)$/i.test(file) && above ? above : file, open: [chosen.exe] };
  }
  if (platform === "darwin" && /^[\w.-]+$/.test(chosen.id ?? "")) {
    const app = (await read("/usr/bin/mdfind", [`kMDItemCFBundleIdentifier == '${chosen.id}'c`])).split("\n")[0];
    if (!app.endsWith(".app")) return null;
    const frameworks = join(app, "Contents", "Frameworks");
    const engines = (await readdir(frameworks).catch(() => [])).filter((name) => name.endsWith(".framework"));
    if (!(await Promise.all(engines.map((name) => exists(join(frameworks, name, "Resources", PAK))))).some(Boolean)) return null;
    return { ...entry, name: basename(app, ".app"), open: ["/usr/bin/open", "-a", app] };
  }
  return null;
}

/** spawn, or null where it throws at once: Windows does for a program its policy blocks. */
function start(...how) {
  try { return spawn(...how); } catch { return null; }
}

/** Starts the browser, at `url` when given. False when it did not start. */
export async function openBrowser(browser, url) {
  if (!browser.open) return false;
  const [command, ...args] = browser.open;
  return new Promise((done) => {
    const child = start(command, url ? [...args, url] : args, { detached: true, stdio: "ignore" });
    if (!child) { done(false); return; }
    child.once("error", () => done(false));
    child.once("spawn", () => { child.unref(); done(true); });
  });
}

/** Puts text on the clipboard. False when that did not work. */
export async function copyText(text, { platform, env }) {
  const wayland = Boolean(env.WAYLAND_DISPLAY);
  const [command, args, data] = platform === "win32" ? ["clip.exe", [], Buffer.from(`\ufeff${text}`, "utf16le")]
    : platform === "darwin" ? ["/usr/bin/pbcopy", [], text] : wayland ? ["wl-copy", [], text] : ["xclip", ["-selection", "clipboard"], text];
  return new Promise((done) => {
    const child = start(command, args, { stdio: ["pipe", "ignore", "ignore"], windowsHide: true });
    if (!child) { done(false); return; }
    child.once("error", () => done(false));
    child.once("close", (code) => done(code === 0));
    child.stdin.on("error", () => {});
    child.stdin.end(data);
  });
}

/** The id a browser gives an extension with this manifest `key`. */
export function extensionId(key) {
  return [...createHash("sha256").update(Buffer.from(key, "base64")).digest("hex").slice(0, 32)].map((digit) => String.fromCharCode(97 + Number.parseInt(digit, 16))).join("");
}

/**
 * When dither-code last opened its storage in any of the browser's profiles (ms), or 0.
 * Looks only at the dates of dither-code's own storage folder and never opens a browser file.
 */
export async function lastRan(browser, id) {
  if (!browser.profiles) return 0;
  const profiles = await readdir(browser.profiles, { withFileTypes: true }).catch(() => []);
  const times = await Promise.all([".", ...profiles.filter((entry) => entry.isDirectory()).map(({ name }) => name)].map(async (name) => {
    const folder = join(browser.profiles, name, "Local Extension Settings", id);
    const dates = await Promise.all([folder, join(folder, "LOG"), join(folder, "CURRENT")].map((path) => stat(path).then(({ mtimeMs }) => mtimeMs, () => 0)));
    return Math.max(...dates);
  }));
  return Math.max(0, ...times);
}

/** Where the extension's folder is kept; the folder itself is `t3plus` in it. */
export function browserData({ platform, home, env }) {
  if (platform === "win32") return join(env.LOCALAPPDATA || join(home, "AppData", "Local"), "t3plus-browser");
  if (platform === "darwin") return join(home, "Library", "Application Support", "t3plus-browser");
  return join(env.XDG_DATA_HOME || join(home, ".local", "share"), "t3plus-browser");
}
export const extensionFolder = (data) => join(data, "t3plus");
const LIST = "files.json";

/** What is installed: { version, files } or null. Refuses a folder this installer did not make. */
export async function readInstalled(data) {
  const folder = extensionFolder(data);
  const info = await lstat(folder).catch(() => null);
  const list = await readFile(join(data, LIST), "utf8").then(JSON.parse).catch(() => null);
  if (!info) return null;
  if (!info.isDirectory() || list?.madeBy !== "t3plus" || !Array.isArray(list.files)) refuse(`${folder} was not made by this installer, so it was left alone.`);
  return list;
}

/** Writes the extension, or updates it in place. The manifest goes last: its version tells a running dither-code to reload. */
export async function writeExtension(data, files) {
  const folder = extensionFolder(data);
  const before = await readInstalled(data);
  const { version } = JSON.parse(files.get("manifest.json").toString("utf8"));
  const names = [...files.keys()].sort((a, b) => Number(a === "manifest.json") - Number(b === "manifest.json"));
  await mkdir(folder, { recursive: true });
  // Listed first, so a run that was cut short can still be repaired or removed.
  await writeFile(join(data, LIST), JSON.stringify({ madeBy: "t3plus", version, files: [...new Set([...names, ...(before?.files ?? [])])] }));
  for (const name of names) if (!isInside(folder, join(folder, name))) refuse(`Unexpected file name ${name}.`);
  const put = async (name) => {
    const path = join(folder, name);
    if ((await readFile(path).catch(() => null))?.equals(files.get(name))) return;
    await mkdir(dirname(path), { recursive: true });
    await writeFile(`${path}.new`, files.get(name));
    await rename(`${path}.new`, path);
  };
  await Promise.all(names.slice(0, -1).map(put));
  await put("manifest.json");
  for (const name of before?.files ?? []) if (!files.has(name) && isInside(folder, join(folder, name))) await rm(join(folder, name), { force: true });
  await writeFile(join(data, LIST), JSON.stringify({ madeBy: "t3plus", version, files: names }));
  return { folder, version, before: before?.version ?? null };
}

/** Deletes exactly the files this installer wrote, then the folders that are empty after it. */
export async function removeExtension(data) {
  const installed = await readInstalled(data);
  if (!installed) return false;
  const folder = extensionFolder(data);
  const folders = new Set([folder]);
  for (const name of installed.files) {
    const path = join(folder, name);
    if (!isInside(folder, path)) continue;
    await rm(path, { force: true });
    for (let up = dirname(path); isInside(folder, up); up = dirname(up)) folders.add(up);
  }
  await rm(join(data, LIST), { force: true });
  for (const path of [...folders].sort((a, b) => b.length - a.length)) await rmdir(path).catch(() => {});
  await rmdir(data).catch(() => {});
  return true;
}
