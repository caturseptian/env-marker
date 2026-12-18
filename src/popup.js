// Popup: one click on a label marks the site in the active tab. All text is set with textContent.
import { MAX_MARKS, readState, marksToStore, hostFromUrl, patternForHost, textColorFor } from './rules.js';

const element = {
  host: document.getElementById('host'),
  statusChip: document.getElementById('status-chip'),
  statusText: document.getElementById('status-text'),
  sectionChoose: document.getElementById('section-choose'),
  permissionHint: document.getElementById('permission-hint'),
  choices: document.getElementById('choices'),
  noLabels: document.getElementById('no-labels'),
  buttonRemove: document.getElementById('button-remove'),
  sectionPermission: document.getElementById('section-permission'),
  buttonAllow: document.getElementById('button-allow'),
  message: document.getElementById('message'),
  buttonEdit: document.getElementById('button-edit'),
};

const current = {
  host: null,
  pattern: null,
  labels: [],
  labelId: null,   // label of this site, or null
  granted: false,  // site permission for the line on the page
  busy: false,
};

document.documentElement.lang = chrome.i18n.getUILanguage();
document.documentElement.dir = chrome.i18n.getMessage('@@bidi_dir');
for (const node of document.querySelectorAll('[data-i18n]')) {
  node.textContent = chrome.i18n.getMessage(node.dataset.i18n);
}

async function load() {
  const state = readState(await chrome.storage.local.get(['labels', 'marks']));
  current.labels = state.labels;
  const mark = state.marks.find(function (m) { return m.host === current.host; });
  current.labelId = mark === undefined ? null : mark.labelId;
  current.granted = await chrome.permissions.contains({ origins: [current.pattern] });
}

function labelById(id) {
  return current.labels.find(function (l) { return l.id === id; });
}

function render() {
  element.host.textContent = current.host;
  const label = current.labelId === null ? undefined : labelById(current.labelId);
  if (label === undefined) {
    element.statusChip.hidden = true;
    element.statusText.textContent = chrome.i18n.getMessage('popupNotMarked');
  } else {
    element.statusChip.hidden = false;
    element.statusChip.textContent = label.name;
    element.statusChip.style.background = label.color;
    element.statusChip.style.color = textColorFor(label.color);
    element.statusText.textContent = chrome.i18n.getMessage('popupMarkedAs', [label.name]);
  }
  element.choices.replaceChildren();
  for (const item of current.labels) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = item.name;
    button.style.background = item.color;
    button.style.color = textColorFor(item.color);
    button.setAttribute('aria-pressed', item.id === current.labelId ? 'true' : 'false');
    button.addEventListener('click', function () { choose(item.id); });
    element.choices.appendChild(button);
  }
  element.noLabels.hidden = current.labels.length > 0;
  element.permissionHint.hidden = current.granted === true || current.labelId !== null;
  element.buttonRemove.hidden = current.labelId === null;
  element.sectionPermission.hidden = current.labelId === null || current.granted === true;
  element.sectionChoose.hidden = false;
}

function showMessage(text, isError) {
  element.message.textContent = text;
  element.message.classList.toggle('error', isError === true);
  element.message.hidden = false;
}

// Reads the stored data again (the settings page may have changed it) and saves the new mark.
async function saveMark(labelId) {
  const state = readState(await chrome.storage.local.get(['labels', 'marks']));
  if (state.labels.some(function (l) { return l.id === labelId; }) === false) {
    throw new Error('label not found');
  }
  const others = state.marks.filter(function (m) { return m.host !== current.host; });
  if (labelId !== null && others.length >= MAX_MARKS) {
    throw new Error(chrome.i18n.getMessage('popupTooMany', [String(MAX_MARKS)]));
  }
  if (labelId !== null) {
    others.push({ host: current.host, labelId: labelId });
  }
  await chrome.storage.local.set({ marks: marksToStore(others) });
}

async function saveRemove() {
  const state = readState(await chrome.storage.local.get(['labels', 'marks']));
  const others = state.marks.filter(function (m) { return m.host !== current.host; });
  await chrome.storage.local.set({ marks: marksToStore(others) });
}

function choose(labelId) {
  if (current.busy || labelId === current.labelId) {
    return;
  }
  current.busy = true;
  // The permission must be requested directly inside the click. Saving starts at the same time:
  // if the browser closes this popup when its permission prompt opens, the label is still saved
  // and the background shows the line as soon as permission is granted.
  const permission = current.granted ? Promise.resolve(true) : chrome.permissions.request({ origins: [current.pattern] });
  const saving = saveMark(labelId);
  (async function () {
    await saving;
    let granted = false;
    try {
      granted = await permission;
    } catch (error) {
      granted = false;
    }
    await load();
    render();
    const label = labelById(labelId);
    showMessage(granted ? chrome.i18n.getMessage('popupDone', [label.name]) : chrome.i18n.getMessage('popupDoneNoPermission'), false);
  })().catch(function (error) {
    showMessage(chrome.i18n.getMessage('popupError', [error.message]), true);
  }).finally(function () {
    current.busy = false;
  });
}

async function start() {
  element.buttonEdit.addEventListener('click', function () {
    chrome.runtime.openOptionsPage();
    window.close();
  });
  const tab = (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
  const host = tab === undefined ? null : hostFromUrl(tab.url);
  if (host === null) {
    element.host.textContent = chrome.i18n.getMessage('popupCannotMark');
    element.statusText.textContent = chrome.i18n.getMessage('popupOnlyWeb');
    return;
  }
  current.host = host;
  current.pattern = patternForHost(host);

  element.buttonRemove.addEventListener('click', function () {
    if (current.busy) {
      return;
    }
    current.busy = true;
    saveRemove().then(async function () {
      await load();
      render();
      showMessage(chrome.i18n.getMessage('popupRemoved'), false);
    }).catch(function (error) {
      showMessage(chrome.i18n.getMessage('popupError', [error.message]), true);
    }).finally(function () {
      current.busy = false;
    });
  });
  element.buttonAllow.addEventListener('click', function () {
    chrome.permissions.request({ origins: [current.pattern] }).then(async function (granted) {
      await load();
      render();
      if (granted) {
        showMessage(chrome.i18n.getMessage('popupAllowed'), false);
      }
    }).catch(function (error) {
      showMessage(chrome.i18n.getMessage('popupError', [error.message]), true);
    });
  });

  await load();
  render();
}

start().catch(function (error) {
  showMessage(chrome.i18n.getMessage('popupError', [error.message]), true);
});
