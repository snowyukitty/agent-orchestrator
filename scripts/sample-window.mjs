// Open the sample window and talk to its page over DevTools.
//
// Shared by verify-window.mjs and capture-pictures.mjs. The sample opens no
// account, no PTY and none of your files. Whoever opens it also closes it.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const here = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const electron = createRequire(path.join(here, 'package.json'))('electron');
export const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
export const until = async (test, ms = 15_000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(150)) { const value = await test(); if (value) return value; } return null; };
export const cleanEnv = () => { const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE; return env; };

const freePort = () => new Promise((resolve) => { const server = createServer().listen(0, '127.0.0.1', () => { const { port } = server.address(); server.close(() => resolve(port)); }); });

/** One DevTools connection to one page. */
export async function connect(url) {
  const socket = new WebSocket(url), waiting = new Map();
  let id = 0;
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = () => reject(new Error('DevTools did not answer')); });
  socket.onmessage = ({ data }) => { const message = JSON.parse(data); waiting.get(message.id)?.(message); waiting.delete(message.id); };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const mine = ++id, timer = setTimeout(() => { waiting.delete(mine); reject(new Error(`${method} timed out`)); }, 15_000);
    waiting.set(mine, (message) => { clearTimeout(timer); if (message.error) reject(new Error(message.error.message)); else resolve(message.result); });
    socket.send(JSON.stringify({ id: mine, method, params }));
  });
  /** Run a function in the page. It may be async; its value comes back. */
  const page = async (fn, ...args) => {
    const { result, exceptionDetails } = await send('Runtime.evaluate', { expression: `(${fn})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true, userGesture: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
    return result.value;
  };
  return { send, page, close: () => socket.close() };
}

/** Start it, wait for its accounts, and stop it no later than `limit`. */
export async function openSample({ appDir = here, limit = 90_000 } = {}) {
  const port = await freePort();
  const child = spawn(electron, ['.', '--sample-data', '--sample-bounds=40,40,1280,820', `--remote-debugging-port=${port}`], { cwd: appDir, env: cleanEnv(), stdio: 'ignore' });
  const gone = new Promise(resolve => child.on('exit', resolve));
  const guard = setTimeout(() => { console.error('✗ took too long'); child.kill(); process.exitCode = 1; }, limit);
  const targets = async () => { try { return await (await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(2000) })).json(); } catch { return []; } };
  const stop = async () => { clearTimeout(guard); child.kill(); await Promise.race([gone, sleep(5000)]); };
  try {
    const target = await until(async () => (await targets()).find(item => item.url.includes('index.html')));
    if (!target) throw new Error('the window did not open');
    const wire = await connect(target.webSocketDebuggerUrl);
    if (!await until(() => wire.page(() => window.app?.agents?.allProfiles().length === 5))) throw new Error('the sample accounts did not appear');
    return { ...wire, pid: child.pid, targets, stop };
  } catch (error) { await stop(); throw error; }
}
