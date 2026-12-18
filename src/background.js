// Service worker. It wakes only when: the extension is installed or updated, the browser starts,
// labels or marks change, a site permission is granted, or a marked site finishes starting to load.
// No network access and no reading of page content.
import {
  MESSAGE_SHOW_MARKER, readState, patternForHost, hostFromPattern, hostFromUrl, markerCss,
  defaultLabels, migrateFirstBuild,
} from './rules.js';
import { drawIcon } from './icon.js';

// All work runs one task at a time, in arrival order, so two changes that arrive almost
// together cannot interleave unregister/register or insert/remove.
let queue = Promise.resolve();

function enqueue(task) {
  queue = queue.then(task).catch(function (error) {
    console.error('env-marker:', error);
  });
  return queue;
}

async function loadState() {
  return readState(await chrome.storage.local.get(['labels', 'marks']));
}

function cssForHost(state, host) {
  const mark = state.marks.find(function (m) { return m.host === host; });
  if (mark === undefined) {
    return null;
  }
  const label = state.labels.find(function (l) { return l.id === mark.labelId; });
  return markerCss(label.name, label.color);
}

// First install: create the default labels in the browser language.
// Update from the first test build: move its marks to the new format.
async function prepareStorage() {
  const stored = await chrome.storage.local.get(['labels', 'marks', 'tanda']);
  const changes = {};
  if (stored.labels === undefined) {
    changes.labels = defaultLabels([
      chrome.i18n.getMessage('labelProduction'),
      chrome.i18n.getMessage('labelStaging'),
      chrome.i18n.getMessage('labelMirror'),
      chrome.i18n.getMessage('labelDevelopment'),
    ]);
  }
  if (stored.marks === undefined) {
    changes.marks = migrateFirstBuild(stored.tanda);
  }
  if (Object.keys(changes).length > 0) {
    await chrome.storage.local.set(changes);
  }
  if (stored.tanda !== undefined) {
    await chrome.storage.local.remove('tanda');
  }
}

// Registers the page script for all marked sites and the toolbar icon rules for all labels.
// The browser runs the page script only on sites whose permission the user granted.
async function rebuild() {
  const state = await loadState();
  await chrome.scripting.unregisterContentScripts();
  if (state.marks.length > 0) {
    await chrome.scripting.registerContentScripts([{
      id: 'marker',
      matches: state.marks.map(function (m) { return patternForHost(m.host); }),
      js: ['marker.js'],
      runAt: 'document_start',
      allFrames: false,
      persistAcrossSessions: false,
    }]);
  }
  // Icon rules are evaluated by the browser itself and need no site permission, so the icon
  // shows the label even when the user declined the permission for the line on the page.
  const rules = [];
  for (const label of state.labels) {
    const hosts = state.marks.filter(function (m) { return m.labelId === label.id; }).map(function (m) { return m.host; });
    if (hosts.length === 0) {
      continue;
    }
    rules.push({
      conditions: hosts.map(function (host) {
        return new chrome.declarativeContent.PageStateMatcher({ pageUrl: { hostEquals: host, schemes: ['http', 'https'] } });
      }),
      actions: [new chrome.declarativeContent.SetIcon({ imageData: { 16: drawIcon(label, 16), 32: drawIcon(label, 32) } })],
    });
  }
  await new Promise(function (done) { chrome.declarativeContent.onPageChanged.removeRules(undefined, done); });
  if (rules.length > 0) {
    await new Promise(function (done, fail) {
      chrome.declarativeContent.onPageChanged.addRules(rules, function () {
        if (chrome.runtime.lastError) {
          fail(new Error(chrome.runtime.lastError.message));
          return;
        }
        done();
      });
    });
  }
}

// Updates the marker in tabs that are already open, so no reload is needed.
// What was inserted per tab is kept in session storage (memory only), because removing
// inserted CSS requires the exact same text.
async function syncOpenTabs() {
  const state = await loadState();
  const granted = new Set((await chrome.permissions.getAll()).origins || []);
  const cssByHost = new Map();
  for (const mark of state.marks) {
    if (granted.has(patternForHost(mark.host))) {
      cssByHost.set(mark.host, cssForHost(state, mark.host));
    }
  }
  const before = (await chrome.storage.session.get('inserted')).inserted || {};
  const after = {};
  const patterns = Array.from(cssByHost.keys()).map(patternForHost);
  const tabs = patterns.length > 0 ? await chrome.tabs.query({ url: patterns }) : [];
  for (const tab of tabs) {
    const host = hostFromUrl(tab.url);
    const css = host === null ? undefined : cssByHost.get(host);
    if (css === undefined) {
      continue;
    }
    const key = String(tab.id);
    const previous = before[key];
    if (previous !== undefined && previous.css === css) {
      after[key] = previous;
      continue;
    }
    const target = { tabId: tab.id, frameIds: [0] };
    try {
      if (previous !== undefined) {
        await chrome.scripting.removeCSS({ target: target, css: previous.css, origin: 'USER' });
      }
      await chrome.scripting.insertCSS({ target: target, css: css, origin: 'USER' });
      after[key] = { css: css };
    } catch (error) {
      // Tab is loading, discarded or showing an error page: the page script handles it on load.
    }
  }
  const openTabIds = new Set((await chrome.tabs.query({})).map(function (tab) { return String(tab.id); }));
  for (const key of Object.keys(before)) {
    if (after[key] !== undefined || openTabIds.has(key) === false) {
      continue;
    }
    try {
      await chrome.scripting.removeCSS({ target: { tabId: Number(key), frameIds: [0] }, css: before[key].css, origin: 'USER' });
    } catch (error) {
      // The tab moved to a site without permission; its old document is gone anyway.
    }
  }
  await chrome.storage.session.set({ inserted: after });
}

// Called by marker.js when a marked page starts loading.
async function showMarker(tabId, documentId, host) {
  const state = await loadState();
  const css = cssForHost(state, host);
  if (css === null) {
    return;
  }
  await chrome.scripting.insertCSS({ target: { tabId: tabId, documentIds: [documentId] }, css: css, origin: 'USER' });
  const inserted = (await chrome.storage.session.get('inserted')).inserted || {};
  inserted[String(tabId)] = { css: css };
  await chrome.storage.session.set({ inserted: inserted });
}

// Removes the site permission of hosts that are no longer marked. Only hosts that were
// in the old marks and are missing from the new marks, so a permission granted while the
// mark is being saved is never removed.
async function removePermissionsOfUnmarked(oldMarks, newMarks) {
  const before = oldMarks !== null && typeof oldMarks === 'object' && Array.isArray(oldMarks) === false ? Object.keys(oldMarks) : [];
  const after = newMarks !== null && typeof newMarks === 'object' && Array.isArray(newMarks) === false ? newMarks : {};
  for (const host of before) {
    if (Object.prototype.hasOwnProperty.call(after, host)) {
      continue;
    }
    let pattern;
    try {
      pattern = patternForHost(host);
    } catch (error) {
      continue;
    }
    try {
      await chrome.permissions.remove({ origins: [pattern] });
    } catch (error) {
      // Permission that was never granted, or one set by the manifest, cannot be removed.
    }
  }
}

chrome.runtime.onInstalled.addListener(function () {
  enqueue(async function () {
    await prepareStorage();
    await rebuild();
    await syncOpenTabs();
  });
});

// Registrations are not trusted to survive a restart (they were lost when the extension was
// reloaded during testing), so they are rebuilt on every browser start.
chrome.runtime.onStartup.addListener(function () {
  enqueue(rebuild);
});

chrome.storage.onChanged.addListener(function (changes, area) {
  if (area !== 'local') {
    return;
  }
  const hasLabels = Object.prototype.hasOwnProperty.call(changes, 'labels');
  const hasMarks = Object.prototype.hasOwnProperty.call(changes, 'marks');
  if (hasLabels === false && hasMarks === false) {
    return;
  }
  enqueue(async function () {
    await rebuild();
    await syncOpenTabs();
    if (hasMarks) {
      await removePermissionsOfUnmarked(changes.marks.oldValue, changes.marks.newValue);
    }
  });
});

chrome.permissions.onAdded.addListener(function (permissions) {
  const hosts = (permissions.origins || []).map(hostFromPattern).filter(function (h) { return h !== null; });
  if (hosts.length > 0) {
    enqueue(syncOpenTabs);
  }
});

chrome.runtime.onMessage.addListener(function (message, sender) {
  if (message !== MESSAGE_SHOW_MARKER) {
    return;
  }
  if (sender.id !== chrome.runtime.id || sender.tab === undefined || Number.isInteger(sender.tab.id) === false
    || sender.frameId !== 0 || typeof sender.documentId !== 'string') {
    return;
  }
  const host = hostFromUrl(sender.url);
  if (host === null) {
    return;
  }
  enqueue(function () { return showMarker(sender.tab.id, sender.documentId, host); });
});
