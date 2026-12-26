# t3+

t3+ gives [T3 Code](https://t3.codes) a pixel-art look and a few things it's missing: usage
graphs, bot threads that look like chat contacts, sidebar profiles, and a screenshot mode that
hides your private names. It's a Chrome extension for the web app, with an experimental
version for the [desktop app](docs/desktop.md).

It only styles the page T3 already renders. There's no fork of T3, and it never writes
anything to T3.

![t3+ on T3 Code's new-thread page: the dithered glow, glass composer and usage widgets](docs/images/home.png)

<sub>The names and usage numbers in these pictures are made up.</sub>

t3+ is an unofficial, personal project, not made by or affiliated with the T3 Code team.
T3 changes often, so an update can break part of it until it's fixed here.

## What it adds

### Usage you can read at a glance

T3's Usage page gets one panel per provider, with every limit as a compact dithered bar. Set up
the [usage feed](docs/setup.md) and each panel starts with a graph of your whole Claude or Codex
pool: what's left, when it runs out at your usual pace, and when it refills. Scroll or pinch a
graph to zoom from the week in to a single day.

![T3's Usage page with Claude and Codex panels: a pool graph above compact Session and Weekly bars](docs/images/usage-limits.png)

The Cost and Tokens charts are dithered too, and picking another time range zooms through time
to it.

![The Tokens chart zooming from 30 days to 7 days, to the past 24 hours, and out to 90 days](docs/images/usage-zoom.gif)

With the feed, the same pools, a tokens-per-day heatmap and optional Weather and Status cards sit
under the new-thread composer, and the current provider's pool shows in thread details.

### A calmer sidebar

- **Bots.** Add `[[t3plus:bot:v1]]` to a thread's title and it shows up like a chat contact: a
  pixel face that reacts to its status, a clean name, and what it's doing or when it runs next.
- **Routines.** Scheduled threads sit side by side in groups, like pinned chats. A badge shows
  only what wants you, or the time to the next run.
- **Profiles.** Tabs such as All, Work and Personal hide everything else. Right-click any
  thread to move its project to a profile.
- **Title first.** Rows lead with the title, and settling a thread opens the next one you see.
- **Assistant group.** Give one project its own row at the top, with its threads under it. See
  [docs/assistant-group.md](docs/assistant-group.md).

### A look you can change

A dithered glow sits behind a see-through composer. Pick Bayer, Grain or Spectrum pixels, a
smooth gradient, one of the bundled Aurora, Contours and Facets wallpapers, or your own image.
It follows your T3 theme color. A [floating browser preview](docs/floating-preview.md) can sit
below thread details or expand over the chat.

### Screenshot mode

Press **Alt+Shift+D** and thread titles, projects, branches, machines, profiles, bots and
message text turn into believable stand-ins. Press it again and everything comes back. Only the
visible text changes, so T3's data is never touched.

![A thread in screenshot mode, with the Claude pool in the thread details panel](docs/images/thread.png)

Widgets, usage numbers, pictures in messages and T3's side panels stay real, so check a picture
before you share it.

### A switch for each part

The t3+ page in T3's Settings has a live preview and turns each feature on or off. The toolbar
icon opens it.

![The t3+ settings: switches for profile tabs, bot rows, screenshot mode, usage widgets and the Usage page](docs/images/settings.png)

## Install

With [Node](https://nodejs.org) 20 or newer, paste this in Terminal, PowerShell or Command Prompt:

```sh
npx t3plus
```

It finds your browser and the T3 Code desktop app, and asks where you want t3+: the desktop app,
the browser or both. Run the same command for updates; it then asks nothing. `npx t3plus remove`
undoes everything.

### In your browser

Works in Chrome, Helium, Ardia, Arc, Dia, Edge, Brave and other Chromium browsers. Browsers don't let a
program add an extension, so you do one step yourself: the installer puts the files in place, opens
your browser, copies what you need to paste, and tells you when t3+ is running. To go straight
there, use `npx t3plus browser`.

After an update, t3+ reloads itself within a minute. Your settings stay.

The glow, composer, wallpapers, screenshot mode, bot faces and the Usage page's bars and charts
work right away. The pool graphs, usage widgets, bot status and profile tabs read small JSON
files that you publish from the machine running T3, and they need a build that knows where
those files are. [docs/setup.md](docs/setup.md) explains both.

<details>
<summary>By hand, without Node</summary>

1. Download `t3plus-vX.Y.Z.zip` from the
   [latest release](https://github.com/alextyhwang/t3plus/releases/latest) and unzip it.
2. Open `chrome://extensions` (or the same page in another Chromium browser) and turn on
   Developer mode.
3. Click Load unpacked and pick the unzipped folder.
4. Reload https://app.t3.codes and click the t3+ toolbar icon to open its settings.

To update, unzip the new release over the old folder.

</details>

### In the T3 Code desktop app (experimental)

For macOS and Windows. The installer makes a copy of your app's interface with t3+ added, explains
the access t3+ gets, and asks before T3 Code uses it. **t3+ then has the app's full access**: it can
read conversations, reach connected computers and run commands. Run `npx t3plus` again after each
T3 Code or t3+ update. The feeds, Tasks and Calendar need the browser extension. More in
[docs/desktop.md](docs/desktop.md).

### Building from source

You need Node 20 or newer.

```sh
git clone https://github.com/alextyhwang/t3plus.git
cd t3plus
npm install
npm run build        # writes dist/; load that folder instead
```

Your feed folder and the optional integrations are set in `src/personal.js`
([docs/setup.md](docs/setup.md)).

## Privacy

The content script runs only on `https://app.t3.codes/*`. Its only permissions are
`storage`, `alarms` (once a minute it looks whether its own files were updated) and the
origins you add for your own feeds, which the background worker fetches at exact URLs
without cookies or redirects. It doesn't call T3's API, read
cookies or send anything to T3. Settings stay in your browser, with a copy in Chrome
Sync and in T3's page storage so a reinstall keeps them.

The installer looks for known browsers and asks your system which one is the default. To notice
that t3+ was added, it checks the dates of t3+'s own storage folder in the browser you picked. It
opens no other browser file.

## Development

| Command | What it does |
| --- | --- |
| `npm run build` | build the extension into `dist/` |
| `npm run dev` | rebuild on change |
| `npm test` | unit tests (node:test + jsdom) |
| `npm run verify` | build + test; run before committing |
| `npm run harness` | serve the T3-shaped harness at `http://127.0.0.1:4378/env1/a1` |
| `CHROME=/path/to/chrome npm run screenshots` | render harness scenarios to `harness/out/` |
| `CHROME=/path/to/chrome npm run perf -- --runs 3` | measure t3+'s CPU, storage, Sync and DOM work over a scripted session ([numbers](docs/notes/PERFORMANCE.md)) |
| `npm run release:package` | build `release/t3plus-vX.Y.Z.zip` |
| `npm run release:check` | load that ZIP in Chromium against the harness fixture (needs Python 3.12 and Playwright) |
| `node harness/moods.mjs` | write `harness/out/moods.html` with every bot mood frame |
| `python tools/make_icon.py` | redraw the extension icons (needs Pillow) |

Every T3 selector t3+ depends on is in `src/config.js`. When T3 changes its markup, start
there. Changes are in [CHANGELOG.md](CHANGELOG.md) and plans in [ROADMAP.md](ROADMAP.md).

## License

[PolyForm Noncommercial 1.0.0](LICENSE). You can use, fork and change t3+ for any
noncommercial purpose. If you share it or a fork, keep the `Required Notice` line from
`LICENSE` so the original is credited. Commercial use, including use by a company for its
business, isn't allowed.
