import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

export const sha256 = (data) => createHash("sha256").update(data).digest("hex");
export const PAGE = '<!doctype html><html><head><meta charset="UTF-8" /><link rel="stylesheet" href="/assets/app.css"><script type="module" crossorigin src="/assets/app.js"></script></head><body><div id="root"></div></body></html>';
export const CLIENT = { "index.html": PAGE, "assets/app.js": "app()", "assets/app.css": "a{}", "assets/font.woff2": "font" };

/** Writes an Electron archive: the same framing as @electron/asar. */
async function writeAsar(path, files, { unpacked = [], edit = () => {} } = {}) {
  const tree = { files: {} };
  const bodies = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.from(text);
    const parts = name.split("/");
    const leaf = parts.pop();
    const folder = parts.reduce((node, part) => (node.files[part] ??= { files: {} }), tree);
    const entry = { size: data.length, integrity: { algorithm: "SHA256", hash: sha256(data), blockSize: 4194304, blocks: [sha256(data)] } };
    if (unpacked.includes(name)) {
      entry.unpacked = true;
      await mkdir(dirname(join(`${path}.unpacked`, name)), { recursive: true });
      await writeFile(join(`${path}.unpacked`, name), data);
    } else {
      entry.offset = String(offset);
      offset += data.length;
      bodies.push(data);
    }
    folder.files[leaf] = entry;
  }
  edit(tree);
  const json = Buffer.from(JSON.stringify(tree));
  const padded = Math.ceil(json.length / 4) * 4;
  const head = Buffer.alloc(16 + padded);
  [4, padded + 8, padded + 4, json.length].forEach((value, i) => head.writeUInt32LE(value, i * 4));
  json.copy(head, 16);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, Buffer.concat([head, ...bodies]));
}

const inClient = (files) => Object.fromEntries(Object.entries(files).map(([name, text]) => [`apps/server/dist/client/${name}`, text]));

/** Installs a small fake T3 Code with the platform's real layout. */
export async function fakeApp({ platform, place, name, version, client = CLIENT, info = {}, edit }) {
  const mac = platform === "darwin";
  const path = mac ? join(place, `${name}.app`) : join(place, "t3code");
  const files = { "package.json": JSON.stringify({ name: mac ? "t3code" : "t3code-server", version, ...info }), "apps/server/dist/bin.mjs": "server", ...inClient(client) };
  const font = "apps/server/dist/client/assets/font.woff2";
  await writeAsar(mac ? join(path, "Contents", "Resources", "app.asar") : join(path, "resources", "server.asar"), files, { unpacked: mac && client["assets/font.woff2"] ? [font] : [], edit });
  if (!mac) await writeFile(join(path, `${name}.exe`), "exe");
  return path;
}

/** dither-code's files as install.mjs carries them. */
export function fakePayload(version, files = { "content.js": "void 0;", "content.css": "b{}" }) {
  const listing = JSON.stringify({ name: "t3plus", version, files: Object.fromEntries(Object.entries(files).map(([name, text]) => [name, sha256(text)])) });
  return new Map([["files.json", Buffer.from(listing)], ...Object.entries(files).map(([name, text]) => [name, Buffer.from(text)])]);
}
