// Where T3 is. The web app uses plain paths (/usage). The desktop app serves
// the same client at t3code://app and keeps the route in the hash
// (t3code://app/#/usage), so everything that reads or changes the route goes
// through here. On the web these are exactly location.pathname and location.hash.

const DESKTOP_PROTOCOLS = new Set(["t3code:", "t3code-dev:"]);

/** True in T3's desktop app, where dither-code runs as part of a custom frontend (docs/desktop.md). */
export const isDesktopApp = (win) => DESKTOP_PROTOCOLS.has(win?.location?.protocol);

/** T3's route path: "/usage", "/<environmentId>/<threadId>", "/draft/<id>", "/settings/appearance". */
export function routePath(win) {
  if (!isDesktopApp(win)) return win.location.pathname;
  // T3's hash router: "#<path>?<search>#<anchor>".
  const path = win.location.hash.split("#")[1]?.split("?")[0];
  return path || "/";
}

/** The anchor after the route ("#t3plus"), or "". */
export function routeAnchor(win) {
  if (!isDesktopApp(win)) return win.location.hash;
  const anchor = win.location.hash.split("#").slice(2).join("#");
  return anchor ? `#${anchor}` : "";
}

/** The URL that opens a route path, for history.pushState. */
export const routeUrl = (win, path) => (isDesktopApp(win) ? `#${path}` : path);
