// The one command that installs, updates and (with " remove" after it) removes
// t3+ in T3's desktop app. It runs unchanged in zsh, bash, PowerShell and cmd, so
// it has no ! $ % ` or inner double quote. test/install.test.js runs it.
const INSTALLER = "https://github.com/alextyhwang/t3plus/releases/latest/download/install.mjs";

export const installCommand = (url = INSTALLER) => `node -e "(async()=>{const r=await fetch('${url}');if(r.ok)await import('data:text/javascript;base64,'+Buffer.from(await r.arrayBuffer()).toString('base64'));else throw Error('HTTP '+r.status)})().catch(e=>{console.error('t3+ needs Node 20 or newer and an internet connection:',e.message);process.exitCode=1})"`;

export const INSTALL_COMMAND = installCommand();
