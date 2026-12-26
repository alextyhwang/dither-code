// T3 Code's saved choice of interface, for install.mjs: which settings file holds
// it, whether the app is running, and changing that one key.
//
// From T3's source (apps/desktop/src): app/DesktopStatePaths.ts puts the file in
// <T3CODE_HOME or ~/.t3>/userdata/, for Stable and Nightly alike, so both apps
// share one choice. settings/DesktopAppSettings.ts reads it once at startup and
// rewrites all of it from memory on every change, so an edit made while the app
// runs would be lost. app/DesktopCustomFrontend.ts ignores a saved folder that
// differs from its real path. app/DesktopCliCommand.ts takes a missing file for a
// first launch, so it is never created here.
import { execFile, spawn } from "node:child_process";
import { constants } from "node:fs";
import { access, open, readFile, realpath, rename, rm, stat, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { isInside, refuse } from "./stamp.mjs";

/** The settings file. `unsure` when this terminal names another T3 home than an app opened normally would use. */
export function settingsFile({ home, env }) {
  const standard = join(home, ".t3");
  const custom = env.T3CODE_HOME?.trim();
  return { file: join(standard, "userdata", "desktop-settings.json"), unsure: Boolean(custom) && resolve(custom) !== resolve(standard) };
}

const isRecord = (value) => typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * What T3 has saved. `kind`:
 *   missing     no file: T3 Code has not run yet
 *   unreadable  not the shape T3 writes, with `why`
 *   none        T3's own interface
 *   ours        a folder under `data`; `usable` when T3 will accept it at startup
 *   other       another custom frontend, named by `label`
 */
export async function readChoice(file, data) {
  let target;
  let text;
  try {
    target = await realpath(file); // T3 also writes through a link
    text = await readFile(target, "utf8");
  } catch (error) {
    return error.code === "ENOENT" ? { kind: "missing", file } : { kind: "unreadable", file, why: `it cannot be read (${error.code})` };
  }
  const unreadable = (why) => ({ kind: "unreadable", file: target, why });
  let settings;
  try { settings = JSON.parse(text); } catch { return unreadable("it is not plain JSON"); }
  if (!isRecord(settings)) return unreadable("it is not a settings object");
  const found = { file: target, text, settings };
  const saved = settings.customFrontend;
  if (saved === undefined || saved === null) return { kind: "none", ...found };
  if (!isRecord(saved)) return unreadable("its customFrontend is not in a known form");
  if (typeof saved.server === "string") return { kind: "other", label: saved.server, ...found };
  if (typeof saved.directory !== "string" || !saved.directory) return unreadable("its customFrontend is not in a known form");
  const real = await realpath(saved.directory).catch(() => null);
  const root = await realpath(data).catch(() => resolve(data));
  const ours = [real, resolve(saved.directory)].some((path) => path && path !== root && (isInside(root, path) || isInside(resolve(data), path)));
  return ours ? { kind: "ours", directory: saved.directory, usable: real === saved.directory, ...found } : { kind: "other", label: saved.directory, ...found };
}

/** Sets (or with null clears) customFrontend in the file `choice` was read from, and keeps every other key. */
export async function saveChoice(choice, directory) {
  const { file, text, settings } = choice;
  const next = { ...settings };
  if (directory === null) delete next.customFrontend;
  else next.customFrontend = { directory };
  const failed = (error) => refuse(`Could not change ${file} (${error.code ?? error.message}). It is as it was.`);
  const temporary = `${file}.${process.pid}.t3plus.tmp`;
  const backup = `${file}.t3plus-backup`;
  try {
    // A rename would replace a read-only file on macOS.
    await access(file, constants.W_OK);
    const { mode } = await stat(file);
    await writeFile(backup, text, { mode });
    const handle = await open(temporary, "wx", mode);
    try {
      await handle.writeFile(`${JSON.stringify(next)}\n`);
      await handle.sync();
    } finally { await handle.close(); }
    if ((await readFile(file, "utf8")) !== text) throw new Error("it changed meanwhile");
    await rename(temporary, file);
  } catch (error) {
    failed(error);
  } finally {
    await rm(temporary, { force: true }).catch(() => {});
  }
  return backup;
}

const MAC_PROCESS = /^\/.*?\/T3 Code(?: \([A-Za-z0-9 ]+\))?\.app\/Contents\/(?:MacOS|Frameworks)\//;

/**
 * Whether one of these command lines is the app itself. Its binary also runs as
 * plain Node for the `t3` command and the background service, which never touch
 * the desktop settings and can outlive the app: those name a script to run.
 */
export function isAppRunning(commands, platform) {
  return commands.some((command) => {
    if (platform === "darwin" && !MAC_PROCESS.test(command)) return false;
    return /\s--type=/.test(command) || !/\.[cm]?js(?=["\s]|$)/.test(command);
  });
}

const run = promisify(execFile);
const systemRoot = (env) => env.SystemRoot || env.SYSTEMROOT || "C:\\Windows";

/** Command lines of this user's processes that may be T3 Code. */
export async function listProcesses({ platform, env }) {
  if (platform === "darwin") return (await run("/bin/ps", ["-xww", "-o", "args="], { maxBuffer: 64 * 1024 * 1024 })).stdout.split("\n");
  // "?" for one that hides its command line, so it counts as running.
  const script = "$s=(Get-Process -Id $PID).SessionId; Get-CimInstance Win32_Process -Filter \"Name LIKE 'T3 Code%.exe'\" -ErrorAction Stop | Where-Object { $_.SessionId -eq $s } | ForEach-Object { if ($_.CommandLine) { $_.CommandLine } else { '?' } }";
  const powershell = join(systemRoot(env), "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  const { stdout } = await run(powershell, ["-NoProfile", "-NonInteractive", "-Command", script], { windowsHide: true });
  return stdout.split(/\r?\n/).filter(Boolean);
}

/** Opens the app as a click would, without this terminal's environment. */
export function openApp(app, { platform, env }) {
  const [command, args] = platform === "darwin" ? ["/usr/bin/open", ["-a", app.path]] : [join(systemRoot(env), "explorer.exe"), [join(app.path, `${app.name}.exe`)]];
  return new Promise((done) => {
    const child = spawn(command, args, { detached: true, stdio: "ignore" });
    child.once("error", () => done(false));
    child.once("spawn", () => { child.unref(); done(true); });
  });
}
