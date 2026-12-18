// Makes the Chrome Web Store images from the real extension running in a headless
// Chromium-based browser: the marker on an example site with the real popup, the real
// settings page, and the small promo tile. No dependencies.
// Run from the repository root:
//   node tools/make-store-images.mjs "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser"
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, cpSync, readFileSync, writeFileSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const BROWSER = process.argv[2];
if (!BROWSER) {
  console.error('usage: node tools/make-store-images.mjs <browser-path>');
  process.exit(2);
}
const CDP_PORT = 9463;
const work = mkdtempSync(join(tmpdir(), 'env-marker-store-'));
const extension = join(work, 'extension');
cpSync(resolve('src'), extension, { recursive: true });
const manifest = JSON.parse(readFileSync(join(extension, 'manifest.json'), 'utf8'));
manifest.host_permissions = ['*://shop.example.com/*', '*://staging.shop.example.com/*'];
writeFileSync(join(extension, 'manifest.json'), JSON.stringify(manifest));
mkdirSync('store', { recursive: true });

const EXAMPLE_SITE = `<!doctype html><html><head><meta charset="utf-8"><title>Example Shop: Admin</title>
<style>
body{margin:0;font:15px/1.5 system-ui,-apple-system,"Segoe UI",Arial,sans-serif;color:#1f2937;background:#f8fafc}
header{background:#ffffff;border-bottom:1px solid #e5e7eb;padding:18px 32px;display:flex;align-items:center;gap:24px}
header b{font-size:20px}nav a{color:#475569;margin-right:18px;text-decoration:none}
main{padding:28px 32px;display:grid;grid-template-columns:repeat(3,1fr);gap:20px;max-width:1100px}
.card{background:#ffffff;border:1px solid #e5e7eb;border-radius:10px;padding:18px}
.card h3{margin:0 0 6px;font-size:14px;color:#64748b;font-weight:600}.card p{margin:0;font-size:28px;font-weight:700}
table{grid-column:1/4;background:#ffffff;border:1px solid #e5e7eb;border-radius:10px;border-collapse:separate;border-spacing:0;width:100%}
td,th{padding:12px 16px;border-bottom:1px solid #f1f5f9;text-align:left}th{color:#64748b;font-size:13px}
button.danger{background:#dc2626;color:#fff;border:0;border-radius:6px;padding:6px 12px;font:inherit}
</style></head><body>
<header><b>Example Shop</b><nav><a>Orders</a><a>Products</a><a>Customers</a><a>Settings</a></nav></header>
<main>
<div class="card"><h3>Orders today</h3><p>1,284</p></div>
<div class="card"><h3>Revenue today</h3><p>$48,920</p></div>
<div class="card"><h3>Open tickets</h3><p>37</p></div>
<table><tr><th>Order</th><th>Customer</th><th>Total</th><th></th></tr>
<tr><td>#10421</td><td>A. Rivera</td><td>$129.00</td><td><button class="danger">Refund</button></td></tr>
<tr><td>#10420</td><td>M. Chen</td><td>$54.50</td><td><button class="danger">Refund</button></td></tr>
<tr><td>#10419</td><td>S. Okafor</td><td>$310.00</td><td><button class="danger">Refund</button></td></tr>
<tr><td>#10418</td><td>L. Novak</td><td>$18.90</td><td><button class="danger">Refund</button></td></tr>
</table></main></body></html>`;

const images = {};
const web = createServer(function (request, response) {
  if (request.url.startsWith('/image/')) {
    const name = request.url.slice('/image/'.length);
    response.writeHead(200, { 'content-type': 'image/png' });
    response.end(images[name]);
    return;
  }
  if (request.url === '/composite') {
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    response.end(`<!doctype html><html><body style="margin:0;width:1280px;height:800px;overflow:hidden;position:relative;background:#fff">
<img src="/image/page" style="position:absolute;left:0;top:0;width:1280px;height:800px">
<img src="/image/popup" style="position:absolute;right:28px;top:20px;width:320px;border-radius:8px;box-shadow:0 10px 30px rgba(0,0,0,0.25),0 0 0 1px rgba(0,0,0,0.08)">
</body></html>`);
    return;
  }
  if (request.url === '/tile') {
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    response.end(`<!doctype html><html><body style="margin:0;width:440px;height:280px;overflow:hidden;position:relative;background:#111827;font-family:system-ui,-apple-system,'Segoe UI',Arial,sans-serif">
<div style="position:absolute;left:0;right:0;top:0;height:10px;background:#dc2626"></div>
<div style="position:absolute;left:32px;top:52px;color:#fff;font-size:44px;font-weight:800;letter-spacing:-0.5px">Env Marker</div>
<div style="position:absolute;left:32px;top:118px;color:#cbd5e1;font-size:19px;line-height:1.4;width:380px">Never mistake production<br>for a test site again.</div>
<div style="position:absolute;left:32px;bottom:30px;display:flex;gap:8px">
<span style="background:#dc2626;color:#fff;font-weight:700;font-size:13px;padding:5px 10px;border-radius:4px">PRODUCTION</span>
<span style="background:#ea580c;color:#111111;font-weight:700;font-size:13px;padding:5px 10px;border-radius:4px">STAGING</span>
<span style="background:#16a34a;color:#111111;font-weight:700;font-size:13px;padding:5px 10px;border-radius:4px">MIRROR</span>
<span style="background:#2563eb;color:#fff;font-weight:700;font-size:13px;padding:5px 10px;border-radius:4px">DEV</span></div>
</body></html>`);
    return;
  }
  response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  response.end(EXAMPLE_SITE);
});
await new Promise(function (done) { web.listen(0, '127.0.0.1', done); });
const WEB_PORT = web.address().port;

const sleep = function (ms) { return new Promise(function (done) { setTimeout(done, ms); }); };
let browser = null;

try {
  browser = spawn(BROWSER, [
    '--headless=new', '--user-data-dir=' + join(work, 'profile'), '--remote-debugging-port=' + CDP_PORT,
    '--disable-extensions-except=' + extension, '--load-extension=' + extension, '--no-first-run',
    '--no-default-browser-check', '--lang=en-US', '--hide-scrollbars', '--force-device-scale-factor=1',
    '--host-resolver-rules=MAP *.example.com 127.0.0.1, MAP store.test 127.0.0.1', 'about:blank',
  ], { stdio: 'ignore', env: Object.assign({}, process.env, { LANGUAGE: 'en_US', LANG: 'en_US.UTF-8' }) });
  let socketUrl = null;
  for (let i = 0; i < 60 && socketUrl === null; i++) {
    try {
      socketUrl = (await (await fetch('http://127.0.0.1:' + CDP_PORT + '/json/version')).json()).webSocketDebuggerUrl;
    } catch (error) {
      await sleep(250);
    }
  }
  if (socketUrl === null) {
    throw new Error('browser did not start');
  }
  const socket = new WebSocket(socketUrl);
  await new Promise(function (done, fail) { socket.onopen = done; socket.onerror = fail; });
  let id = 0;
  const waiting = new Map();
  socket.onmessage = function (event) {
    const data = JSON.parse(event.data);
    if (data.id && waiting.has(data.id)) {
      waiting.get(data.id)(data);
      waiting.delete(data.id);
    }
  };
  const send = function (method, params, sessionId) {
    return new Promise(function (done) {
      id += 1;
      waiting.set(id, done);
      socket.send(JSON.stringify({ id: id, method: method, params: params || {}, sessionId: sessionId }));
    });
  };
  const evaluate = async function (session, expression) {
    const reply = await send('Runtime.evaluate', { expression: expression, awaitPromise: true, returnByValue: true }, session);
    if (reply.result.exceptionDetails) {
      throw new Error(reply.result.exceptionDetails.exception?.description || 'evaluation error');
    }
    return reply.result.result.value;
  };
  // Opens a target at a fixed size; optional script runs before the page's own scripts.
  const open = async function (address, width, height, earlyScript) {
    const targetId = (await send('Target.createTarget', { url: 'about:blank' })).result.targetId;
    const session = (await send('Target.attachToTarget', { targetId: targetId, flatten: true })).result.sessionId;
    await send('Emulation.setDeviceMetricsOverride', { width: width, height: height, deviceScaleFactor: 1, mobile: false }, session);
    await send('Page.enable', {}, session);
    if (earlyScript) {
      await send('Page.addScriptToEvaluateOnNewDocument', { source: earlyScript }, session);
    }
    await send('Page.navigate', { url: address }, session);
    for (let i = 0; i < 80; i++) {
      if (await evaluate(session, 'location.href === ' + JSON.stringify(address) + " && document.readyState === 'complete'")) {
        break;
      }
      await sleep(100);
    }
    await sleep(800);
    return { targetId: targetId, session: session };
  };
  const shoot = async function (page, clip) {
    const params = { format: 'png' };
    if (clip) {
      params.clip = Object.assign({ scale: 1 }, clip);
    }
    return Buffer.from((await send('Page.captureScreenshot', params, page.session)).result.data, 'base64');
  };

  let worker = null;
  for (let i = 0; i < 40 && worker === null; i++) {
    const target = (await send('Target.getTargets')).result.targetInfos.find(function (t) { return t.type === 'service_worker' && t.url.endsWith('/background.js'); });
    if (target) {
      worker = { session: (await send('Target.attachToTarget', { targetId: target.targetId, flatten: true })).result.sessionId, id: target.url.split('/')[2] };
    } else {
      await sleep(250);
    }
  }
  if (worker === null) {
    throw new Error('service worker not found');
  }
  for (let i = 0; i < 40; i++) {
    if (await evaluate(worker.session, "chrome.storage.local.get('labels').then(x => Array.isArray(x.labels))")) {
      break;
    }
    await sleep(150);
  }
  await evaluate(worker.session, "chrome.storage.local.set({marks: {'shop.example.com': '1', 'staging.shop.example.com': '2', 'localhost': '4', 'mirror.shop.example.com': '3'}})");
  await sleep(1000);

  // 1. Marked example site + the real popup for that site.
  const siteUrl = 'http://shop.example.com:' + WEB_PORT + '/';
  const site = await open(siteUrl, 1280, 800);
  images.page = await shoot(site);
  // The popup asks the browser for the active tab. In a normal tab that is the popup itself,
  // so for the picture the answer is replaced with the example site before the popup runs.
  const popup = await open('chrome-extension://' + worker.id + '/popup.html', 320, 600,
    'chrome.tabs.query = async function () { return [{ id: 1, url: ' + JSON.stringify(siteUrl) + ' }]; };');
  const popupHeight = await evaluate(popup.session, 'Math.ceil(document.body.getBoundingClientRect().height)');
  images.popup = await shoot(popup, { x: 0, y: 0, width: 320, height: popupHeight });
  const composite = await open('http://store.test:' + WEB_PORT + '/composite', 1280, 800);
  writeFileSync('store/screenshot-1-label-a-site.png', await shoot(composite));

  // 2. The real settings page.
  const options = await open('chrome-extension://' + worker.id + '/options.html', 1280, 800);
  writeFileSync('store/screenshot-2-your-labels.png', await shoot(options));

  // 3. Small promo tile.
  const tile = await open('http://store.test:' + WEB_PORT + '/tile', 440, 280);
  writeFileSync('store/promo-small-440x280.png', await shoot(tile));
  socket.close();
  console.log('store/screenshot-1-label-a-site.png\nstore/screenshot-2-your-labels.png\nstore/promo-small-440x280.png');
} finally {
  if (browser !== null) {
    browser.kill('SIGTERM');
    await new Promise(function (done) { browser.once('exit', done); setTimeout(done, 5000); });
  }
  web.close();
  rmSync(work, { recursive: true, force: true });
}
