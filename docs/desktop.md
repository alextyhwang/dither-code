# t3+ in the T3 Code desktop app (experimental)

T3 Code's desktop app can load its interface from a folder you choose
([custom frontends](https://t3.codes/docs/custom-frontends)). A small script makes that
folder on your computer: a copy of the interface already inside your installed app, with t3+
added. The installed app is only read, never changed.

This is experimental and unofficial. t3+ is not made by, affiliated with or supported by the
T3 Code team. The release has only t3+'s own files and the script. Your copy contains T3's
interface and logos, so keep it on your computer and don't share it.

> **A custom frontend has the app's full access.** Code in that folder can read your
> conversations, reach your connected computers and run commands on them. T3 Code asks once
> and doesn't ask again when the files change. Only continue if you trust this code, and
> don't let anyone else write to the folder.

## Install

You need T3 Code 0.1.16 or newer (Stable or Nightly) on macOS or Windows, and
[Node](https://nodejs.org) 20 or newer.

1. Get `t3plus-desktop-vX.Y.Z.zip` from the
   [latest release](https://github.com/alextyhwang/t3plus/releases/latest), if it has one,
   and unzip it. Or build it from a checkout with `npm install` and `npm run build:desktop`,
   which writes `dist-desktop/`.
2. Open a terminal in that folder and run:

   ```sh
   node stamp.mjs
   ```

   It finds each T3 Code app, makes a folder for it, checks the result and prints the path:

   | | Folder |
   | --- | --- |
   | macOS | `~/Library/Application Support/t3plus-desktop/<app name>` |
   | Windows | `%LOCALAPPDATA%\t3plus-desktop\<app name>` |

3. Save any unsent text in T3 Code, because the window reloads.
4. In T3 Code, open **View > Use Custom Frontend…** (on Windows, tap **Alt** to show the
   menu). Paste the path and choose **Trust and Use**.
5. Open **Settings > t3+**.

If you have both Stable and Nightly, each gets its own folder. Choose the one that matches
the app. On macOS, Stable may be called `T3 Code (Beta)`.

To bring your settings from the browser extension, use **Export** in its Backup setting and
**Import** in the desktop app's.

## After an update

Run `node stamp.mjs` again after each T3 Code update, and after you download a new t3+. Until
you do, the app keeps showing the older interface, which may not work well with the newer app.
The folder's path stays the same, so you don't choose it again. An open window reloads when the
new copy is in place, so save unsent text first.

`node stamp.mjs --check` tells you whether a run is needed and writes nothing.

## Undo

1. In T3 Code, choose **View > Restore Bundled Frontend**. The app owns this menu, so it works
   even when the page is blank.
2. Run `node stamp.mjs --remove`. It deletes only folders the script made.

## What works

| | Desktop app |
| --- | --- |
| Glow, wallpapers, your own image, glass composer | Yes |
| Bot rows, routines, title-first rows | Yes. Bot status text needs the feeds, see below |
| Usage page panels and charts, with their switches | Yes |
| Screenshot mode, t3+ Settings, Export and Import | Yes |
| Profile tabs | With a local `t3plus.json` pasted in t3+ Settings |
| Compact sidebar header | No. The app's top row holds the macOS window buttons and moves the window |
| Feeds: pool graphs, usage widgets, bot status, Weather and Status cards | No. A page can't read them without the extension's worker |
| Tasks and Calendar | No, for the same reason |
| Floating browser preview | Not for tabs on this computer: the app draws those natively, and t3+ leaves them alone. Streamed tabs from other computers are untested |
| Settings sync through Chrome | No. Settings stay in the app |

## When something goes wrong

- **"Not laid out as expected"**: T3 Code changed how it packs its interface. Nothing was
  written. Check for a newer t3+.
- **"No T3 Code app found"**: pass its location, for example
  `node stamp.mjs --app "/Applications/T3 Code (Nightly).app"`, or the install folder on Windows.
- **"Could not replace"**: another program is using the folder. Close T3 Code and run it again.
- **The window is blank or broken**: choose **View > Restore Bundled Frontend**.
