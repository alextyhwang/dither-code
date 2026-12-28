// dither-code's files inside the release's install.mjs: { desktop, browser }, each a map
// of name -> bytes. Both hold nearly the same content.js, and Brotli's wide window
// stores the second copy for almost nothing, so they are packed as one stream.
import { brotliCompressSync, brotliDecompressSync, constants } from "node:zlib";

export function pack(sets) {
  const list = [];
  const parts = [];
  for (const [set, files] of Object.entries(sets)) {
    for (const [name, bytes] of files) { list.push([set, name, bytes.length]); parts.push(bytes); }
  }
  const head = Buffer.from(JSON.stringify(list));
  const size = Buffer.alloc(4);
  size.writeUInt32LE(head.length);
  return brotliCompressSync(Buffer.concat([size, head, ...parts]), { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_LGWIN]: 24 } }).toString("base64");
}

export function unpack(text) {
  const all = brotliDecompressSync(Buffer.from(text, "base64"));
  let at = 4 + all.readUInt32LE(0);
  const sets = {};
  for (const [set, name, size] of JSON.parse(all.subarray(4, at).toString("utf8"))) {
    (sets[set] ??= new Map()).set(name, all.subarray(at, at + size));
    at += size;
  }
  return sets;
}
