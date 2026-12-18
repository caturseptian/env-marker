import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  hostFromUrl, isValidHost, patternForHost, hostFromPattern, normalizeLabelName, normalizeColor,
  readState, marksToStore, nextLabelId, nextColor, defaultLabels, migrateFirstBuild, textColorFor,
  cssString, markerCss, MAX_MARKS, MAX_LABELS, PRESET_COLORS,
} from '../src/rules.js';

const LABELS = [
  { id: '1', name: 'PRODUCTION', color: '#dc2626' },
  { id: '2', name: 'STAGING', color: '#ea580c' },
];

test('hostFromUrl accepts http and https and returns the lowercase host', () => {
  assert.equal(hostFromUrl('https://app.example.com/login'), 'app.example.com');
  assert.equal(hostFromUrl('http://LOCALHOST:8080/x'), 'localhost');
  assert.equal(hostFromUrl('http://127.0.0.1:9000/'), '127.0.0.1');
  assert.equal(hostFromUrl('https://bücher.example/'), 'xn--bcher-kva.example');
});

test('hostFromUrl rejects other schemes and broken input', () => {
  for (const url of ['chrome://extensions', 'brave://settings', 'file:///etc/passwd', 'about:blank',
    'javascript:alert(1)', 'data:text/html,<script>', 'chrome-extension://abc/popup.html', 'ftp://x.y',
    '', 'not a url', null, undefined, 42, 'https://[::1]/', 'https://' + 'a'.repeat(9000) + '.id/']) {
    assert.equal(hostFromUrl(url), null, String(url).slice(0, 40));
  }
});

test('isValidHost rejects dangerous or invalid hosts', () => {
  for (const host of ['', '.', 'a..b', '.a.b', 'a.b.', '-a.b', 'a-.b', 'a b', 'a/b', 'a*b', '*.b', 'a:80',
    'A.b', 'a_b.c', 'a'.repeat(64) + '.id', ('a'.repeat(63) + '.').repeat(4) + 'id', '<script>', "x' OR 1=1", null, 1]) {
    assert.equal(isValidHost(host), false, String(host).slice(0, 40));
  }
  for (const host of ['localhost', 'a.b', 'x-y.z', '127.0.0.1', 'a'.repeat(63) + '.id']) {
    assert.equal(isValidHost(host), true, host);
  }
});

test('patternForHost and hostFromPattern are each other\'s reverse', () => {
  assert.equal(patternForHost('app.example.com'), '*://app.example.com/*');
  assert.throws(() => patternForHost('*.example.com'));
  assert.equal(hostFromPattern('*://app.example.com/*'), 'app.example.com');
  for (const pattern of ['*://*/*', '<all_urls>', 'https://a.b/*', '*://a.b/x/*', '*://A.b/*', null, 3]) {
    assert.equal(hostFromPattern(pattern), null, String(pattern));
  }
});

test('normalizeLabelName allows names in any script and blocks anything that can break CSS', () => {
  assert.equal(normalizeLabelName('  MYAPP   prod '), 'MYAPP prod');
  assert.equal(normalizeLabelName('本番 サーバー'), '本番 サーバー');
  assert.equal(normalizeLabelName('Продакшн'), 'Продакшн');
  assert.equal(normalizeLabelName('إنتاج'), 'إنتاج');
  assert.equal(normalizeLabelName('P(v2) #1: A&B+c_d/e.f-g'), 'P(v2) #1: A&B+c_d/e.f-g');
  assert.equal(normalizeLabelName('x'.repeat(24)), 'x'.repeat(24));
  for (const bad of ['', '   ', 'x'.repeat(25), 'a"b', "a'b", 'a\\b', '</style>', 'a<b', 'a>b', 'a;b', 'a{b}',
    'a\u0000b', 'a‮b', '🔥 prod', 'a`b', 'x'.repeat(300), null, 5, {}]) {
    assert.equal(normalizeLabelName(bad), null, JSON.stringify(bad));
  }
  assert.equal(normalizeLabelName('a\nb'), 'a b');
});

test('normalizeColor accepts only #rrggbb', () => {
  assert.equal(normalizeColor('#DC2626'), '#dc2626');
  for (const bad of ['red', '#fff', '#12345g', 'dc2626', '#dc2626;x', 'url(x)', '', null]) {
    assert.equal(normalizeColor(bad), null, String(bad));
  }
});

test('readState keeps valid labels in order and valid marks sorted by host', () => {
  const state = readState({
    labels: [
      { id: '2', name: 'STAGING', color: '#EA580C' },
      { id: '1', name: 'PRODUCTION', color: '#dc2626' },
      { id: '1', name: 'DUPLICATE', color: '#000000' },
      { id: '0', name: 'ZERO', color: '#000000' },
      { id: '3', name: 'bad"name', color: '#000000' },
      { id: '4', name: 'BAD COLOR', color: 'red' },
      null,
      'text',
    ],
    marks: { 'z.id': '1', 'a.id': '2', 'm.id': '9', '*.id': '1', 'c.id': 1, 'b.id': '1' },
  });
  assert.deepEqual(state.labels, [
    { id: '2', name: 'STAGING', color: '#ea580c' },
    { id: '1', name: 'PRODUCTION', color: '#dc2626' },
  ]);
  assert.deepEqual(state.marks, [
    { host: 'a.id', labelId: '2' },
    { host: 'b.id', labelId: '1' },
    { host: 'z.id', labelId: '1' },
  ]);
});

test('readState returns empty lists for any other data shape', () => {
  for (const raw of [null, undefined, [], 'text', 3, true, { labels: 'x', marks: [] }, { labels: {}, marks: 'x' }]) {
    assert.deepEqual(readState(raw), { labels: [], marks: [] });
  }
});

test('readState is capped and deterministic', () => {
  const labels = [];
  for (let i = 1; i <= MAX_LABELS + 5; i++) {
    labels.push({ id: String(i), name: 'L' + i, color: '#000000' });
  }
  const marks = {};
  for (let i = 0; i < MAX_MARKS + 50; i++) {
    marks['h' + String(i).padStart(4, '0') + '.id'] = '1';
  }
  const a = readState({ labels: labels, marks: marks });
  const b = readState({ labels: labels, marks: marks });
  assert.equal(a.labels.length, MAX_LABELS);
  assert.equal(a.marks.length, MAX_MARKS);
  assert.equal(a.marks[0].host, 'h0000.id');
  assert.deepEqual(a, b);
  assert.deepEqual(marksToStore(a.marks.slice(0, 2)), { 'h0000.id': '1', 'h0001.id': '1' });
});

test('nextLabelId and nextColor', () => {
  assert.equal(nextLabelId([]), '1');
  assert.equal(nextLabelId([{ id: '7' }, { id: '2' }]), '8');
  assert.throws(() => nextLabelId([{ id: '999999' }]));
  assert.equal(nextColor(LABELS), PRESET_COLORS[2]);
  const all = PRESET_COLORS.map(function (color, i) { return { id: String(i + 1), name: 'x', color: color }; });
  assert.equal(nextColor(all), PRESET_COLORS[all.length % PRESET_COLORS.length]);
});

test('defaultLabels uses translated names and falls back to English', () => {
  assert.deepEqual(defaultLabels(['PRODUKSI', 'STAGING', 'MIRROR', 'DEV']).map((l) => l.name), ['PRODUKSI', 'STAGING', 'MIRROR', 'DEV']);
  const fallback = defaultLabels(['bad"', '', null]);
  assert.deepEqual(fallback.map((l) => l.name), ['PRODUCTION', 'STAGING', 'MIRROR', 'DEV']);
  assert.deepEqual(fallback.map((l) => l.id), ['1', '2', '3', '4']);
  assert.deepEqual(readState({ labels: fallback, marks: {} }).labels, fallback);
});

test('migrateFirstBuild maps the first build data to the default labels', () => {
  assert.deepEqual(migrateFirstBuild({ 'gitlab.example.com': 'produksi', 'b.id': 'dev', '*.x': 'dev', 'c.id': 'other' }),
    { 'b.id': '4', 'gitlab.example.com': '1' });
  assert.deepEqual(migrateFirstBuild('broken'), {});
});

test('textColorFor picks the readable text color', () => {
  assert.equal(textColorFor('#dc2626'), '#ffffff');
  assert.equal(textColorFor('#000000'), '#ffffff');
  assert.equal(textColorFor('#ffffff'), '#111111');
  assert.equal(textColorFor('#facc15'), '#111111');
  assert.throws(() => textColorFor('red'));
});

test('cssString escapes everything except ASCII letters, digits and spaces', () => {
  assert.equal(cssString('PROD 1'), '"PROD 1"');
  assert.equal(cssString('a"b'), '"a\\22 b"');
  assert.equal(cssString('本'), '"\\672c "');
});

test('markerCss contains the color and escaped name, and rejects invalid labels', () => {
  const css = markerCss('MYAPP (prod)', '#DC2626');
  assert.ok(css.includes('background:#dc2626!important'));
  assert.ok(css.includes('content:"MYAPP \\28 prod\\29 "!important'));
  assert.equal(css, markerCss('MYAPP (prod)', '#dc2626'));
  assert.throws(() => markerCss('a"}html{display:none', '#dc2626'));
  assert.throws(() => markerCss('OK', 'red;}'));
});
