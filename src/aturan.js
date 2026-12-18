// Aturan penanda: daftar lingkungan, validasi host, dan pembacaan data tanda dari penyimpanan.
// Modul ini tidak memanggil API browser, sehingga bisa diuji dengan `node --test`.

// Urutan tetap: dipakai popup untuk urutan tombol.
export const LINGKUNGAN = Object.freeze(['produksi', 'staging', 'mirror', 'dev']);

export const LABEL = Object.freeze({
  produksi: 'PRODUKSI',
  staging: 'STAGING',
  mirror: 'MIRROR',
  dev: 'DEV',
});

export const WARNA = Object.freeze({
  produksi: '#dc2626',
  staging: '#ea580c',
  mirror: '#16a34a',
  dev: '#2563eb',
});

// Batas jumlah web yang boleh ditandai, supaya data penyimpanan tidak tumbuh tanpa batas.
export const BATAS_JUMLAH_TANDA = 500;

// Host DNS biasa: huruf kecil, angka, tanda hubung, titik. URL() sudah mengubah nama
// internasional menjadi punycode (xn--...), jadi pola ini cukup.
const POLA_HOST = /^[a-z0-9-]+(\.[a-z0-9-]+)*$/;

// Mengembalikan host yang boleh ditandai dari sebuah URL tab, atau null bila tidak boleh.
// Hanya http/https. IPv6 ([::1]) ditolak karena tidak didukung pola alamat extension secara seragam.
export function hostDariUrl(url) {
  if (typeof url !== 'string' || url.length === 0 || url.length > 8192) {
    return null;
  }
  let u;
  try {
    u = new URL(url);
  } catch (galat) {
    return null;
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') {
    return null;
  }
  if (hostSah(u.hostname) === false) {
    return null;
  }
  return u.hostname;
}

// Host sah = cocok POLA_HOST, panjang 1..253, tiap label 1..63 dan tidak diawali/diakhiri tanda hubung.
export function hostSah(host) {
  if (typeof host !== 'string' || host.length === 0 || host.length > 253) {
    return false;
  }
  if (POLA_HOST.test(host) === false) {
    return false;
  }
  const label = host.split('.');
  for (const bagian of label) {
    if (bagian.length === 0 || bagian.length > 63) {
      return false;
    }
    if (bagian.startsWith('-') || bagian.endsWith('-')) {
      return false;
    }
  }
  return true;
}

// Pola alamat extension untuk satu host: http dan https, semua port dan path.
export function polaUntukHost(host) {
  if (hostSah(host) === false) {
    throw new Error('host tidak sah');
  }
  return '*://' + host + '/*';
}

// Membaca objek tanda mentah dari penyimpanan dan hanya mengembalikan entri yang sah,
// diurutkan menurut host supaya hasilnya sama untuk data yang sama.
// Bentuk keluaran: [{ host, lingkungan }, ...]
export function tandaSah(mentah) {
  if (mentah === null || typeof mentah !== 'object' || Array.isArray(mentah)) {
    return [];
  }
  const hasil = [];
  for (const host of Object.keys(mentah).sort()) {
    const lingkungan = mentah[host];
    if (hostSah(host) && LINGKUNGAN.includes(lingkungan)) {
      hasil.push({ host: host, lingkungan: lingkungan });
    }
    if (hasil.length === BATAS_JUMLAH_TANDA) {
      break;
    }
  }
  return hasil;
}
