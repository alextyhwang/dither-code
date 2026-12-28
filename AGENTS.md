# Working on dither-code

- Run `npm run verify` before committing.
- T3 selectors live in `src/config.js`. When T3 changes its markup, start there.
- Every endpoint and integration comes from `src/personal.js`; `src/hosts.js` derives
  each URL from it. The shipped file configures nothing, so a fresh build fetches
  nothing. Tests run against `test/support/personal.js` (example hosts), loaded in
  its place by `test/support/register.mjs`.
- `manifest.json` must grant the origin of every endpoint `src/personal.js` sets
  (checked by `test/manifest.test.js`), and nothing broader: never `<all_urls>`.
- The project was called t3+ until 0.32.0. `t3plus` stays in names that installed copies and
  setups depend on: storage keys, `data-t3plus-*` and `.t3plus-*`, message types, feed files, install
  folders and the `app` / `madeBy` fields. Don't rename those without a migration. Anything a person
  reads or types says dither-code.
- Keep personal details out of tracked files: real names, hosts, ids, local paths and
  e-mail addresses. `server/config.local.json` is untracked and may hold an API key;
  keep it out of commits, logs and output.
- Read and change T3's route only through `src/route.js`: the desktop app keeps it in the
  hash. `src/desktop/` and `tools/desktop/` make the desktop build
  (`docs/desktop.md`). `tools/npx/` is the `dither-code` package on npm (`npx dither-code`). It
  only downloads the latest release's `install.mjs`, so releases do not need an npm publish; a
  change to it does, with a new version there. The older `npx github:alextyhwang/dither-code#npx` runs
  the same files from the `npx` branch. T3's own client files and logos never go in the repo or a release.
- Read-only toward T3: no private RPC (the desktop build only reads
  `desktopBridge.getUpdateState()` for the app's version), no writes to T3, no DOM moves of React-owned
  rows. Feature notes are in `docs/`.
- T3 serves two web builds with different sidebar row markup, Latest (`app.t3.codes`)
  and Nightly (`nightly.app.t3.codes`). Find a row's lines by position, never by
  Tailwind class, and run `node tools/liveRows.mjs` on a tab of each before changing
  row CSS (`docs/setup.md`, Live tests).

- T3 changes its Usage page markup without notice, and unit fixtures cannot see it. Run
  `node tools/liveUsage.mjs` on a `/usage` tab of each T3 build before changing
  `src/usagePage.js`, `src/usageDither.js` or their CSS.

## Releasing

1. Bump the version in `package.json`, `package-lock.json` and `manifest.json`, and add
   a `## X.Y.Z (date)` section to `CHANGELOG.md`.
2. Write the release page, `docs/releases/X.Y.Z.md`. **Every release has one, with pictures and
   a graph.** It is what people read on GitHub, so write it for someone who has never seen the code:
   - one or two sentences first: what is new and why it helps;
   - a new picture or GIF of each visible change (made-up data only, never a real account's);
   - a graph of something true and measured or counted, such as steps, speed or size before and
     after: `npm run release:graph -- "Title" "0.32=7" "0.33=1"` draws `X.Y.Z-graph.svg`;
   - short bullets under `## New`, `## Better` and `## Fixed`, no file names or internal words.
   `npm run release:page` checks it. Tests, packaging and publishing all fail without it.
   Example: `docs/releases/0.33.0.md`. After publishing, open the release and look at it.
3. Run `npm run verify`, then `npm run release:package` to build
   `release/dither-code-vX.Y.Z.zip`, and `npm run release:check` to load that ZIP in
   Chromium against the harness fixture.

Pushing to `main` runs the Release workflow, which builds the same ZIP and attaches it
to a GitHub Release for the version. A published version is never replaced; a new
download needs a version bump.
