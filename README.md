# dither-code - a companion extension and frontend for T3 Code

[![Latest release](https://img.shields.io/github/v/release/alextyhwang/t3plus?display_name=tag&sort=semver&color=766dff)](https://github.com/alextyhwang/t3plus/releases/latest)
[![License](https://img.shields.io/badge/license-PolyForm%20Noncommercial-766dff)](LICENSE)

'dither-code' (formerly t3+) companion for [T3 Code](https://t3.codes), created and
maintained by [Alex Wang](https://github.com/alextyhwang). It adds a pixel-art glow, usage
widgets, bot threads, sidebar profiles, a screenshot mode and a browser preview while leaving
T3's own data untouched.

This is the canonical repository for t3+. Forks and improvements are welcome for noncommercial
use. Please keep the `Required Notice` from [LICENSE](LICENSE) in every shared copy.

![A short t3+ walkthrough showing the new-thread page and a thread](docs/images/demo.gif)

<sub>The names and usage numbers in these pictures are made up. t3+ is not made by or affiliated
with the T3 Code team.</sub>

## What it adds

### Usage you can read at a glance

T3's Usage page gets one panel per provider, with every limit as a compact dithered bar. Set up
the [usage feed](docs/setup.md) and each panel can show the Claude or Codex pool, a forecast at
your usual pace, a tokens-per-day heatmap and T3's usage and spend charts. Optional Weather and
Status cards sit under the new-thread composer, and the current provider's pool appears in thread
details.

![T3's Usage page with Claude and Codex panels](docs/images/usage-limits.png)

### A calmer sidebar

- **Bots.** Add `[[t3plus:bot:v1]]` to a thread title and it becomes a chat contact with a pixel
  face, a clean name and the work or next run that matters most.
- **Profiles.** Tabs such as All, Work and Personal hide everything outside the selected profile.
  Right-click a thread or project to move it.
- **Title first.** Rows can lead with the title, with a compact header and a focused status view.
- **Floating browser preview.** Keep a browser surface below thread details or expand it into the
  chat column. See [the behavior notes](docs/floating-preview.md).

### A look you can change

A dithered glow sits behind a see-through composer. Pick Bayer, Grain or Spectrum pixels, a smooth
gradient, one of the bundled Aurora, Contours and Facets wallpapers, or your own image. It follows
your T3 theme color.

### Screenshot mode

Press **Alt+Shift+D** and thread titles, projects, branches, machines, profiles, bots and message
text turn into believable stand-ins. Press it again and everything comes back. Only visible text
changes, so T3's data is never touched.

![A thread in screenshot mode](docs/images/thread.png)

Widgets, usage numbers, pictures in messages and T3's side panels stay real, so check a picture
before you share it.

### Settings that stay yours

The t3+ page in T3's Settings has a live preview and a switch for each feature. Settings stay in
your browser, with a copy in Chrome Sync and T3's page storage so a reinstall keeps them.

![The t3+ settings page](docs/images/settings.png)

## Install

You need [Node](https://nodejs.org) 20 or newer. The recommended first install is one command.

```sh
npx t3plus
```

The installer asks where you use T3 Code, then sets up the browser, the desktop app or both. Run
the same command for updates. Add `remove` to undo it all.

### Browser

```sh
npx t3plus browser
```

This works with Chrome, Helium, Ardia, Arc, Dia, Edge, Brave and other Chromium browsers. The
installer puts the extension files in place, opens the browser's extension page and tells you the
one step the browser still requires. To install by hand, download the [latest release](https://github.com/alextyhwang/t3plus/releases/latest), unzip it, choose **Load unpacked** in
`chrome://extensions`, and reload `https://app.t3.codes`.

### T3 Code desktop app

```sh
npx t3plus desktop
```

The desktop build is experimental for macOS and Windows. Read [the desktop safety notes](docs/desktop.md)
before installing because a custom frontend has the app's full access. Run the same command after a
T3 Code or t3+ update.

### Browser and desktop together

```sh
npx t3plus
```

The installer asks which surfaces you want and keeps the same settings where the two builds share a
feature. `npx t3plus remove` switches T3 back and removes the files it created.

## Integrations

Optional feeds publish small JSON files for usage, profiles, bot status, Weather and Status cards.
They are configured for your own machine in `src/personal.js`. See [docs/setup.md](docs/setup.md)
for the feed layout, privacy boundaries and release setup.

## Privacy

The browser content script runs only on `https://app.t3.codes/*`. Its permissions are `storage`,
`alarms` and the exact feed origins you add. It does not call T3's API, read cookies or send your
T3 data anywhere. The background worker fetches feed files at exact URLs without cookies or
redirects.

The desktop build is different. A custom frontend has the access T3 gives its own interface,
including conversations, connected computers and commands. Read [docs/desktop.md](docs/desktop.md)
and continue only if you trust the code.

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
| `npm run release:package` | Build `release/t3plus-vX.Y.Z.zip` |
| `npm run release:check` | Check the release ZIP against the harness |

Every T3 selector t3+ depends on is in `src/config.js`. When T3 changes its markup, start there.
Changes are in [CHANGELOG.md](CHANGELOG.md) and plans are in [ROADMAP.md](ROADMAP.md).

## License

[PolyForm Noncommercial 1.0.0](LICENSE) permits noncommercial use, forks and changes. If you share
t3+ or a fork, keep every `Required Notice:` line from [LICENSE](LICENSE) so the project is
credited. Commercial use, including use by a company for its business, requires separate permission.
