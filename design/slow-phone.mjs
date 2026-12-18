/* How hard does a page work on a slow phone? Nothing to install: it needs Node and the Edge or Chrome that is already here.

     node design/slow-phone.mjs design/squishy-letters/index.html
     node design/slow-phone.mjs http://localhost:8000/lobby/ABC/ --cookie sessionid=abc123 --do "document.getElementById('btn-start').click()"

   It opens the page in its own hidden browser (empty profile, 360 x 780, processor slowed 6 times) and prints:
     left alone   milliseconds of work in every second while nobody touches the page. Near 0 is right: the phone stays cool.
     after --do   runs that line of script, then watches 4 seconds: how many frames came late.
   Also: --slow 4 (a better phone), --wait 8000 (let the page settle longer), --size 412x915, --shot picture.png */
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [page, ...rest] = process.argv.slice(2), opt = {};
for (let i = 0; i < rest.length; i += 2) opt[rest[i].replace(/^--/, '')] = rest[i + 1];
if (!page) { console.log('Which page? For example: node design/slow-phone.mjs design/squishy-letters/index.html'); process.exit(1); }
const address = /^https?:/.test(page) ? page : pathToFileURL(resolve(page)).href, slow = +(opt.slow || 6), [width, height] = (opt.size || '360x780').split('x').map(Number);
const sleep = ms => new Promise(r => setTimeout(r, ms));

const exe = [process.env.BROWSER, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome'].find(p => p && existsSync(p));
if (!exe) throw new Error('No Edge or Chrome found. Put its path in the BROWSER variable.');
const profile = mkdtempSync(join(tmpdir(), 'slow-phone-'));
const proc = spawn(exe, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--mute-audio', 'about:blank'], { stdio: 'ignore' });

/* The process started above hands over to another one and ends, so stopping it would leave the hidden browser running.
   Asked over its own line, the browser closes with all its parts; then its empty profile goes too. */
let port;
async function close() {
  if (port) {
    const line = new WebSocket((await (await fetch(`http://127.0.0.1:${port}/json/version`)).json()).webSocketDebuggerUrl);
    await new Promise(ok => { line.onopen = () => line.send('{"id":1,"method":"Browser.close"}'); line.onclose = line.onerror = ok; setTimeout(ok, 8000); });
  }
  proc.kill(); try { rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* the browser still holds a file: Windows clears its temporary folder in time */ }
}
process.on('SIGINT', () => close().finally(() => process.exit(1)));

try {
  const portFile = join(profile, 'DevToolsActivePort'); for (let i = 0; i < 300 && !existsSync(portFile); i++) await sleep(100);
  if (!existsSync(portFile)) throw new Error('The hidden browser did not start within 30 seconds. Is the computer very busy?');
  await sleep(200); port = readFileSync(portFile, 'utf8').split('\n')[0];
  const tab = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  let id = 0; const waiting = new Map(), errors = [];
  ws.onmessage = e => {
    const m = JSON.parse(e.data); if (m.id) { waiting.get(m.id)(m); waiting.delete(m.id); }
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  };
  const send = async (method, params = {}) => { const m = await new Promise(ok => { waiting.set(++id, ok); ws.send(JSON.stringify({ id, method, params })); }); if (m.error) throw new Error(`${method}: ${m.error.message}`); return m.result; };
  const run = async expression => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
  const worked = async () => (await send('Performance.getMetrics')).metrics.find(m => m.name === 'TaskDuration').value * 1000;

  await send('Runtime.enable'); await send('Performance.enable');
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 3, mobile: true }); await send('Emulation.setTouchEmulationEnabled', { enabled: true });
  const frames = async ms => {
    await run(`(() => { const f = window.__frames = []; let last = performance.now(); const next = now => { f.push(now - last); last = now; window.__raf = requestAnimationFrame(next); }; window.__raf = requestAnimationFrame(next); })()`);
    await sleep(ms); return (await run('cancelAnimationFrame(__raf), __frames')).slice(1).sort((x, y) => x - y);
  };
  // What this browser gives an almost empty page. On a low battery that is 30 frames a second, not 60.
  await run(`document.body.append(document.createElement('hr')); document.querySelector('hr').animate([{ transform: 'none' }, { transform: 'translateX(50px)' }], { duration: 500, iterations: Infinity })`);
  const plain = await frames(1000), usual = plain[plain.length >> 1];
  if (usual > 20) console.log(`Careful: the browser gives only ${(1000 / usual).toFixed(0)} frames a second, even to an empty page. Plug the computer in and try again.`);
  if (opt.cookie) { const cut = opt.cookie.indexOf('='); await send('Network.setCookie', { name: opt.cookie.slice(0, cut), value: opt.cookie.slice(cut + 1), url: address }); }
  await send('Page.navigate', { url: address }); await sleep(1500); await send('Emulation.setCPUThrottlingRate', { rate: slow }); await sleep(+(opt.wait || 4000));
  console.log(`${await run('location.pathname')}  as a phone ${slow} times slower than this computer`);

  const a = await worked(), t = Date.now(); await sleep(4000); console.log(`left alone   ${((await worked() - a) / (Date.now() - t) * 1000).toFixed(0)} ms of work in every second`);
  if (opt.do) {
    await run(`void (() => { ${opt.do} })()`); const f = await frames(4000);
    console.log(`after --do   ${(f.filter(x => x > usual * 1.5).length / f.length * 100).toFixed(0)}% of frames late, a usual one ${f[f.length >> 1].toFixed(0)} ms, the longest ${f.at(-1).toFixed(0)} ms`);
  }
  if (opt.shot) { writeFileSync(opt.shot, Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')); console.log('picture      ' + opt.shot); }
  if (errors.length) console.log('errors in the page:\n' + errors.join('\n'));
  ws.close();
} finally { await close().catch(() => {}); }
