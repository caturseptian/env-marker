// Popup: menandai web di tab aktif. Semua teks diisi dengan textContent (tanpa innerHTML).
import { LINGKUNGAN, LABEL, WARNA, BATAS_JUMLAH_TANDA, hostDariUrl, polaUntukHost, tandaSah } from './aturan.js';

const el = {
  host: document.getElementById('host'),
  status: document.getElementById('status'),
  bagianPilihan: document.getElementById('bagian-pilihan'),
  pilihan: document.getElementById('pilihan'),
  tombolHapus: document.getElementById('tombol-hapus'),
  bagianKonfirmasi: document.getElementById('bagian-konfirmasi'),
  konfirmasiTanya: document.getElementById('konfirmasi-tanya'),
  konfirmasiIzin: document.getElementById('konfirmasi-izin'),
  tombolLanjut: document.getElementById('tombol-lanjut'),
  tombolBatal: document.getElementById('tombol-batal'),
  bagianIzin: document.getElementById('bagian-izin'),
  tombolIzin: document.getElementById('tombol-izin'),
  bagianMuatUlang: document.getElementById('bagian-muat-ulang'),
  muatUlangPesan: document.getElementById('muat-ulang-pesan'),
  tombolMuatUlang: document.getElementById('tombol-muat-ulang'),
};

const keadaan = {
  tabId: null,
  host: null,
  pola: null,
  daftar: [],        // tanda sah: [{ host, lingkungan }]
  lingkungan: null,  // tanda web ini, atau null
  izin: false,       // izin situs untuk garis di halaman
  tertunda: null,    // { aksi: 'tandai', lingkungan } atau { aksi: 'hapus' }
};

async function muat() {
  const simpanan = await chrome.storage.local.get('tanda');
  keadaan.daftar = tandaSah(simpanan.tanda);
  const milikWebIni = keadaan.daftar.find(function (t) { return t.host === keadaan.host; });
  keadaan.lingkungan = milikWebIni ? milikWebIni.lingkungan : null;
  keadaan.izin = await chrome.permissions.contains({ origins: [keadaan.pola] });
}

function tampilkan() {
  el.host.textContent = keadaan.host;
  if (keadaan.lingkungan === null) {
    el.status.textContent = 'Belum ditandai.';
  } else {
    el.status.textContent = 'Ditandai sebagai ' + LABEL[keadaan.lingkungan] + '.';
  }
  for (const tombol of el.pilihan.children) {
    tombol.setAttribute('aria-pressed', tombol.dataset.lingkungan === keadaan.lingkungan ? 'true' : 'false');
  }
  el.tombolHapus.hidden = keadaan.lingkungan === null;
  el.bagianPilihan.hidden = keadaan.tertunda !== null;
  el.bagianKonfirmasi.hidden = keadaan.tertunda === null;
  el.bagianIzin.hidden = keadaan.lingkungan === null || keadaan.izin === true;
}

function mintaKonfirmasi(tertunda) {
  keadaan.tertunda = tertunda;
  el.bagianMuatUlang.hidden = true;
  if (tertunda.aksi === 'tandai') {
    el.konfirmasiTanya.textContent = 'Tandai ' + keadaan.host + ' sebagai ' + LABEL[tertunda.lingkungan] + '?';
    el.konfirmasiIzin.textContent = keadaan.izin
      ? ''
      : 'Supaya garis berwarna bisa tampil di web ini, browser akan meminta izin. Pilih "Izinkan".';
  } else {
    el.konfirmasiTanya.textContent = 'Hapus tanda dari ' + keadaan.host + '?';
    el.konfirmasiIzin.textContent = '';
  }
  el.konfirmasiIzin.hidden = el.konfirmasiIzin.textContent === '';
  tampilkan();
  el.tombolLanjut.focus();
}

function tampilkanMuatUlang(pesan) {
  el.muatUlangPesan.textContent = pesan;
  el.bagianMuatUlang.hidden = false;
}

async function lanjut() {
  const tertunda = keadaan.tertunda;
  if (tertunda === null) {
    return;
  }
  // Objek baru dibangun dari tanda yang sah saja, diurutkan menurut host.
  const baru = {};
  for (const t of keadaan.daftar) {
    if (t.host !== keadaan.host) {
      baru[t.host] = t.lingkungan;
    }
  }
  if (tertunda.aksi === 'tandai') {
    if (keadaan.lingkungan === null && keadaan.daftar.length >= BATAS_JUMLAH_TANDA) {
      keadaan.tertunda = null;
      tampilkan();
      tampilkanMuatUlang('Sudah ada ' + BATAS_JUMLAH_TANDA + ' web yang ditandai. Hapus tanda web lain dulu.');
      el.tombolMuatUlang.hidden = true;
      return;
    }
    baru[keadaan.host] = tertunda.lingkungan;
    // Izin harus diminta langsung di dalam klik. Penyimpanan dimulai di saat yang sama, tanpa
    // menunggu izin: bila popup tertutup ketika jendela izin browser muncul, tanda tetap tersimpan
    // dan service worker memasang penandanya.
    const mintaIzin = keadaan.izin ? Promise.resolve(true) : chrome.permissions.request({ origins: [keadaan.pola] });
    const simpan = chrome.storage.local.set({ tanda: baru });
    await simpan;
    let izinDiberikan = false;
    try {
      izinDiberikan = await mintaIzin;
    } catch (galat) {
      izinDiberikan = false;
    }
    keadaan.tertunda = null;
    await muat();
    tampilkan();
    tampilkanMuatUlang(izinDiberikan
      ? 'Tanda tersimpan. Muat ulang halaman ini untuk melihat garisnya.'
      : 'Tanda tersimpan. Ikon di toolbar sudah berwarna; garis di halaman butuh izin.');
    el.tombolMuatUlang.hidden = izinDiberikan === false;
    return;
  }
  await chrome.storage.local.set({ tanda: baru });
  try {
    await chrome.permissions.remove({ origins: [keadaan.pola] });
  } catch (galat) {
    // Izin yang memang tidak ada tidak perlu dicabut.
  }
  keadaan.tertunda = null;
  await muat();
  tampilkan();
  tampilkanMuatUlang('Tanda dihapus. Muat ulang halaman ini untuk menghilangkan garisnya.');
  el.tombolMuatUlang.hidden = false;
}

async function mulai() {
  const tab = (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
  const host = tab ? hostDariUrl(tab.url) : null;
  if (host === null) {
    el.host.textContent = 'Halaman ini tidak bisa ditandai.';
    el.status.textContent = 'Hanya web dengan alamat http:// atau https:// yang bisa ditandai.';
    return;
  }
  keadaan.tabId = tab.id;
  keadaan.host = host;
  keadaan.pola = polaUntukHost(host);

  for (const lingkungan of LINGKUNGAN) {
    const tombol = document.createElement('button');
    tombol.type = 'button';
    tombol.textContent = LABEL[lingkungan];
    tombol.dataset.lingkungan = lingkungan;
    tombol.style.background = WARNA[lingkungan];
    tombol.addEventListener('click', function () {
      if (lingkungan !== keadaan.lingkungan) {
        mintaKonfirmasi({ aksi: 'tandai', lingkungan: lingkungan });
      }
    });
    el.pilihan.appendChild(tombol);
  }
  el.tombolHapus.addEventListener('click', function () {
    mintaKonfirmasi({ aksi: 'hapus' });
  });
  el.tombolLanjut.addEventListener('click', function () {
    lanjut().catch(function (galat) {
      tampilkanMuatUlang('Gagal menyimpan: ' + galat.message);
      el.tombolMuatUlang.hidden = true;
    });
  });
  el.tombolBatal.addEventListener('click', function () {
    keadaan.tertunda = null;
    tampilkan();
  });
  el.tombolIzin.addEventListener('click', function () {
    chrome.permissions.request({ origins: [keadaan.pola] }).then(async function (diberikan) {
      await muat();
      tampilkan();
      if (diberikan) {
        tampilkanMuatUlang('Izin diberikan. Muat ulang halaman ini untuk melihat garisnya.');
        el.tombolMuatUlang.hidden = false;
      }
    });
  });
  el.tombolMuatUlang.addEventListener('click', function () {
    chrome.tabs.reload(keadaan.tabId);
    window.close();
  });

  await muat();
  el.bagianPilihan.hidden = false;
  tampilkan();
}

mulai().catch(function (galat) {
  el.status.textContent = 'Gagal memuat: ' + galat.message;
});
