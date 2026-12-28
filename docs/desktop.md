# dither-code in the T3 Code desktop app (experimental)

T3 Code's desktop app can load its interface from a folder you choose
([custom frontends](https://t3.codes/docs/custom-frontends)). A small script makes that
folder on your computer: a copy of the interface already inside your installed app, with dither-code
added. The installed app is only read, never changed.

This is experimental and unofficial. dither-code is not made by, affiliated with or supported by the
T3 Code team. The release has only dither-code's own files and the script. Your copy contains T3's
interface and logos, so keep it on your computer and don't share it.

> **A custom frontend has the app's full access.** Code in that folder can read your
> conversations, reach your connected computers and run commands on them. T3 Code asks once
> and doesn't ask again when the files change. Only continue if you trust this code, and
> don't let anyone else write to the folder.

## Install

You need T3 Code 0.1.16 or newer (Stable or Nightly) on macOS or Windows, opened at least once,
and [Node](https://nodejs.org) 20 or newer. Paste this in Terminal, PowerShell or Command
Prompt, not in T3 Code's own terminal:

```sh
npx dither-code
```

npx may ask to install `dither-code` first: press Enter. It downloads `install.mjs` from the latest
dither-code release and runs it. Choose **Desktop app**, or go straight there with `npx dither-code desktop`.
Then it:

1. Finds T3 Code and makes the folder with your copy, in
   `~/Library/Application Support/t3plus-desktop/` or `%LOCALAPPDATA%\t3plus-desktop\`.
2. Explains the access dither-code gets and asks you to type `yes`. Any other answer changes nothing in
   T3 Code, and it shows how to choose the folder yourself.
3. Waits for you to quit T3 Code if it is open, so save unsent text first. It never closes it.
4. Saves the choice in T3 Code's settings and opens the app. dither-code has its own page in
   **Settings**.

Stable and Nightly share one choice of interface. If you have both, it asks which one you use;
the other shows the same copy, which may not work well there. On macOS, Stable may be called
`T3 Code (Beta)`.

To bring your settings from the browser extension, use **Export** in its Backup setting and
**Import** in the desktop app's.

## After an update

Run the same command after each T3 Code update, and for a new dither-code. It asks nothing, because you
already approved the folder. If T3 Code is open, its window reloads, so save unsent text first.
Until you run it, the app keeps showing the older interface, which may not work well with the
newer app. The dither-code page in Settings tells you when that is the case.

## Undo

Put ` remove` after the command: `npx dither-code remove`. It switches T3 Code back to
its own interface, if it was using dither-code, and deletes the folders it made.

**View > Restore Bundled Frontend** in T3 Code also switches back. The app owns that menu, so it
works even when the page is blank. On Windows, tap **Alt** to show it.

| After the command | |
| --- | --- |
| ` desktop` | Only the desktop app, without the question |
| ` help`, ` version` | Words about it. Changes nothing |
| ` browser` | Only your browser ([README](../README.md#browser)) |
| ` remove` | Undo everything, in the browser too |
| ` check` | Say whether a run is needed; writes nothing |
| ` app "<path>"` | Use only this T3 Code: the `.app` on macOS, the install folder on Windows |

## What it changes in T3 Code

One value, `customFrontend`, in `desktop-settings.json` in `~/.t3/userdata/`. This is what
**View > Use Custom Frontend…** saves. Every other setting stays, and the file from before is kept
beside it as `desktop-settings.json.t3plus-backup`. It changes nothing and tells you why if:

- T3 Code already uses another custom frontend
- the file is missing or not in the form T3 Code writes
- `T3CODE_HOME` points somewhere else, so it can't tell which settings the app uses
- it can't tell whether T3 Code is running

T3 Code drops the choice if you use **Restore Bundled Frontend**, or if you go back to a version
older than 0.1.16. If the folder is missing when it starts, it shows its own interface.

## Without npx

This longer command does the same without npm's registry. ` remove` and the others go after the closing quote:

```sh
node -e "(async()=>{const r=await fetch('https://github.com/alextyhwang/dither-code/releases/latest/download/install.mjs');if(r.ok)await import('data:text/javascript;base64,'+Buffer.from(await r.arrayBuffer()).toString('base64'));else throw Error('HTTP '+r.status)})().catch(e=>{console.error('dither-code needs Node 20 or newer and an internet connection:',e.message);process.exitCode=1})"
```

## By hand

`dither-code-desktop-vX.Y.Z.zip` in the [latest release](https://github.com/alextyhwang/dither-code/releases/latest)
has the same files. In its folder, `node stamp.mjs` makes the copy and prints its path without
touching T3 Code's settings. Paste the path in **View > Use Custom Frontend…** and choose **Trust
and Use**. `node stamp.mjs --check` and `--remove` work the same way, but choose **Restore Bundled
Frontend** before `--remove`. From a checkout, `npm install` and `npm run build:desktop` write
`dist-desktop/` and `dist-install/install.mjs`.

## What works

| | Desktop app |
| --- | --- |
| Glow, wallpapers, your own image, glass composer | Yes |
| Bot rows, routines, title-first rows | Yes. Bot status text needs the feeds, see below |
| Usage page panels and charts, with their switches | Yes |
| Codex and Claude pools, Activity and Usage graphs | Yes, from T3's own Usage page. Predicted resets are off in the desktop build |
| Screenshot mode, dither-code Settings, Export and Import | Yes |
| Profile tabs | With a local `t3plus.json` pasted in dither-code Settings |
| Compact sidebar header | No. The app's top row holds the macOS window buttons and moves the window |
| Feeds: round-the-clock usage history, bot status, Weather and Status cards | No. A page can't read them without the extension's worker |
| Tasks and Calendar | No, for the same reason |
| Floating browser preview | Not for tabs on this computer: the app draws those natively, and dither-code leaves them alone. Streamed tabs from other computers are untested |
| Settings sync through Chrome | No. Settings stay in the app |

## When something goes wrong

- **"Not laid out as expected"**: T3 Code changed how it packs its interface. Nothing was
  written. Check for a newer dither-code.
- **"No T3 Code desktop app found"**: add its location, for example
  ` app "/Applications/T3 Code (Nightly).app"` after the command.
- **"needs Node 20 or newer and an internet connection"**: check `node --version`. `HTTP` and a
  number means GitHub did not deliver the file; try again later.
- **"Could not replace"**: another program is using the folder. Close T3 Code and run it again.
- **The window is blank or broken**: choose **View > Restore Bundled Frontend**.
