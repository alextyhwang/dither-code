# dither-code roadmap

## Current status

The extension and experimental desktop frontend are public-ready. The current release includes:

- Themeable dither backgrounds with Glow, Coral, Wave, Sunset, Planet, and custom themes.
- Home widgets for activity, provider pools, usage, Weather, Status, Tasks, Calendar, and Immich
  when their optional feeds are configured.
- Bot threads, profiles, title-first rows, screenshot mode, floating browser preview, and an
  Assistant group. The implementation decorates T3's own rows and remains read-only toward T3.
- A portable `npx dither-code` installer, browser and desktop builds, neutral test fixtures, and
  release checks. Performance constraints and measured behavior are documented in
  [`docs/notes/PERFORMANCE.md`](docs/notes/PERFORMANCE.md).

## Next unreleased item

- [ ] Consider animating the glow center on the glow layers instead of `<html>`. This could avoid
      restyling the page during the 150 ms slide, at the cost of the slide on a pane T3 remounts.

## v2 candidates

Each candidate needs a design pass, especially anything that would read T3 server state.

- Pull requests widget when T3 exposes linked pull requests.
- Profile editing from the extension through a public, authenticated path.
- Profile matching by project name for pinned cards outside folders.
- Additional bot row indicators and configurable groups, if they fit T3's existing layout.
- Small upstream-inspired CSS polish such as menu fades, a thread minimap toggle, scrollbar tint,
  pinned-row tint, and fallbacks for future T3 redesign variables.
- A settings popup and separate light/dark background preferences, including image positioning.

## Ground rules

- Keep the host list explicit in `src/hosts.js`. Never use `<all_urls>`.
- Keep T3 selectors in `src/config.js` and `content.css`, with their source documented.
- Stay read-only toward T3. Do not use private RPCs or rename, pin, move, or clone React-owned rows.
- Avoid continuously repainting effects, and never intercept pointer events.
- Keep the overlay minimal. Decorate T3's own elements in place, with at most one profile strip in
  the sidebar. Screenshots must continue to come from the T3-shaped harness.
- The Assistant group may reorder T3 rows visually with CSS `order`, name its router threads in
  T3's shelves, and draw its row when T3 is not rendering it.

See [docs/setup.md](docs/setup.md), [docs/assistant-group.md](docs/assistant-group.md), and
[docs/desktop.md](docs/desktop.md) for implementation and release details.