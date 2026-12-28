#!/usr/bin/env node
// Downloads the installer from the latest dither-code release and runs it. It holds no
// other code, so a copy that npx kept from last time still installs the newest dither-code.
const INSTALLER = "https://github.com/alextyhwang/dither-code/releases/latest/download/install.mjs";

// A small dither bar while the download runs, only in a color terminal.
const { stdout, env } = process;
const show = stdout.isTTY && !env.NO_COLOR && !env.CI && env.TERM !== "dumb";
const bar = () => stdout.write(`\r  \u001b[38;5;75m${Array.from({ length: 10 }, (_, i) => " ░▒▓█"[Math.round(2 + 2 * Math.sin(performance.now() / 110 - i * 0.75))]).join("")}\u001b[0m  dither-code`);
if (show) bar();
const timer = show ? setInterval(bar, 50) : null;
const clear = () => { clearInterval(timer); if (show) stdout.write("\r\u001b[K"); };

try {
  const response = await fetch(INSTALLER);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const code = Buffer.from(await response.arrayBuffer()).toString("base64");
  clear();
  process.argv.splice(1, 1); // the installer reads its words right after node, as from `node -e`
  await import(`data:text/javascript;base64,${code}`);
} catch (error) {
  clear();
  console.error("dither-code needs Node 20 or newer and an internet connection:", error.message);
  process.exitCode = 1;
}
