#!/usr/bin/env node
// Downloads the installer from the latest t3+ release and runs it. It holds no
// other code, so a copy that npx kept from last time still installs the newest t3+.
const INSTALLER = "https://github.com/alextyhwang/t3plus/releases/latest/download/install.mjs";

try {
  const response = await fetch(INSTALLER);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const code = Buffer.from(await response.arrayBuffer()).toString("base64");
  process.argv.splice(1, 1); // the installer reads its words right after node, as from `node -e`
  await import(`data:text/javascript;base64,${code}`);
} catch (error) {
  console.error("t3+ needs Node 20 or newer and an internet connection:", error.message);
  process.exitCode = 1;
}
