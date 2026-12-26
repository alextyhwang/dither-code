/**
 * The command that installs, updates and (with " remove" after it) removes t3+ in
 * T3's desktop app. npx gets tools/npx/ from the repository's `npx` branch, for
 * which it needs Git; AGENTS.md says how that branch is updated.
 */
export const INSTALL_COMMAND = "npx github:alextyhwang/t3plus#npx";

// The same without npx and Git: installs, updates and (with " remove" after it) removes
// t3+ in T3's desktop app. It runs unchanged in zsh, bash, PowerShell and cmd, so
// it has no ! $ % ` or inner double quote. test/install.test.js runs it.
const INSTALLER = "https://github.com/alextyhwang/t3plus/releases/latest/download/install.mjs";

export const installCommand = (url = INSTALLER) => `node -e "(async()=>{const r=await fetch('${url}');if(r.ok)await import('data:text/javascript;base64,'+Buffer.from(await r.arrayBuffer()).toString('base64'));else throw Error('HTTP '+r.status)})().catch(e=>{console.error('t3+ needs Node 20 or newer and an internet connection:',e.message);process.exitCode=1})"`;
