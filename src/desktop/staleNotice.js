// Whether T3 Code was updated after this copy of its interface was made. The copy's
// version is in the marker stamp.mjs wrote; the app's is what T3's own About page
// reads from the desktop bridge. Both are only read.
import { MARKER_PATH } from "./paths.js";

const VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const DISMISSED_KEY = "t3plus.desktopNotice.v1";

export function createStaleNotice({ win, area }) {
  return {
    /** { made, running } when they differ and this pair was not dismissed; otherwise, or when either is unknown, null. */
    async read() {
      try {
        const [state, response] = await Promise.all([win.desktopBridge.getUpdateState(), win.fetch(MARKER_PATH, { cache: "no-store" })]);
        const made = (await response.json())?.t3Version;
        const running = state?.currentVersion;
        if (!VERSION.test(made ?? "") || !VERSION.test(running ?? "") || made === running) return null;
        const dismissed = (await area.get(DISMISSED_KEY))[DISMISSED_KEY];
        return dismissed === `${made} ${running}` ? null : { made, running };
      } catch {
        return null; // an app without this part of the bridge, or no marker
      }
    },
    dismiss: ({ made, running }) => area.set({ [DISMISSED_KEY]: `${made} ${running}` }),
  };
}
