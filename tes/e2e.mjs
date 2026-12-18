// Tes ujung-ke-ujung di browser Chromium headless (Brave/Chromium) lewat CDP, tanpa dependensi.
// Jalankan: node tes/e2e.mjs "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser"
// Jendela izin browser tidak bisa diklik otomatis, jadi tes memakai salinan extension yang
// manifest-nya memberi izin host untuk prod.uji dan stag.uji. Kode lainnya identik dengan src/.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, cpSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';

const BROWSER = process.argv[2];
if (!BROWSER) {
  console.error('pakai: node tes/e2e.mjs <jalur-browser>');
  process.exit(2);
}
const PORT_CDP = 9461;
const kerja = mkdtempSync(join(tmpdir(), 'penanda-env-e2e-'));
const ext = join(kerja, 'ext');
const profil = join(kerja, 'profil');
cpSync(resolve('src'), ext, { recursive: true });
const manifest = JSON.parse(readFileSync(join(ext, 'manifest.json'), 'utf8'));
manifest.host_permissions = ['*://prod.uji/*', '*://stag.uji/*'];
writeFileSync(join(ext, 'manifest.json'), JSON.stringify(manifest));

const web = createServer(function (req, res) {
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end('<!doctype html><title>uji</title><p>isi halaman</p>');
});
await new Promise(function (r) { web.listen(0, '127.0.0.1', r); });
const PORT_WEB = web.address().port;

let browser = null;
let hasil = 0;
const jeda = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

async function jalankanBrowser() {
  browser = spawn(BROWSER, [
    '--headless=new', '--user-data-dir=' + profil, '--remote-debugging-port=' + PORT_CDP,
    '--disable-extensions-except=' + ext, '--load-extension=' + ext, '--no-first-run',
    '--no-default-browser-check', '--host-resolver-rules=MAP *.uji 127.0.0.1', 'about:blank',
  ], { stdio: 'ignore' });
  for (let i = 0; i < 60; i++) {
    try {
      const v = await (await fetch('http://127.0.0.1:' + PORT_CDP + '/json/version')).json();
      return v.webSocketDebuggerUrl;
    } catch (galat) {
      await jeda(250);
    }
  }
  throw new Error('browser tidak menyala');
}

async function matikanBrowser() {
  if (browser === null) {
    return;
  }
  const b = browser;
  browser = null;
  b.kill('SIGTERM');
  await new Promise(function (r) { b.once('exit', r); setTimeout(r, 5000); });
}

async function sambung(wsUrl) {
  const ws = new WebSocket(wsUrl);
  await new Promise(function (r, g) { ws.onopen = r; ws.onerror = g; });
  let id = 0;
  const tunggu = new Map();
  ws.onmessage = function (m) {
    const d = JSON.parse(m.data);
    if (d.id && tunggu.has(d.id)) {
      tunggu.get(d.id)(d);
      tunggu.delete(d.id);
    }
  };
  const kirim = function (method, params, sessionId) {
    return new Promise(function (r) {
      id += 1;
      tunggu.set(id, r);
      ws.send(JSON.stringify({ id: id, method: method, params: params || {}, sessionId: sessionId }));
    });
  };
  return { ws: ws, kirim: kirim };
}

async function sesiServiceWorker(c) {
  for (let i = 0; i < 40; i++) {
    const t = (await c.kirim('Target.getTargets')).result.targetInfos.find(function (x) {
      return x.type === 'service_worker' && x.url.startsWith('chrome-extension://') && x.url.endsWith('/latar.js');
    });
    if (t) {
      const sesi = (await c.kirim('Target.attachToTarget', { targetId: t.targetId, flatten: true })).result.sessionId;
      // Sesudah browser dibuka ulang, target bisa sudah ada sebelum API extension siap di konteksnya.
      for (let j = 0; j < 40; j++) {
        const r = await c.kirim('Runtime.evaluate', { expression: "typeof chrome !== 'undefined' && typeof chrome.scripting === 'object'", returnByValue: true }, sesi);
        if (r.result && r.result.result && r.result.result.value === true) {
          return sesi;
        }
        await jeda(150);
      }
    }
    await jeda(250);
  }
  throw new Error('service worker tidak ditemukan');
}

async function nilai(c, sesi, ekspresi) {
  const r = await c.kirim('Runtime.evaluate', { expression: ekspresi, awaitPromise: true, returnByValue: true }, sesi);
  if (r.result.exceptionDetails) {
    throw new Error(r.result.exceptionDetails.exception?.description || 'galat evaluasi');
  }
  return r.result.result.value;
}

// Membuka halaman, menunggu selesai, mengembalikan warna garis atas dan teks label.
async function penandaHalaman(c, url) {
  const targetId = (await c.kirim('Target.createTarget', { url: url })).result.targetId;
  const sesi = (await c.kirim('Target.attachToTarget', { targetId: targetId, flatten: true })).result.sessionId;
  // Tunggu sampai alamat tujuan (bukan about:blank awal) selesai dimuat dan isinya ada.
  let siap = false;
  for (let i = 0; i < 80; i++) {
    siap = await nilai(c, sesi, 'location.href === ' + JSON.stringify(url) + " && document.readyState === 'complete' && document.documentElement !== null && document.body !== null");
    if (siap) {
      break;
    }
    await jeda(100);
  }
  if (!siap) {
    throw new Error('halaman tidak termuat: ' + url);
  }
  const hasilHalaman = await nilai(c, sesi,
    "({garis: getComputedStyle(document.documentElement,'::before').backgroundColor, label: getComputedStyle(document.documentElement,'::after').content, url: location.href})");
  await c.kirim('Target.closeTarget', { targetId: targetId });
  return hasilHalaman;
}

async function tunggiTerdaftar(c, sw, harapan) {
  let terakhir = null;
  for (let i = 0; i < 40; i++) {
    terakhir = await nilai(c, sw, 'chrome.scripting.getRegisteredContentScripts().then(x => x.map(s => s.id + "=" + s.matches.join(",")).sort().join(" | "))');
    if (terakhir === harapan) {
      return terakhir;
    }
    await jeda(150);
  }
  return terakhir;
}

function cek(nama, fungsi) {
  try {
    fungsi();
    console.log('LOLOS  ' + nama);
  } catch (galat) {
    hasil = 1;
    console.log('GAGAL  ' + nama + '\n       ' + galat.message.split('\n').join('\n       '));
  }
}

const MERAH = 'rgb(220, 38, 38)';
const OREN = 'rgb(234, 88, 12)';
const KOSONG = 'rgba(0, 0, 0, 0)';
const url = function (host) { return 'http://' + host + ':' + PORT_WEB + '/'; };

try {
  // ---- Sesi 1: tandai lewat penyimpanan, seperti yang dilakukan popup ----
  let c = await sambung(await jalankanBrowser());
  let sw = await sesiServiceWorker(c);
  await nilai(c, sw, "chrome.storage.local.set({tanda: {'prod.uji': 'produksi', 'stag.uji': 'staging', 'tanpaizin.uji': 'produksi', '*.jahat': 'produksi', 'aneh.uji': 'bukan-lingkungan'}})");
  const harapanDaftar = 'penanda-produksi=*://prod.uji/*,*://tanpaizin.uji/* | penanda-staging=*://stag.uji/*';
  const daftar1 = await tunggiTerdaftar(c, sw, harapanDaftar);
  cek('skrip konten terdaftar per lingkungan, entri tidak sah dibuang', function () { assert.equal(daftar1, harapanDaftar); });
  const aturanIkon = await nilai(c, sw, 'new Promise(r => chrome.declarativeContent.onPageChanged.getRules(undefined, x => r(x.length)))');
  cek('aturan ikon toolbar terpasang (2 lingkungan), ikon terbaca meski CSP melarang jaringan', function () { assert.equal(aturanIkon, 2); });

  const jaringan = await nilai(c, sw, "fetch(" + JSON.stringify(url('lain.uji')) + ", {mode: 'no-cors'}).then(() => 'TERHUBUNG', e => 'DIBLOKIR ' + e.name)");
  cek('CSP extension memblokir koneksi keluar dari service worker', function () { assert.equal(jaringan, 'DIBLOKIR TypeError'); });

  const prod = await penandaHalaman(c, url('prod.uji'));
  cek('prod.uji: garis merah + label PRODUKSI', function () { assert.equal(prod.garis, MERAH); assert.equal(prod.label, '"PRODUKSI"'); });
  const stag = await penandaHalaman(c, url('stag.uji'));
  cek('stag.uji: garis oranye + label STAGING', function () { assert.equal(stag.garis, OREN); assert.equal(stag.label, '"STAGING"'); });
  const tanpaIzin = await penandaHalaman(c, url('tanpaizin.uji'));
  cek('tanpaizin.uji: ditandai tapi tanpa izin situs -> halaman polos', function () { assert.equal(tanpaIzin.garis, KOSONG); });
  const lain = await penandaHalaman(c, url('lain.uji'));
  cek('lain.uji: tidak ditandai -> halaman polos', function () { assert.equal(lain.garis, KOSONG); });

  // Popup dibuka sebagai tab: tab aktifnya adalah popup itu sendiri (chrome-extension://).
  const idExt = (await c.kirim('Target.getTargets')).result.targetInfos.find(function (x) { return x.type === 'service_worker' && x.url.endsWith('/latar.js'); }).url.split('/')[2];
  const popup = await penandaHalamanPopup(c, 'chrome-extension://' + idExt + '/popup.html');
  cek('popup di halaman non-web menolak dengan pesan dan tanpa tombol', function () {
    assert.equal(popup.host, 'Halaman ini tidak bisa ditandai.');
    assert.equal(popup.tombol, 0);
  });
  c.ws.close();
  await matikanBrowser();

  // ---- Sesi 2: browser dibuka ulang dengan profil yang sama ----
  c = await sambung(await jalankanBrowser());
  sw = await sesiServiceWorker(c);
  const daftar2 = await tunggiTerdaftar(c, sw, harapanDaftar);
  cek('sesudah browser dibuka ulang, penanda terdaftar lagi', function () { assert.equal(daftar2, harapanDaftar); });
  const prod2 = await penandaHalaman(c, url('prod.uji'));
  cek('sesudah dibuka ulang, prod.uji tetap merah', function () { assert.equal(prod2.garis, MERAH); });

  // ---- Hapus tanda prod.uji ----
  await nilai(c, sw, "chrome.storage.local.set({tanda: {'stag.uji': 'staging'}})");
  const daftar3 = await tunggiTerdaftar(c, sw, 'penanda-staging=*://stag.uji/*');
  cek('hapus tanda: hanya staging tersisa', function () { assert.equal(daftar3, 'penanda-staging=*://stag.uji/*'); });
  const prod3 = await penandaHalaman(c, url('prod.uji'));
  cek('hapus tanda: prod.uji kembali polos', function () { assert.equal(prod3.garis, KOSONG); });

  // ---- Data penyimpanan rusak tidak mematikan extension ----
  await nilai(c, sw, "chrome.storage.local.set({tanda: 'rusak'})");
  const daftar4 = await tunggiTerdaftar(c, sw, '');
  cek('data rusak: tidak ada penanda, tidak ada galat', function () { assert.equal(daftar4, ''); });
  c.ws.close();
} finally {
  await matikanBrowser();
  web.close();
  rmSync(kerja, { recursive: true, force: true });
}

async function penandaHalamanPopup(c, alamat) {
  const targetId = (await c.kirim('Target.createTarget', { url: alamat })).result.targetId;
  const sesi = (await c.kirim('Target.attachToTarget', { targetId: targetId, flatten: true })).result.sessionId;
  await jeda(800);
  const r = await nilai(c, sesi, "({host: document.getElementById('host').textContent, tombol: document.querySelectorAll('#pilihan button').length})");
  await c.kirim('Target.closeTarget', { targetId: targetId });
  return r;
}

console.log(hasil === 0 ? 'SEMUA LOLOS' : 'ADA YANG GAGAL');
process.exit(hasil);
