// Writes the default extension icon (PNG) without dependencies: a rounded square with one
// white letter from a 5x7 bitmap font. Label icons are drawn at runtime by src/icon.js.
// Run from the repository root: node tools/make-icons.mjs
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';

const LETTERS = {
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
};

const ICONS = [
  { name: 'default', color: '#6b7280', letter: 'E', sizes: [16, 32, 48, 128] },
];

const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) {
    c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

function draw(size, hexColor, letter) {
  const r = parseInt(hexColor.slice(1, 3), 16);
  const g = parseInt(hexColor.slice(3, 5), 16);
  const b = parseInt(hexColor.slice(5, 7), 16);
  const pixels = Buffer.alloc(size * size * 4);
  const radius = Math.round(size * 0.2);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // rounded corners: points outside the corner circle stay transparent
      const dx = x < radius ? radius - x - 0.5 : (x >= size - radius ? x - (size - radius) + 0.5 : 0);
      const dy = y < radius ? radius - y - 0.5 : (y >= size - radius ? y - (size - radius) + 0.5 : 0);
      if (dx * dx + dy * dy > radius * radius) {
        continue;
      }
      const i = (y * size + x) * 4;
      pixels[i] = r;
      pixels[i + 1] = g;
      pixels[i + 2] = b;
      pixels[i + 3] = 255;
    }
  }
  const scale = Math.max(1, Math.floor(size / 8));
  const width = 5 * scale;
  const height = 7 * scale;
  const x0 = Math.floor((size - width) / 2);
  const y0 = Math.floor((size - height) / 2);
  const pattern = LETTERS[letter];
  for (let row = 0; row < 7; row++) {
    for (let column = 0; column < 5; column++) {
      if (pattern[row][column] !== '1') {
        continue;
      }
      for (let sy = 0; sy < scale; sy++) {
        for (let sx = 0; sx < scale; sx++) {
          const i = ((y0 + row * scale + sy) * size + (x0 + column * scale + sx)) * 4;
          pixels[i] = 255;
          pixels[i + 1] = 255;
          pixels[i + 2] = 255;
          pixels[i + 3] = 255;
        }
      }
    }
  }
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    pixels.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

mkdirSync('src/icons', { recursive: true });
for (const icon of ICONS) {
  for (const size of icon.sizes) {
    const file = 'src/icons/' + icon.name + '-' + size + '.png';
    writeFileSync(file, draw(size, icon.color, icon.letter));
    console.log(file);
  }
}
