import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hostDariUrl, hostSah, polaUntukHost, tandaSah, LINGKUNGAN, BATAS_JUMLAH_TANDA } from '../src/aturan.js';

test('hostDariUrl menerima http dan https, mengembalikan host huruf kecil', () => {
  assert.equal(hostDariUrl('https://app.example.com/login'), 'app.example.com');
  assert.equal(hostDariUrl('http://LOCALHOST:8080/x'), 'localhost');
  assert.equal(hostDariUrl('https://App.Example.COM'), 'app.example.com');
  assert.equal(hostDariUrl('http://127.0.0.1:9000/'), '127.0.0.1');
});

test('hostDariUrl mengubah nama internasional menjadi punycode', () => {
  assert.equal(hostDariUrl('https://bücher.example/'), 'xn--bcher-kva.example');
});

test('hostDariUrl menolak skema selain http/https dan masukan rusak', () => {
  for (const u of ['chrome://extensions', 'brave://settings', 'file:///etc/passwd', 'about:blank',
    'javascript:alert(1)', 'data:text/html,<script>', 'chrome-extension://abc/popup.html', 'ftp://x.y',
    '', 'bukan url', null, undefined, 42, 'https://[::1]/', 'https://' + 'a'.repeat(9000) + '.id/']) {
    assert.equal(hostDariUrl(u), null, String(u).slice(0, 40));
  }
});

test('hostSah menolak host berbahaya atau tidak sah', () => {
  for (const h of ['', '.', 'a..b', '.a.b', 'a.b.', '-a.b', 'a-.b', 'a b', 'a/b', 'a*b', '*.b', 'a:80',
    'A.b', 'a_b.c', 'a'.repeat(64) + '.id', ('a'.repeat(63) + '.').repeat(4) + 'id', '<script>', "x' OR 1=1", null, 1]) {
    assert.equal(hostSah(h), false, String(h).slice(0, 40));
  }
  for (const h of ['localhost', 'a.b', 'x-y.z', '127.0.0.1', 'a'.repeat(63) + '.id']) {
    assert.equal(hostSah(h), true, h);
  }
});

test('polaUntukHost membentuk pola semua skema/path dan menolak host tidak sah', () => {
  assert.equal(polaUntukHost('app.example.com'), '*://app.example.com/*');
  assert.throws(() => polaUntukHost('*.example.com'));
  assert.throws(() => polaUntukHost(''));
});

test('tandaSah membuang entri tidak sah dan mengurutkan menurut host', () => {
  const hasil = tandaSah({
    'z.id': 'dev',
    'a.id': 'produksi',
    'm.id': 'tidak-dikenal',
    '*.id': 'produksi',
    'b.id': 'staging',
    'c.id': 7,
  });
  assert.deepEqual(hasil, [
    { host: 'a.id', lingkungan: 'produksi' },
    { host: 'b.id', lingkungan: 'staging' },
    { host: 'z.id', lingkungan: 'dev' },
  ]);
});

test('tandaSah menolak bentuk data selain objek biasa', () => {
  for (const x of [null, undefined, [], 'teks', 3, true]) {
    assert.deepEqual(tandaSah(x), []);
  }
});

test('tandaSah dibatasi BATAS_JUMLAH_TANDA dan deterministik', () => {
  const mentah = {};
  for (let i = 0; i < BATAS_JUMLAH_TANDA + 50; i++) {
    mentah['h' + String(i).padStart(4, '0') + '.id'] = LINGKUNGAN[i % 4];
  }
  const a = tandaSah(mentah);
  const b = tandaSah(mentah);
  assert.equal(a.length, BATAS_JUMLAH_TANDA);
  assert.deepEqual(a, b);
  assert.equal(a[0].host, 'h0000.id');
});
