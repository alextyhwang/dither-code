// What the release's install.mjs runs. build.mjs puts dither-code's files in __T3PLUS_FILES__ (bundle.mjs).
import { unpack } from "./bundle.mjs";
import { setup } from "./setup.mjs";

// `node -e "..." remove` has no script path before its words; `node install.mjs remove` does.
process.exitCode = await setup(process.argv.slice(import.meta.url.startsWith("data:") ? 1 : 2), unpack(__T3PLUS_FILES__));
