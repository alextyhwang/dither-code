import assert from "node:assert/strict";
import { chmod, mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { isAppRunning, readChoice, saveChoice, settingsFile } from "../tools/desktop/frontend.mjs";
import { install } from "../tools/desktop/install.mjs";
import { fakeApp, fakePayload } from "./support/fakeT3App.js";

const SETTINGS = { mainWindowBounds: { x: 1, y: 2, width: 900, height: 700 }, updateChannel: "nightly", someFutureKey: { a: [1, null, "é"] } };

/** A computer with a fake T3 Code, its settings, and a person who answers. Nothing here touches the real ones. */
async function computer(platform, work) {
  const root = await realpath(await mkdtemp(join(tmpdir(), "t3plus-install-")));
  const home = join(root, "home");
  const places = [join(root, "apps")];
  const env = { LOCALAPPDATA: join(root, "local") };
  const data = platform === "darwin" ? join(home, "Library", "Application Support", "t3plus-desktop") : join(env.LOCALAPPDATA, "t3plus-desktop");
  const file = join(home, ".t3", "userdata", "desktop-settings.json");
  const name = platform === "darwin" ? "T3 Code (Beta)" : "T3 Code (Nightly)";
  const exe = platform === "darwin" ? `/Applications/${name}.app/Contents/MacOS/${name}` : `"C:\\Programs\\t3code\\${name}.exe"`;
  const pc = {
    root, home, env, data, file, name, exe, places,
    log: [], asked: [], opened: [], waits: 0, answers: [], commands: [], terminal: true, onWait: () => {},
    folder: join(data, platform === "darwin" ? "t3-code-beta" : "t3-code-nightly"),
    app: (version = "0.1.18", appName = name, options) => fakeApp({ platform, place: places[0], name: appName, version, ...options }),
    settings: async (value) => { await mkdir(join(file, ".."), { recursive: true }); await writeFile(file, typeof value === "string" ? value : JSON.stringify(value)); },
    saved: async () => JSON.parse(await readFile(file, "utf8")),
    payload: fakePayload("1.0.0"),
    said: () => pc.log.join("\n"),
    run: (...args) => {
      Object.assign(pc, { log: [], asked: [], opened: [], waits: 0 });
      return install(args, {
        payload: pc.payload, platform, home, env, places, nodeVersion: "22.1.0", isRoot: false, terminal: pc.terminal,
        ask: async (question) => { pc.asked.push(question); return pc.answers.shift() ?? ""; },
        log: (line) => pc.log.push(line),
        processes: async () => pc.commands, openIt: async (app) => { pc.opened.push(app.name); return true; },
        wait: async () => { pc.waits += 1; await pc.onWait(pc.waits); },
      });
    },
  };
  try { await work(pc); } finally { await rm(root, { recursive: true, force: true, maxRetries: 5 }); }
}

for (const platform of ["darwin", "win32"]) {
  const on = (name, work) => test(`${platform}: ${name}`, () => computer(platform, work));

  on("yes sets only customFrontend, keeps a backup, opens the app; later runs ask nothing; remove undoes it", async (pc) => {
    await pc.app();
    await pc.settings(SETTINGS);
    pc.answers = ["yes"];
    assert.equal(await pc.run(), 0, pc.said());
    assert.deepEqual(await pc.saved(), { ...SETTINGS, customFrontend: { directory: pc.folder } });
    assert.equal(await realpath(pc.folder), pc.folder, "T3 only accepts a real path");
    assert.deepEqual(JSON.parse(await readFile(`${pc.file}.t3plus-backup`, "utf8")), SETTINGS);
    assert.deepEqual((await readdir(join(pc.file, ".."))).sort(), ["desktop-settings.json", "desktop-settings.json.t3plus-backup"], "no temporary file");
    assert.deepEqual(pc.opened, [pc.name]);
    assert.ok(pc.said().indexOf("full access") < pc.said().indexOf("Done. "));
    for (const part of ["read your conversations", "reach your connected computers", "run commands", "later changes", "Restore Bundled Frontend", "word remove"]) assert.ok(pc.said().includes(part), part);
    assert.match(pc.asked[0], /Type yes/);

    // T3 and dither-code updates: refreshed in the approved folder, with no question, also without a terminal.
    await pc.app("0.1.19");
    pc.payload = fakePayload("1.0.1");
    pc.terminal = false;
    const before = await readFile(pc.file, "utf8");
    assert.equal(await pc.run("check"), 2);
    assert.equal(await pc.run(), 0);
    assert.deepEqual([pc.asked, pc.opened, pc.waits], [[], [], 0]);
    assert.equal(await readFile(pc.file, "utf8"), before);
    const marker = JSON.parse(await readFile(join(pc.folder, "t3plus-desktop.json"), "utf8"));
    assert.deepEqual([marker.t3Version, marker.t3plusVersion], ["0.1.19", "1.0.1"]);
    assert.equal(await pc.run("check"), 0);

    assert.equal(await pc.run("remove"), 0, pc.said());
    assert.deepEqual(await pc.saved(), SETTINGS);
    assert.deepEqual(await readdir(pc.data).catch(() => []), []);
    assert.equal(await pc.run("remove"), 0, "again is harmless");
  });

  on("anything but yes, or no terminal, changes nothing in T3 and gives the menu steps", async (pc) => {
    await pc.app();
    await pc.settings(SETTINGS);
    const before = await readFile(pc.file, "utf8");
    for (const [answer, terminal] of [["no", true], ["", true], ["y", true], ["yes please", true], ["yes", false]]) {
      pc.answers = [answer];
      pc.terminal = terminal;
      assert.equal(await pc.run(), 0);
      assert.equal(pc.asked.length, terminal ? 1 : 0);
      assert.equal(await readFile(pc.file, "utf8"), before);
      assert.deepEqual(await readdir(join(pc.file, "..")), ["desktop-settings.json"]);
      assert.deepEqual(pc.opened, []);
      assert.ok(pc.said().includes("Use Custom Frontend") && pc.said().includes(pc.folder));
    }
    for (const word of ["yes", "--yes", "-y", "force"]) assert.equal(await pc.run(word), 1, "no word answers the question");
    pc.env.T3PLUS_YES = pc.env.CI = "yes";
    pc.answers = [];
    pc.terminal = true;
    await pc.run();
    assert.equal(await readFile(pc.file, "utf8"), before, "nor does the environment");
  });

  on("waits for a running app to quit, then uses what it saved on the way out", async (pc) => {
    await pc.app();
    await pc.settings(SETTINGS);
    pc.commands = [pc.exe, `${pc.exe} --type=renderer`];
    pc.answers = ["yes"];
    const last = { ...SETTINGS, mainWindowMaximized: true };
    pc.onWait = async (n) => {
      assert.equal((await pc.saved()).customFrontend, undefined, "not written while it runs");
      if (n === 3) { await pc.settings(last); pc.commands = []; }
    };
    assert.equal(await pc.run(), 0, pc.said());
    assert.equal(pc.waits, 3);
    assert.match(pc.said(), /unsent text/);
    assert.deepEqual(await pc.saved(), { ...last, customFrontend: { directory: pc.folder } });

    // Refreshing while it is open only announces the reload; removing waits again.
    pc.commands = [pc.exe];
    pc.onWait = () => {};
    pc.payload = fakePayload("1.0.2");
    assert.equal(await pc.run(), 0);
    assert.equal(pc.waits, 1);
    assert.match(pc.said(), /reloads its window/);
    pc.onWait = () => { pc.commands = []; };
    assert.equal(await pc.run("remove"), 0);
    assert.deepEqual(await pc.saved(), last);
    assert.deepEqual(pc.opened, [pc.name]);
  });

  on("never writes while the app keeps running, cannot be checked, or owns this terminal", async (pc) => {
    await pc.app();
    await pc.settings(SETTINGS);
    const unchanged = async (reason) => {
      pc.answers = ["yes"];
      assert.equal(await pc.run(), 1);
      assert.match(pc.said(), reason);
      assert.ok(pc.said().includes("Use Custom Frontend"));
      assert.deepEqual(await pc.saved(), SETTINGS);
    };
    pc.commands = [pc.exe];
    await unchanged(/still running/);
    pc.env.TERM_PROGRAM = "t3code";
    await unchanged(/own terminal/);
    delete pc.env.TERM_PROGRAM;
    Object.defineProperty(pc, "commands", { get: () => { throw new Error("denied"); } });
    await unchanged(/Could not tell/);
  });

  on("another custom frontend is left alone by install and remove", async (pc) => {
    await pc.app();
    const others = [{ directory: join(pc.root, "my-fork") }, { server: "http://127.0.0.1:5733", publicKey: "k" }];
    for (const customFrontend of others) {
      await pc.settings({ ...SETTINGS, customFrontend });
      pc.answers = ["yes"];
      assert.equal(await pc.run(), 1);
      assert.deepEqual(pc.asked, []);
      assert.ok(pc.said().includes(customFrontend.directory ?? customFrontend.server));
      assert.equal(await pc.run("remove"), 0);
      assert.match(pc.said(), /another custom frontend/);
      assert.deepEqual(await pc.saved(), { ...SETTINGS, customFrontend });
    }
  });

  on("settings that are missing, damaged or of an unknown shape are not written", async (pc) => {
    await pc.app();
    pc.answers = ["yes"];
    assert.equal(await pc.run(), 1);
    assert.match(pc.said(), /Open it once/);
    await assert.rejects(readFile(pc.file), { code: "ENOENT" }, "T3 takes a missing file for a first launch");
    for (const text of ["", "{", "[]", "null", '"x"', '{"customFrontend":"x"}', '{"customFrontend":{"directory":5}}', '{"a":1,} // note']) {
      await pc.settings(text);
      for (const args of [[], ["remove"]]) {
        assert.equal(await pc.run(...args), 1, text);
        assert.match(pc.said(), /left alone because/);
        assert.equal(await readFile(pc.file, "utf8"), text);
      }
      assert.deepEqual(pc.asked, []);
      assert.ok((await readdir(pc.data)).length, "and remove deleted nothing T3 may still use");
    }
  });

  on("a settings file that cannot be written stays as it was", async (pc) => {
    await pc.app();
    await pc.settings(SETTINGS);
    await chmod(pc.file, 0o444);
    pc.answers = ["yes"];
    try {
      assert.equal(await pc.run(), 1);
      assert.match(pc.said(), /Could not change/);
      assert.deepEqual(await pc.saved(), SETTINGS);
      assert.ok((await readdir(join(pc.file, ".."))).every((name) => !name.endsWith(".tmp")));
      assert.deepEqual(pc.opened, []);
    } finally { await chmod(pc.file, 0o666); }
  });

  on("another T3 home, an old Node, sudo and a missing app stop with a reason", async (pc) => {
    assert.equal(await pc.run(), 1);
    assert.match(pc.said(), /No T3 Code desktop app found/);
    await pc.app();
    await pc.settings(SETTINGS);
    pc.env.T3CODE_HOME = join(pc.root, "elsewhere");
    assert.equal(await pc.run(), 1);
    assert.match(pc.said(), /T3CODE_HOME/);
    assert.equal(await pc.run("remove"), 1);
    pc.env.T3CODE_HOME = ` ${join(pc.home, ".t3")} `;
    pc.answers = ["yes"];
    assert.equal(await pc.run(), 0, "the usual home, spelled out");
    const log = [];
    const base = { payload: pc.payload, platform, home: pc.home, env: pc.env, places: pc.places, log: (line) => log.push(line) };
    assert.equal(await install([], { ...base, nodeVersion: "18.20.0", isRoot: false }), 1);
    assert.match(log.join(), /needs Node 20 or newer. This is Node 18/);
    assert.equal(await install([], { ...base, isRoot: true }), 1);
    assert.match(log.join(), /without sudo/);
  });
}

test("macOS: with Stable and Nightly the person picks one, since T3 keeps one choice for both", () => computer("darwin", async (pc) => {
  await pc.app();
  await pc.app("0.1.19-nightly.20261226.6820", "T3 Code (Nightly)");
  await pc.settings(SETTINGS);
  pc.answers = ["", "yes"];
  assert.equal(await pc.run(), 0);
  assert.deepEqual(await pc.saved(), SETTINGS);
  pc.answers = ["2", "yes"];
  assert.equal(await pc.run(), 0);
  assert.match(pc.said(), /one choice for all/);
  assert.equal((await pc.saved()).customFrontend.directory, join(pc.data, "t3-code-nightly"));
  assert.deepEqual(pc.opened, ["T3 Code (Nightly)"]);
  assert.equal(await pc.run(), 0);
  assert.deepEqual(pc.asked, [], "already chosen");
}));

test("an app that is updated as it quits gets a fresh copy before T3 is pointed at it", () => computer("darwin", async (pc) => {
  await pc.app();
  await pc.settings(SETTINGS);
  pc.commands = [pc.exe];
  pc.answers = ["yes"];
  pc.onWait = async () => { await pc.app("0.1.19"); pc.commands = []; };
  assert.equal(await pc.run(), 0);
  assert.equal(JSON.parse(await readFile(join(pc.folder, "t3plus-desktop.json"), "utf8")).t3Version, "0.1.19");
}));

test("only the app itself counts as running, not its binary used as Node", () => {
  const mac = "/Applications/T3 Code (Beta).app/Contents";
  for (const [command, expected] of [
    [`${mac}/MacOS/T3 Code (Beta)`, true],
    [`${mac}/MacOS/T3 Code (Beta) t3code://threads/a/b`, true],
    ["/Users/me/Applications/T3 Code.app/Contents/MacOS/T3 Code", true],
    [`${mac}/Frameworks/T3 Code (Beta) Helper (GPU).app/Contents/MacOS/T3 Code (Beta) Helper (GPU) --type=gpu-process`, true],
    [`${mac}/MacOS/T3 Code (Beta) ${mac}/Resources/app.asar/apps/server/dist/bin.mjs serve`, false],
    ["/usr/bin/vim /tmp/T3 Code notes", false],
    ["node /opt/other.mjs", false],
    ["", false],
  ]) assert.equal(isAppRunning([command], "darwin"), expected, command);
  const exe = '"C:\\Users\\me\\AppData\\Local\\Programs\\t3code\\T3 Code (Nightly).exe"';
  for (const [command, expected] of [
    [exe, true],
    [`${exe} --type=renderer --app-path=C:\\x\\app.asar\\a.js`, true],
    [`${exe} "C:\\x\\server.asar\\apps\\server\\dist\\bin.mjs" serve`, false],
    ["?", true],
  ]) assert.equal(isAppRunning([command], "win32"), expected, command);
  assert.equal(isAppRunning([], "win32"), false);
});

test("a change made between reading and writing is not overwritten", () => computer("win32", async (pc) => {
  await pc.settings(SETTINGS);
  const { file } = settingsFile(pc);
  const choice = await readChoice(file, pc.data);
  await pc.settings({ ...SETTINGS, mainWindowMaximized: true });
  await assert.rejects(saveChoice(choice, pc.folder), /changed meanwhile/);
  assert.equal((await pc.saved()).mainWindowMaximized, true);
}));
