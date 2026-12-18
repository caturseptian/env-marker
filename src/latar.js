// Service worker. Hanya bangun saat: extension dipasang/diperbarui, browser start, tanda berubah,
// atau izin situs berubah. Setiap kali, semua penanda dibangun ulang dari penyimpanan.
// Tidak ada akses jaringan dan tidak ada pembacaan isi halaman.
import { LINGKUNGAN, tandaSah, polaUntukHost } from './aturan.js';

// Pembangunan ulang dijalankan berurutan: dua kejadian yang datang hampir bersamaan
// (mis. tanda disimpan lalu izin diberikan) tidak boleh saling memotong
// unregister/register, yang akan berakhir dengan galat "Duplicate script ID".
let antrian = Promise.resolve();

function jadwalkanBangunUlang() {
  antrian = antrian.then(bangunUlang).catch(function (galat) {
    console.error('penanda-env: gagal membangun ulang penanda', galat);
  });
  return antrian;
}

async function bangunUlang() {
  const simpanan = await chrome.storage.local.get('tanda');
  const daftar = tandaSah(simpanan.tanda);

  // 1. CSS di halaman: satu skrip konten per lingkungan, berisi semua host lingkungan itu.
  //    Browser hanya menyuntikkan ke host yang izinnya sudah diberikan pengguna.
  await chrome.scripting.unregisterContentScripts();
  const skrip = [];
  for (const lingkungan of LINGKUNGAN) {
    const pola = daftar
      .filter(function (t) { return t.lingkungan === lingkungan; })
      .map(function (t) { return polaUntukHost(t.host); });
    if (pola.length > 0) {
      skrip.push({
        id: 'penanda-' + lingkungan,
        matches: pola,
        css: ['css/' + lingkungan + '.css'],
        runAt: 'document_start',
        allFrames: false,
        persistAcrossSessions: false,
      });
    }
  }
  if (skrip.length > 0) {
    await chrome.scripting.registerContentScripts(skrip);
  }

  // 2. Ikon toolbar: aturan deklaratif dievaluasi browser sendiri tanpa izin situs,
  //    jadi ikon tetap berwarna walau pengguna menolak izin garis di halaman.
  const aturan = [];
  for (const lingkungan of LINGKUNGAN) {
    const host = daftar
      .filter(function (t) { return t.lingkungan === lingkungan; })
      .map(function (t) { return t.host; });
    if (host.length === 0) {
      continue;
    }
    aturan.push({
      conditions: host.map(function (h) {
        return new chrome.declarativeContent.PageStateMatcher({
          pageUrl: { hostEquals: h, schemes: ['http', 'https'] },
        });
      }),
      actions: [new chrome.declarativeContent.SetIcon({
        imageData: {
          16: await gambarIkon('ikon/' + lingkungan + '-16.png', 16),
          32: await gambarIkon('ikon/' + lingkungan + '-32.png', 32),
        },
      })],
    });
  }
  await new Promise(function (selesai) {
    chrome.declarativeContent.onPageChanged.removeRules(undefined, selesai);
  });
  if (aturan.length > 0) {
    await new Promise(function (selesai, gagal) {
      chrome.declarativeContent.onPageChanged.addRules(aturan, function () {
        if (chrome.runtime.lastError) {
          gagal(new Error(chrome.runtime.lastError.message));
          return;
        }
        selesai();
      });
    });
  }
}

// SetIcon di declarativeContent hanya menerima ImageData, bukan path berkas.
async function gambarIkon(berkas, ukuran) {
  const respons = await fetch(chrome.runtime.getURL(berkas));
  const bitmap = await createImageBitmap(await respons.blob());
  const kanvas = new OffscreenCanvas(ukuran, ukuran);
  const konteks = kanvas.getContext('2d');
  konteks.drawImage(bitmap, 0, 0, ukuran, ukuran);
  bitmap.close();
  return konteks.getImageData(0, 0, ukuran, ukuran);
}

// Pendaftaran skrip konten tidak bisa diandalkan bertahan antarsesi (terbukti hilang saat
// extension dimuat ulang), jadi dibangun ulang setiap browser start dan setiap pemasangan.
chrome.runtime.onInstalled.addListener(jadwalkanBangunUlang);
chrome.runtime.onStartup.addListener(jadwalkanBangunUlang);
chrome.permissions.onAdded.addListener(jadwalkanBangunUlang);
chrome.permissions.onRemoved.addListener(jadwalkanBangunUlang);
chrome.storage.onChanged.addListener(function (perubahan, area) {
  if (area === 'local' && Object.prototype.hasOwnProperty.call(perubahan, 'tanda')) {
    jadwalkanBangunUlang();
  }
});
