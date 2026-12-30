// The page people read for a release: docs/releases/X.Y.Z.md. Every release needs one,
// with pictures, a graph and short text. Packaging and publishing stop without it
// (release.mjs), and so does `npm run verify` (test/releasePage.test.js).
//   npm run release:page      check the current version's page
import { readFile, stat } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const FOLDER = "docs/releases";
const PICTURE = /!\[([^\]]*)\]\(([^)\s]+)\)/g;
const LIMITS = { intro: 320, item: 260, bytes: 10_000_000 };

/** Every reason a page is not ready, in plain words. `size(path)` gives a repository file's size, or null. */
export async function pageProblems(text, version, size) {
  const problems = [];
  const body = text.replaceAll("\r\n", "\n").trim();
  const blocks = body.split(/\n{2,}/).map((block) => block.trim());
  const intro = blocks[0] ?? "";
  if (!intro || /^([#>|-]|!\[)/.test(intro)) problems.push("Start with one or two sentences on what is new and why it helps.");
  else if (intro.length > LIMITS.intro) problems.push(`Shorten the first paragraph to ${LIMITS.intro} characters.`);
  for (const heading of ["New", "Better", "Fixed"]) {
    if (!new RegExp(`^## ${heading}\\s*$`, "m").test(body)) problems.push(`Add a "## ${heading}" section so the release is easy to scan.`);
  }
  const items = body.split(/\n(?=\s*[-*] )|\n{2,}/).map((item) => item.replace(PICTURE, "").replace(/\s+/g, " ").trim());
  for (const item of items.slice(1)) if (item.length > LIMITS.item) problems.push(`Shorten or split: "${item.slice(0, 60)}\u2026"`);
  let pictures = 0;
  let graphs = 0;
  for (const [, alt, path] of body.matchAll(PICTURE)) {
    if (/^[a-z]+:/i.test(path)) { problems.push(`Keep the picture in the repository: ${path}`); continue; }
    const file = join(FOLDER, path).replaceAll("\\", "/");
    const bytes = await size(file);
    if (bytes === null) problems.push(`Missing picture: ${file}`);
    else if (bytes > LIMITS.bytes) problems.push(`Too large for a web page (over 10 MB): ${file}`);
    if (alt.trim().length < 12) problems.push(`Say what the picture shows in its alt text: ${file}`);
    if (new RegExp(`(^|/)${version.replaceAll(".", "\\.")}-graph[^/]*\\.(svg|png)$`).test(file)) graphs += 1;
    else pictures += 1;
  }
  if (!pictures) problems.push("Add a picture or GIF of what changed.");
  if (!graphs) problems.push(`Add a graph: npm run release:graph -- "Title" "Label=value" "Label=value" draws ${version}-graph.svg.`);
  return problems;
}

/** The checked page. With a repository and commit, its pictures get addresses that keep working on the release. */
export async function releasePage({ cwd = root, version, repository = null, target = null }) {
  const path = `${FOLDER}/${version}.md`;
  const text = await readFile(join(cwd, path), "utf8").catch(() => null);
  if (text === null) throw new Error(`This release needs a page people can read: ${path}, with pictures and a graph (AGENTS.md, Releasing).`);
  const size = (file) => stat(join(cwd, file)).then((s) => s.size, () => null);
  const problems = await pageProblems(text, version, size);
  if (problems.length) throw new Error(`${path} is not ready:\n${problems.map((p) => `- ${p}`).join("\n")}`);
  const page = text.replaceAll("\r\n", "\n").trim();
  if (!repository || !target) return page;
  return page.replace(PICTURE, (_, alt, src) => `![${alt}](${new URL(src, `https://github.com/${repository}/raw/${target}/${FOLDER}/`).href})`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { version } = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
    await releasePage({ version });
    console.log(`${FOLDER}/${version}.md is ready.`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
