// Renders tools/og/og.html to docs/assets/og.jpg (1200x630) with headless Edge.
// usage: node tools/og/render.mjs
import { spawn } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const port = 9800 + Math.floor(Math.random() * 100);
const proc = spawn(EDGE, ['--headless=new', '--hide-scrollbars', '--allow-file-access-from-files', `--remote-debugging-port=${port}`,
  '--user-data-dir=' + mkdtempSync(join(tmpdir(), 'og-')), '--window-size=1200,630', 'about:blank'], { stdio: 'ignore' });
let targets; for (let i = 0; i < 30; i++) { await sleep(800); try { targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); if (targets.some(t => t.type === 'page')) break; } catch (e) {} }
const ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
await new Promise(r => ws.onopen = r);
let id = 0; const pending = new Map();
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); } };
const send = (method, params = {}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 630, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: pathToFileURL(join(here, 'og.html')).href });
await sleep(3000);
await send('Runtime.evaluate', { expression: 'document.fonts.ready', awaitPromise: true });
const { data } = await send('Page.captureScreenshot', { format: 'jpeg', quality: 88, clip: { x: 0, y: 0, width: 1200, height: 630, scale: 1 } });
writeFileSync(join(here, '../../docs/assets/og.jpg'), Buffer.from(data, 'base64'));
console.log('wrote docs/assets/og.jpg');
ws.close(); proc.kill();
