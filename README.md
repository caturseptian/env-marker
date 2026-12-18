# Penanda Env

Extension browser untuk menandai web **produksi**, **staging**, **mirror**, dan **dev** dengan garis
berwarna, supaya tidak ada lagi percobaan yang tidak sengaja terjadi di produksi.

| Tanda | Warna | Label |
|---|---|---|
| Produksi | merah | `PRODUKSI` |
| Staging | oranye | `STAGING` |
| Mirror | hijau | `MIRROR` |
| Dev | biru | `DEV` |

Web yang ditandai mendapat garis 5 px di tepi atas dan label di kiri bawah. Ikon extension di
toolbar ikut berubah warna dengan huruf P, S, M, atau D.

## Cara pakai

1. Buka web yang ingin ditandai.
2. Klik ikon **Penanda Env** di toolbar (ikon abu-abu berhuruf E).
3. Pilih **PRODUKSI**, **STAGING**, **MIRROR**, atau **DEV**, lalu klik **Lanjut**.
4. Saat pertama kali menandai sebuah web, browser meminta izin. Pilih **Izinkan**. Izin ini hanya
   untuk web itu, supaya garis berwarna bisa tampil di sana.
5. Klik **Muat ulang halaman**. Garis dan label muncul, juga setiap kali web itu dibuka lagi.

Untuk mengganti tanda, ulangi langkah 2-3. Untuk menghapus, klik ikon lalu **Hapus tanda**.

Bila izin ditolak, tanda tetap tersimpan dan ikon toolbar tetap berwarna, tetapi garis di halaman
tidak muncul. Klik ikon lalu **Izinkan garis di halaman** untuk mencoba lagi.

## Cara pasang (sementara, sebelum ada di toko extension)

Untuk browser berbasis Chromium. Sudah diuji di Brave 159.

1. Unduh atau salin folder repo ini.
2. Buka `brave://extensions` (Chrome: `chrome://extensions`, Edge: `edge://extensions`).
3. Nyalakan **Developer mode** / **Mode pengembang**.
4. Klik **Load unpacked** / **Muat yang belum dikemas**, lalu pilih folder `src`.
5. Sematkan ikon **Penanda Env** di toolbar (ikon kepingan puzzle, lalu klik pin).

## Privasi dan keamanan

- **Tanpa jaringan.** Kebijakan keamanan extension (`connect-src 'self'`) membuat browser menolak
  setiap koneksi keluar dari extension. Ini diuji otomatis di `tes/e2e.mjs`.
- **Tanpa telemetry**, tanpa analitik, tanpa kode dari luar.
- **Tidak membaca isi web.** Yang dimasukkan ke web yang ditandai hanya berkas CSS, tanpa JavaScript.
- **Izin sekecil mungkin.** Saat dipasang, extension tidak meminta akses ke situs mana pun. Akses
  situs diminta satu per satu, hanya untuk web yang Anda tandai, dan dicabut lagi saat tanda dihapus.
  Izin dasar: `storage` (menyimpan daftar tanda), `scripting` (memasang CSS penanda), `activeTab`
  (membaca alamat tab saat ikon diklik), `declarativeContent` (mewarnai ikon toolbar).
- Daftar tanda disimpan hanya di browser Anda (`chrome.storage.local`), maksimal 500 web.

## Batasan

- Garis dan label berada di dalam halaman. Elemen yang tampil di lapisan paling atas browser (dialog
  modal `<dialog>`, mode layar penuh) bisa menutupinya. Ikon toolbar tidak bisa ditutupi halaman,
  jadi tetap menunjukkan tanda.
- Yang ditandai adalah satu domain utuh (mis. `app.example.com`), semua path dan port.
- Hanya web `http://` dan `https://`. Alamat IPv6 (`[::1]`) tidak bisa ditandai.
- Tanda tersimpan per browser, tidak disinkronkan ke perangkat lain.
- Firefox belum didukung: pewarnaan ikon memakai `declarativeContent`, yang hanya ada di browser
  berbasis Chromium.

## Untuk pengembang

Tanpa dependensi dan tanpa build step. Kode extension ada di `src/`.

```
npm test                                   # tes unit (node --test), diuji dengan Node 24
node tes/e2e.mjs "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser"
node alat/buat-ikon.mjs                    # membuat ulang ikon PNG di src/ikon/
```

`tes/e2e.mjs` menjalankan browser Chromium headless dengan profil sementara dan memeriksa: penanda
per lingkungan, web tanpa izin tetap polos, penanda bertahan setelah browser dibuka ulang, hapus
tanda, data rusak, popup di halaman non-web, dan CSP yang memblokir koneksi keluar. Chrome bermerek
versi baru tidak menerima `--load-extension`; pakai Brave atau Chromium.

## Lisensi

MIT. Lihat `LICENSE`.
