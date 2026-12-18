// Pure rules: validation of hosts, labels and stored data, and the marker CSS.
// This module calls no browser API, so it runs under `node --test`.

// Stored data (chrome.storage.local):
//   labels: [{ id: '1', name: 'PRODUCTION', color: '#dc2626' }, ...]   order = order shown to the user
//   marks:  { 'example.com': '1', ... }                                 host -> label id

export const MAX_MARKS = 500;
export const MAX_LABELS = 20;
export const MAX_LABEL_NAME_LENGTH = 24;

// The only message the page script may send. The background never reads anything else from it.
export const MESSAGE_SHOW_MARKER = 'show-marker';

// Colors given to new labels. Users can pick any other color afterwards.
export const PRESET_COLORS = Object.freeze([
  '#dc2626', '#ea580c', '#16a34a', '#2563eb', '#7c3aed', '#db2777', '#0891b2', '#4b5563',
]);

// Plain DNS host: lowercase letters, digits, hyphens, dots. URL() already turns
// international names into punycode (xn--...), so this pattern is enough.
const HOST_PATTERN = /^[a-z0-9-]+(\.[a-z0-9-]+)*$/;
const COLOR_PATTERN = /^#[0-9a-f]{6}$/;
const ID_PATTERN = /^[1-9][0-9]{0,5}$/;
// Letters and digits of any script, combining marks, spaces and a few punctuation marks.
// Quotes, backslashes, angle brackets, emoji and control characters are not allowed.
const NAME_PATTERN = /^[\p{L}\p{M}\p{N} .:&#+_/()-]+$/u;
const PATTERN_FOR_HOST = /^\*:\/\/([^/]+)\/\*$/;

// Returns the host of a tab URL that may be marked, or null.
// Only http and https. IPv6 ([::1]) is rejected.
export function hostFromUrl(url) {
  if (typeof url !== 'string' || url.length === 0 || url.length > 8192) {
    return null;
  }
  let parsed;
  try {
    parsed = new URL(url);
  } catch (error) {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null;
  }
  if (isValidHost(parsed.hostname) === false) {
    return null;
  }
  return parsed.hostname;
}

// Valid host = matches HOST_PATTERN, length 1..253, each part 1..63 and not starting or ending with '-'.
export function isValidHost(host) {
  if (typeof host !== 'string' || host.length === 0 || host.length > 253) {
    return false;
  }
  if (HOST_PATTERN.test(host) === false) {
    return false;
  }
  for (const part of host.split('.')) {
    if (part.length === 0 || part.length > 63) {
      return false;
    }
    if (part.startsWith('-') || part.endsWith('-')) {
      return false;
    }
  }
  return true;
}

// Match pattern for one host: http and https, every port and path.
export function patternForHost(host) {
  if (isValidHost(host) === false) {
    throw new Error('invalid host');
  }
  return '*://' + host + '/*';
}

// Reverse of patternForHost. Returns null for any other pattern.
export function hostFromPattern(pattern) {
  if (typeof pattern !== 'string') {
    return null;
  }
  const found = PATTERN_FOR_HOST.exec(pattern);
  if (found === null || isValidHost(found[1]) === false) {
    return null;
  }
  return found[1];
}

// Returns the cleaned label name, or null when it is not allowed.
export function normalizeLabelName(text) {
  if (typeof text !== 'string' || text.length > 200) {
    return null;
  }
  const cleaned = text.normalize('NFC').replace(/\s+/gu, ' ').trim();
  const length = Array.from(cleaned).length;
  if (length === 0 || length > MAX_LABEL_NAME_LENGTH) {
    return null;
  }
  if (NAME_PATTERN.test(cleaned) === false) {
    return null;
  }
  return cleaned;
}

// Returns the color as lowercase #rrggbb, or null.
export function normalizeColor(color) {
  if (typeof color !== 'string') {
    return null;
  }
  const lower = color.toLowerCase();
  if (COLOR_PATTERN.test(lower) === false) {
    return null;
  }
  return lower;
}

// Reads raw stored data and keeps only valid entries.
// labels keep their stored order; duplicate ids keep the first one.
// marks are sorted by host; marks pointing to a missing label are dropped.
// Output: { labels: [{ id, name, color }], marks: [{ host, labelId }] }
export function readState(raw) {
  const labels = [];
  const ids = new Set();
  const rawLabels = raw !== null && typeof raw === 'object' ? raw.labels : undefined;
  if (Array.isArray(rawLabels)) {
    for (const item of rawLabels) {
      if (labels.length === MAX_LABELS) {
        break;
      }
      if (item === null || typeof item !== 'object') {
        continue;
      }
      const id = typeof item.id === 'string' && ID_PATTERN.test(item.id) ? item.id : null;
      const name = normalizeLabelName(item.name);
      const color = normalizeColor(item.color);
      if (id === null || name === null || color === null || ids.has(id)) {
        continue;
      }
      ids.add(id);
      labels.push({ id: id, name: name, color: color });
    }
  }
  const marks = [];
  const rawMarks = raw !== null && typeof raw === 'object' ? raw.marks : undefined;
  if (rawMarks !== null && typeof rawMarks === 'object' && Array.isArray(rawMarks) === false) {
    for (const host of Object.keys(rawMarks).sort()) {
      if (marks.length === MAX_MARKS) {
        break;
      }
      const labelId = rawMarks[host];
      if (isValidHost(host) && typeof labelId === 'string' && ids.has(labelId)) {
        marks.push({ host: host, labelId: labelId });
      }
    }
  }
  return { labels: labels, marks: marks };
}

// Builds the object to store under `marks` from a list of { host, labelId }.
export function marksToStore(marks) {
  const stored = {};
  for (const mark of marks) {
    stored[mark.host] = mark.labelId;
  }
  return stored;
}

// Next free label id: highest existing id + 1. Same labels -> same id.
export function nextLabelId(labels) {
  let highest = 0;
  for (const label of labels) {
    const number = Number(label.id);
    if (number > highest) {
      highest = number;
    }
  }
  if (highest >= 999999) {
    throw new Error('no free label id');
  }
  return String(highest + 1);
}

// First preset color not used by any label; when all are used, cycle by label count.
export function nextColor(labels) {
  const used = new Set(labels.map(function (label) { return label.color; }));
  for (const color of PRESET_COLORS) {
    if (used.has(color) === false) {
      return color;
    }
  }
  return PRESET_COLORS[labels.length % PRESET_COLORS.length];
}

// The four labels created on first install. names = translated names in this order:
// production, staging, mirror, development. An invalid name falls back to English.
export function defaultLabels(names) {
  const fallback = ['PRODUCTION', 'STAGING', 'MIRROR', 'DEV'];
  const labels = [];
  for (let i = 0; i < 4; i++) {
    const given = Array.isArray(names) ? normalizeLabelName(names[i]) : null;
    labels.push({ id: String(i + 1), name: given === null ? fallback[i] : given, color: PRESET_COLORS[i] });
  }
  return labels;
}

// Converts data of the first test build ({ tanda: { host: 'produksi' } }) to marks for the default labels.
export function migrateFirstBuild(tanda) {
  const map = { produksi: '1', staging: '2', mirror: '3', dev: '4' };
  const marks = {};
  if (tanda === null || typeof tanda !== 'object' || Array.isArray(tanda)) {
    return marks;
  }
  for (const host of Object.keys(tanda).sort()) {
    if (isValidHost(host) && Object.prototype.hasOwnProperty.call(map, tanda[host])) {
      marks[host] = map[tanda[host]];
    }
  }
  return marks;
}

// Black or white text, whichever has more contrast on the given background (WCAG formula).
export function textColorFor(background) {
  const color = normalizeColor(background);
  if (color === null) {
    throw new Error('invalid color');
  }
  const channel = function (start) {
    const value = parseInt(color.slice(start, start + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4);
  };
  const luminance = 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
  const contrastWithWhite = 1.05 / (luminance + 0.05);
  const contrastWithBlack = (luminance + 0.05) / 0.05;
  return contrastWithWhite >= contrastWithBlack ? '#ffffff' : '#111111';
}

// CSS string literal: every character other than ASCII letters, digits and space is written
// as a CSS escape, so nothing in the name can end the string or the rule.
export function cssString(text) {
  let out = '"';
  for (const character of text) {
    if (/^[A-Za-z0-9 ]$/.test(character)) {
      out += character;
    } else {
      out += '\\' + character.codePointAt(0).toString(16) + ' ';
    }
  }
  return out + '"';
}

// The marker: a 5px line along the top and the label name in the bottom-left corner.
// Inserted with origin USER, so its !important rules beat the page's own !important rules.
export function markerCss(name, color) {
  const cleanName = normalizeLabelName(name);
  const cleanColor = normalizeColor(color);
  if (cleanName === null || cleanColor === null) {
    throw new Error('invalid label');
  }
  const text = textColorFor(cleanColor);
  return 'html::before{content:""!important;display:block!important;position:fixed!important;'
    + 'top:0!important;left:0!important;right:0!important;bottom:auto!important;width:auto!important;'
    + 'height:5px!important;margin:0!important;padding:0!important;border:0!important;'
    + 'background:' + cleanColor + '!important;opacity:1!important;visibility:visible!important;'
    + 'transform:none!important;box-shadow:none!important;z-index:2147483647!important;'
    + 'pointer-events:none!important}'
    + 'html::after{content:' + cssString(cleanName) + '!important;display:block!important;'
    + 'position:fixed!important;top:auto!important;right:auto!important;left:8px!important;'
    + 'bottom:8px!important;width:auto!important;height:auto!important;'
    + 'max-width:calc(100vw - 16px)!important;overflow:hidden!important;white-space:nowrap!important;'
    + 'text-overflow:ellipsis!important;margin:0!important;padding:4px 10px!important;'
    + 'border:0!important;border-radius:4px!important;background:' + cleanColor + '!important;'
    + 'color:' + text + '!important;font:bold 12px/1.4 system-ui,-apple-system,"Segoe UI",Arial,sans-serif!important;'
    + 'letter-spacing:0.5px!important;text-transform:none!important;opacity:1!important;'
    + 'visibility:visible!important;transform:none!important;box-shadow:0 1px 3px rgba(0,0,0,0.3)!important;'
    + 'z-index:2147483647!important;pointer-events:none!important}';
}
