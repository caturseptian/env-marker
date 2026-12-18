# Desain Penanda Env

## Tujuan

Pengguna (termasuk yang awam) menandai web yang sedang dibuka sebagai produksi, staging, mirror, atau
dev. Sesudah itu penandanya selalu tampil di web tersebut, supaya produksi tidak tertukar dengan
lingkungan uji. Dipakai banyak orang, aman, ringan, tanpa telemetry.

## Bukan tujuan

Sinkronisasi antarperangkat, daftar tim dari server, label bebas, dukungan Firefox (versi ini).

## Pendekatan yang dipertimbangkan

1. **CSS + ikon deklaratif (dipilih).** CSS penanda didaftarkan per lingkungan lewat
   `scripting.registerContentScripts`; ikon toolbar lewat `declarativeContent`. Tidak ada JavaScript di
   halaman, service worker hanya bangun saat ada perubahan.
2. Skrip konten JavaScript di semua halaman yang membaca daftar tanda: lebih fleksibel (label bebas),
   tetapi berjalan di setiap halaman dan butuh izin semua situs. Ditolak karena boros dan izinnya luas.
3. Hanya ikon toolbar tanpa izin situs: tanpa jendela izin, tetapi tanda kecil dan mudah terlewat.
   Dipakai sebagai lapis kedua, bukan satu-satunya.

## Keputusan

- Satuan tanda = host utuh, pola `*://host/*`. Validasi host ketat (`src/aturan.js`).
- Izin situs opsional, diminta per host di dalam klik pengguna. Penyimpanan tanda dimulai bersamaan
  dengan permintaan izin, sehingga tanda tetap tersimpan bila popup tertutup oleh jendela izin.
- Pendaftaran CSS dibangun ulang dari `chrome.storage.local` saat `onInstalled`, `onStartup`,
  perubahan tanda, dan perubahan izin. Percobaan 18-12-2026 membuktikan pendaftaran hilang saat
  extension dimuat ulang, jadi `persistAcrossSessions` tidak diandalkan.
- CSP halaman extension `connect-src 'self'`: browser menolak koneksi keluar (diuji di `tes/e2e.mjs`
  dengan kontrol positif).
- Tanpa dependensi dan tanpa build step.
