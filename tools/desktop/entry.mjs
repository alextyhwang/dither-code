// What the release's install.mjs runs. build.mjs puts t3+'s files in __T3PLUS_FILES__:
// base64 of a gzipped JSON object, name -> base64.
import { gunzipSync } from "node:zlib";
import { install } from "./install.mjs";

const files = JSON.parse(gunzipSync(Buffer.from(__T3PLUS_FILES__, "base64")).toString("utf8"));
const payload = new Map(Object.entries(files).map(([name, data]) => [name, Buffer.from(data, "base64")]));
// `node -e "..." remove` has no script path before its words; `node install.mjs remove` does.
process.exitCode = await install(process.argv.slice(import.meta.url.startsWith("data:") ? 1 : 2), { payload });
