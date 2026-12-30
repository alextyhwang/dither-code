// Draws the graph for a release page as a small picture in dither-code's own pixels.
//   npm run release:graph -- "Clicks to change the look" "0.32=7" "0.33=1"
// The last bar is this release. Use numbers you measured or counted.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { bayerThreshold } from "../src/ditherMath.js";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const W = 880, LEFT = 40, CELL = 4, ROWS = 8, STEP = 64, TOP = 84;
const FONT = 'font-family="ui-sans-serif,system-ui,-apple-system,Segoe UI,Helvetica,Arial,sans-serif"';
const escape = (text) => String(text).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

/** @param {{ title: string, bars: { label: string, value: number, text?: string }[] }} graph */
export function graphSvg({ title, bars }) {
  if (!title?.trim() || bars.length < 2 || bars.some((b) => !b.label || !Number.isFinite(b.value) || b.value < 0)) throw new Error('A graph needs a title and at least two bars such as "Before=7" "Now=1".');
  const most = Math.max(...bars.map((b) => b.value)) || 1;
  const labelWidth = Math.min(300, Math.max(...bars.map((b) => b.label.length)) * 9 + 24);
  const from = LEFT + labelWidth, room = W - from - 130, height = TOP + bars.length * STEP + 12;
  const rows = bars.map((bar, i) => {
    const now = i === bars.length - 1, y = TOP + i * STEP;
    const cells = bar.value ? Math.max(2, Math.round((bar.value / most) * (room / CELL))) : 0;
    let path = "";
    for (let r = 0; r < ROWS; r += 1) for (let c = 0; c < cells; c += 1) {
      const solid = r === 0 || c >= cells - 2 || 0.35 + (0.6 * c) / cells > bayerThreshold(c, r);
      if (solid) path += `M${from + c * CELL} ${y + r * CELL}h${CELL}v${CELL}h-${CELL}z`;
    }
    return `<text x="${LEFT}" y="${y + 22}" ${FONT} font-size="17" fill="${now ? "#f5f5f5" : "#a3a3a3"}" font-weight="${now ? 600 : 400}">${escape(bar.label)}</text>
<path d="${path}" fill="${now ? "#6d7cff" : "#6b7280"}" shape-rendering="crispEdges"/>
<text x="${from + cells * CELL + 14}" y="${y + 23}" ${FONT} font-size="20" font-weight="600" fill="${now ? "#f5f5f5" : "#a3a3a3"}">${escape(bar.text ?? bar.value)}</text>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${height}" viewBox="0 0 ${W} ${height}" role="img" aria-label="${escape(`${title}: ${bars.map((b) => `${b.label} ${b.text ?? b.value}`).join(", ")}`)}">
<rect x="0.5" y="0.5" width="${W - 1}" height="${height - 1}" rx="14" fill="#0b0b0d" stroke="#2a2a2e"/>
<text x="${LEFT}" y="48" ${FONT} font-size="21" font-weight="600" fill="#f5f5f5">${escape(title)}</text>
${rows.join("\n")}
</svg>
`;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const [title, ...rest] = process.argv.slice(2);
    const bars = rest.map((arg) => { const at = arg.lastIndexOf("="), text = arg.slice(at + 1).trim(); return { label: arg.slice(0, at).trim(), value: at < 0 || !text ? NaN : parseFloat(text), text }; });
    const { version } = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
    const svg = graphSvg({ title, bars });
    await mkdir(join(root, "docs/releases"), { recursive: true });
    await writeFile(join(root, `docs/releases/${version}-graph.svg`), svg);
    console.log(`docs/releases/${version}-graph.svg`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
