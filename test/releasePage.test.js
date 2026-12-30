import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { packageRelease, publishRelease } from "../tools/release.mjs";
import { graphSvg } from "../tools/releaseGraph.mjs";
import { pageProblems, releasePage } from "../tools/releasePage.mjs";

const GOOD = "Pick a theme in one click.\n\n![The theme picker with six tiles](../images/picker.png)\n\n## New\n\n- **Themes.** Five to choose from.\n\n## Better\n\n- **Faster.** One click changes the look.\n\n## Fixed\n\n- **Readable.** The controls keep their labels.\n\n![Clicks per look, 7 before and 1 now](1.2.3-graph.svg)\n";
const sizes = async (path) => ({ "docs/images/picker.png": 10, "docs/releases/1.2.3-graph.svg": 10 })[path] ?? null;

test("this version has a release page with pictures and a graph", async () => {
  const { version } = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
  assert.ok(await releasePage({ version }));
});

test("a page without pictures, a graph or readable text is refused, in plain words", async () => {
  assert.deepEqual(await pageProblems(GOOD, "1.2.3", sizes), []);
  assert.deepEqual(await pageProblems(GOOD.replaceAll("\n", "\r\n"), "1.2.3", sizes), []);
  const why = async (text, version = "1.2.3", size = sizes) => (await pageProblems(text, version, size)).join("\n");
  assert.match(await why(GOOD.replace(/!.*picker.*\n/, "")), /Add a picture/);
  assert.match(await why(GOOD.replace(/!.*graph.*\n/, "")), /Add a graph/);
  assert.match(await why(GOOD, "1.2.4"), /Add a graph/, "last release's graph does not count");
  assert.match(await why(GOOD.replace("Pick a theme in one click.\n\n", "")), /Start with one or two sentences/);
  assert.match(await why(GOOD.replace("## New\n\n", "")), /## New/);
  assert.match(await why(GOOD.replace("## Better\n\n", "")), /## Better/);
  assert.match(await why(GOOD.replace("## Fixed\n\n", "")), /## Fixed/);
  assert.match(await why(GOOD.replace("Five to choose from.", "word ".repeat(80))), /Shorten or split/);
  assert.match(await why(GOOD.replace("The theme picker with six tiles", "image")), /alt text/);
  assert.match(await why(GOOD.replace("../images/picker.png", "https://example.test/a.png")), /Keep the picture in the repository/);
  assert.match(await why(GOOD, "1.2.3", async () => null), /Missing picture: docs\/images\/picker\.png/);
  assert.match(await why(GOOD, "1.2.3", async () => 2e7), /over 10 MB/);
});

test("nothing is built or published without the page; published pictures point at the release's commit", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "t3plus-release-page-"));
  try {
    for (const name of ["package.json", "manifest.json"]) await writeFile(join(cwd, name), '{"version":"1.2.3"}');
    await writeFile(join(cwd, "CHANGELOG.md"), "## 1.2.3 (2026-01-01)\n- Themes.\n");
    await assert.rejects(packageRelease({ cwd }), /needs a page people can read: docs\/releases\/1\.2\.3\.md/);
    const methods = [];
    await assert.rejects(publishRelease({ cwd, repository: "example/extension", token: "fixture-token", target: "a".repeat(40), log() {},
      fetchImpl: async (_url, { method = "GET" }) => { methods.push(method); return { status: 404, ok: false }; } }), /needs a page/);
    assert.deepEqual(methods, ["GET"], "no release was created");
    for (const folder of ["docs/releases", "docs/images"]) await mkdir(join(cwd, folder), { recursive: true });
    await writeFile(join(cwd, "docs/releases/1.2.3.md"), GOOD);
    await writeFile(join(cwd, "docs/releases/1.2.3-graph.svg"), "<svg/>");
    await writeFile(join(cwd, "docs/images/picker.png"), "png");
    const page = await releasePage({ cwd, version: "1.2.3", repository: "example/extension", target: "a".repeat(40) });
    assert.ok(page.includes(`](https://github.com/example/extension/raw/${"a".repeat(40)}/docs/images/picker.png)`));
    assert.ok(page.includes(`/docs/releases/1.2.3-graph.svg)`));
  } finally { await rm(cwd, { recursive: true, force: true }); }
});

test("the graph draws each value to scale and escapes its words", () => {
  const svg = graphSvg({ title: "Clicks <now>", bars: [{ label: "Before", value: 8 }, { label: "Now", value: 2, text: "2 clicks" }] });
  assert.match(svg, /Clicks &lt;now&gt;/);
  assert.match(svg, />2 clicks</);
  const [before, now] = [...svg.matchAll(/<path d="([^"]*)"/g)].map(([, d]) => Math.max(...[...d.matchAll(/M(\d+) /g)].map((m) => Number(m[1]))) - Math.min(...[...d.matchAll(/M(\d+) /g)].map((m) => Number(m[1]))));
  assert.ok(Math.abs(before / now - 4) < 0.1, `${before} ${now}`);
  assert.throws(() => graphSvg({ title: "x", bars: [{ label: "Only", value: 1 }] }), /at least two bars/);
});
