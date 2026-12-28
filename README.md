# dither-code: a companion extension and frontend for T3 Code

[![Latest release](https://img.shields.io/github/v/release/alextyhwang/dither-code?display_name=tag&sort=semver&color=766dff)](https://github.com/alextyhwang/dither-code/releases/latest)
[![License](https://img.shields.io/badge/license-PolyForm%20Noncommercial-766dff)](LICENSE)

dither-code (formerly t3+) is an unofficial companion for [T3 Code](https://t3.codes), created and
maintained by [Alex Wang](https://github.com/alextyhwang). It adds a pixel-art glow, usage
widgets, bot threads, sidebar profiles, a screenshot mode and a browser preview while leaving
T3's own data untouched. It ships as a browser extension and an experimental custom
frontend for the desktop app.

![T3 Code turns into T3 Code with dither-code: usage graphs, predicted resets, bot threads and themes](docs/images/demo.gif)

<sub>The names and usage numbers in these pictures are made up. dither-code is not made by or affiliated
with the T3 Code team.</sub>

## Launch preview

![dither-code launch video showing animated themes, widgets and activity](docs/images/dither-code-launch.gif)

The launch preview shows the theme switching, activity states, widgets and readable usage bars.

## What it adds

### Usage you can read at a glance

Four graphs sit under the new-thread composer: what is left of your Codex and Claude limits, a
tokens-per-day heatmap, and your usage and spend. The pools show the next reset and whether you will
run out at your usual pace. T3's Usage page gets one panel per provider, with every limit as a
compact dithered bar.

There is nothing to set up. Click **Show my graphs** once: it opens T3's own Usage page, and
dither-code draws what that page shows. The numbers are kept in your browser and update each time the
Usage page is open, so the pools' history grows from the day you install it. To keep them updating
while T3 is closed, or to add Weather and Status cards, you can run a [usage feed](docs/setup.md).

![T3's Usage page with Claude and Codex panels](docs/images/usage-limits.png)

### A calmer sidebar

- **Bots.** Add `[[dither-code:bot:v1]]` to a thread title and it becomes a chat contact with a pixel
  face, a clean name and the work or next run that matters most.
- **Profiles.** Tabs such as All, Work and Personal hide everything outside the selected profile.
  Right-click a thread or project to move it.
- **Title first.** Rows can lead with the title, with a compact header and a focused status view.
- **Floating browser preview.** Keep a browser surface below thread details or expand it into the
  chat column. See [the behavior notes](docs/floating-preview.md).

### Themes

![The Glow, Coral, Wave, Sunset and Planet themes, each one spreading over the last in pixels](docs/images/themes.gif)

Five are ready to use. Open **Settings > dither-code** and click one; the send button, the Activity
cells and the switches change color with it.

| | |
| --- | --- |
| ![Coral: an orange and red glow](docs/images/theme-coral.webp)<br>**Coral** | ![Wave: a teal wave](docs/images/theme-wave.webp)<br>**Wave** |
| ![Sunset: orange bands over blue hills](docs/images/theme-sunset.webp)<br>**Sunset** | ![Planet: a ringed planet over purple clouds](docs/images/theme-planet.webp)<br>**Planet** |

The fifth, **Glow**, is what a new install shows and follows your T3 theme color.

**Your own** starts from the theme you have on. Pick Bayer, Grain or Spectrum pixels or a smooth
gradient, a color, a bundled wallpaper or your own image, the pixel size and the strength. The look you
make is kept while you try the others. Your image stays in your browser.

<sub>The Wave, Sunset and Planet pictures were made with an AI image generator.</sub>

### Screenshot mode

Press **Alt+Shift+D** and thread titles, projects, branches, machines, profiles, bots and message
text turn into believable stand-ins. Press it again and everything comes back. Only visible text
changes, so T3's data is never touched.

![A thread in screenshot mode](docs/images/thread.png)

Widgets, usage numbers, pictures in messages and T3's side panels stay real, so check a picture
before you share it.

### Settings that stay yours

The dither-code page in T3's Settings has a live preview, the themes and a switch for each feature. Settings stay in
your browser, with a copy in Chrome Sync and T3's page storage so a reinstall keeps them.

![The dither-code settings page](docs/images/settings.png)

## Install

You need [Node](https://nodejs.org) 20 or newer. The recommended first install is one command.

```sh
npx dither-code
```

The installer asks where you use T3 Code, then sets up the browser, the desktop app or both. Run
the same command for updates. Add `remove` to undo it all.

### Browser

```sh
npx dither-code browser
```

This works with Chrome, Helium, Ardia, Arc, Dia, Edge, Brave and other Chromium browsers. The
installer puts the extension files in place, opens the browser's extension page and tells you the
one step the browser still requires. To install by hand, download the [latest release](https://github.com/alextyhwang/dither-code/releases/latest), unzip it, choose **Load unpacked** in
`chrome://extensions`, and reload `https://app.t3.codes`.

### T3 Code desktop app

```sh
npx dither-code desktop
```

The desktop build is experimental for macOS and Windows. Read [the desktop safety notes](docs/desktop.md)
before installing because a custom frontend has the app's full access. Run the same command after a
T3 Code or dither-code update.

### Browser and desktop together

```sh
npx dither-code
```

The installer asks which surfaces you want and keeps the same settings where the two builds share a
feature. `npx dither-code remove` switches T3 back and removes the files it created.

### Coming from t3+

dither-code is the same project under a new name. Run `npx dither-code` once: it updates the copy you
already have and keeps your settings. Bot threads marked `[[t3plus:bot:v1]]` still work, and some
folders and feed files keep `t3plus` in their names so existing setups don't break.

## Integrations

Everything above works without these. Optional feeds publish small JSON files for round-the-clock
usage history, profiles, bot status, Weather and Status cards.
They are configured for your own machine in `src/personal.js`. See [docs/setup.md](docs/setup.md)
for the feed layout, privacy boundaries and release setup.

## Privacy

The browser content script runs only on `https://app.t3.codes/*`. Its permissions are `storage`,
`alarms` and the exact feed origins you add. It does not call T3's API, read cookies or send your
T3 data anywhere. For the usage graphs it reads the numbers on T3's Usage page while you have that page
open, and keeps them in the extension's storage: percentages, reset times, account labels as T3 shows
them (never an email address) and daily totals. The background worker fetches feed files at exact URLs
without cookies or redirects.

**Predicted resets** are the one thing it asks the internet for by itself. While a pool graph is on
screen, the background worker asks three public trackers, at most every 15 minutes, whether a reset of
everyone's Codex or Claude limits has been announced: [codex-resets.com](https://codex-resets.com),
[gpt-resets.com](https://gpt-resets.com) when that one fails, and [claude-reset.com](https://claude-reset.com).
The request carries no cookies and says nothing about you or your usage, but like any web request it
shows those sites your IP address. To turn it off, use **Settings > dither-code > More options >
Predicted resets**. Thank you to those projects; GPT Resets and Claude Code Resets share their data
under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

The desktop build is different. A custom frontend has the access T3 gives its own interface,
including conversations, connected computers and commands. Read [docs/desktop.md](docs/desktop.md)
and continue only if you trust the code.

## Building from source

```sh
npm install
npm run build
```

Then choose **Load unpacked** in `chrome://extensions` and pick `dist/`.

## Development

| Command | What it does |
| --- | --- |
| `npm run build` | Build the browser extension into `dist/` |
| `npm run build:desktop` | Build the desktop frontend copy |
| `npm run dev` | Rebuild on change |
| `npm test` | Run the unit tests |
| `npm run verify` | Build and test before committing |
| `npm run harness` | Serve the T3-shaped harness |
| `npm run screenshots` | Render harness scenarios to `harness/out/` |
| `npm run release:package` | Build `release/dither-code-vX.Y.Z.zip` |
| `npm run release:check` | Check the release ZIP against the harness |

Every T3 selector dither-code depends on is in `src/config.js`. When T3 changes its markup, start there.
Changes are in [CHANGELOG.md](CHANGELOG.md) and plans are in [ROADMAP.md](ROADMAP.md).

## License

[PolyForm Noncommercial 1.0.0](LICENSE) permits noncommercial use, forks and changes. If you share
dither-code or a fork, keep every `Required Notice:` line from [LICENSE](LICENSE) so the project is
credited. Commercial use, including use by a company for its business, requires separate permission.
