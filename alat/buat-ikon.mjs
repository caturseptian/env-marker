// Membuat ikon PNG extension tanpa dependensi: kotak bersudut membulat + satu huruf putih
// dari huruf bitmap 5x7. Jalankan dari akar repo: node alat/buat-ikon.mjs
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';

const HURUF = {
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
};

const IKON = [
  { nama: 'bawaan', warna: '#6b7280', huruf: 'E', ukuran: [16, 32, 48, 128] },
  { nama: 'produksi', warna: '#dc2626', huruf: 'P', ukuran: [16, 32] },
  { nama: 'staging', warna: '#ea580c', huruf: 'S', ukuran: [16, 32] },
  { nama: 'mirror', warna: '#16a34a', huruf: 'M', ukuran: [16, 32] },
  { nama: 'dev', warna: '#2563eb', huruf: 'D', ukuran: [16, 32] },
];

const TABEL_CRC = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  TABEL_CRC[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) {
    c = TABEL_CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function potongan(jenis, data) {
  const panjang = Buffer.alloc(4);
  panjang.writeUInt32BE(data.length);
  const isi = Buffer.concat([Buffer.from(jenis, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(isi));
  return Buffer.concat([panjang, isi, crc]);
}

function gambar(ukuran, warnaHex, huruf) {
  const r = parseInt(warnaHex.slice(1, 3), 16);
  const g = parseInt(warnaHex.slice(3, 5), 16);
  const b = parseInt(warnaHex.slice(5, 7), 16);
  const piksel = Buffer.alloc(ukuran * ukuran * 4);
  const jari = Math.round(ukuran * 0.2);
  for (let y = 0; y < ukuran; y++) {
    for (let x = 0; x < ukuran; x++) {
      // sudut membulat: titik di luar lingkaran sudut dibiarkan transparan
      const dx = x < jari ? jari - x - 0.5 : (x >= ukuran - jari ? x - (ukuran - jari) + 0.5 : 0);
      const dy = y < jari ? jari - y - 0.5 : (y >= ukuran - jari ? y - (ukuran - jari) + 0.5 : 0);
      if (dx * dx + dy * dy > jari * jari) {
        continue;
      }
      const i = (y * ukuran + x) * 4;
      piksel[i] = r;
      piksel[i + 1] = g;
      piksel[i + 2] = b;
      piksel[i + 3] = 255;
    }
  }
  const skala = Math.max(1, Math.floor(ukuran / 8));
  const lebar = 5 * skala;
  const tinggi = 7 * skala;
  const x0 = Math.floor((ukuran - lebar) / 2);
  const y0 = Math.floor((ukuran - tinggi) / 2);
  const pola = HURUF[huruf];
  for (let baris = 0; baris < 7; baris++) {
    for (let kolom = 0; kolom < 5; kolom++) {
      if (pola[baris][kolom] !== '1') {
        continue;
      }
      for (let sy = 0; sy < skala; sy++) {
        for (let sx = 0; sx < skala; sx++) {
          const i = ((y0 + baris * skala + sy) * ukuran + (x0 + kolom * skala + sx)) * 4;
          piksel[i] = 255;
          piksel[i + 1] = 255;
          piksel[i + 2] = 255;
          piksel[i + 3] = 255;
        }
      }
    }
  }
  const mentah = Buffer.alloc(ukuran * (ukuran * 4 + 1));
  for (let y = 0; y < ukuran; y++) {
    mentah[y * (ukuran * 4 + 1)] = 0;
    piksel.copy(mentah, y * (ukuran * 4 + 1) + 1, y * ukuran * 4, (y + 1) * ukuran * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(ukuran, 0);
  ihdr.writeUInt32BE(ukuran, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    potongan('IHDR', ihdr),
    potongan('IDAT', deflateSync(mentah, { level: 9 })),
    potongan('IEND', Buffer.alloc(0)),
  ]);
}

mkdirSync('src/ikon', { recursive: true });
for (const ikon of IKON) {
  for (const ukuran of ikon.ukuran) {
    const berkas = 'src/ikon/' + ikon.nama + '-' + ukuran + '.png';
    writeFileSync(berkas, gambar(ukuran, ikon.warna, ikon.huruf));
    console.log(berkas);
  }
}
