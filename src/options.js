// Settings page: add, rename, recolor and delete labels, and manage labeled sites.
// Every change is saved immediately. All text is set with textContent.
import {
  MAX_LABELS, MAX_LABEL_NAME_LENGTH, readState, marksToStore, normalizeLabelName, normalizeColor,
  nextLabelId, nextColor, textColorFor,
} from './rules.js';

const element = {
  labels: document.getElementById('labels'),
  buttonAdd: document.getElementById('button-add'),
  labelsNote: document.getElementById('labels-note'),
  sites: document.getElementById('sites'),
  sitesEmpty: document.getElementById('sites-empty'),
  saved: document.getElementById('saved'),
};

const message = function (key, substitutions) { return chrome.i18n.getMessage(key, substitutions); };

document.documentElement.lang = chrome.i18n.getUILanguage();
document.documentElement.dir = message('@@bidi_dir');
document.title = message('optionsTitle');
for (const node of document.querySelectorAll('[data-i18n]')) {
  node.textContent = message(node.dataset.i18n);
}

let shown = { labels: [], marks: [] };
let savedTimer = null;

async function readStored() {
  return readState(await chrome.storage.local.get(['labels', 'marks']));
}

function flashSaved() {
  element.saved.textContent = message('optionsSaved');
  element.saved.classList.add('visible');
  clearTimeout(savedTimer);
  savedTimer = setTimeout(function () { element.saved.classList.remove('visible'); }, 1500);
}

// Saves run one at a time: two quick edits (name, then color) must not both start from the
// same old data, or the second would overwrite the first.
let saving = Promise.resolve();

// Every save reads the stored data again, so a mark made in the popup meanwhile is kept.
function save(change) {
  saving = saving.then(function () { return saveNow(change); });
  return saving;
}

async function saveNow(change) {
  try {
    const state = await readStored();
    const next = change(state);
    await chrome.storage.local.set({ labels: next.labels, marks: marksToStore(next.marks) });
    shown = await readStored();
    flashSaved();
  } catch (error) {
    element.saved.textContent = message('popupError', [error.message]);
    element.saved.classList.add('visible');
  }
}

function paintPreview(preview, name, color) {
  preview.textContent = name;
  preview.style.background = color;
  preview.style.color = textColorFor(color);
}

function renderLabels() {
  element.labels.replaceChildren();
  for (const label of shown.labels) {
    const used = shown.marks.filter(function (m) { return m.labelId === label.id; }).length;
    const row = document.createElement('li');

    const color = document.createElement('input');
    color.type = 'color';
    color.value = label.color;
    color.title = message('optionsColor');
    color.setAttribute('aria-label', message('optionsColor') + ': ' + label.name);

    const name = document.createElement('input');
    name.type = 'text';
    name.value = label.name;
    name.maxLength = MAX_LABEL_NAME_LENGTH * 2;
    name.setAttribute('aria-label', message('optionsName'));

    const preview = document.createElement('span');
    preview.className = 'preview';
    preview.title = message('optionsPreview');
    paintPreview(preview, label.name, label.color);

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = message('optionsDelete');
    remove.disabled = shown.labels.length === 1;
    if (remove.disabled) {
      remove.title = message('optionsLastLabel');
    }

    const error = document.createElement('p');
    error.className = 'error';
    error.hidden = true;
    error.textContent = message('optionsNameInvalid', [String(MAX_LABEL_NAME_LENGTH)]);

    color.addEventListener('input', function () {
      const validName = normalizeLabelName(name.value);
      paintPreview(preview, validName === null ? label.name : validName, color.value);
    });
    color.addEventListener('change', function () {
      const newColor = normalizeColor(color.value);
      if (newColor === null) {
        return;
      }
      save(function (state) {
        return {
          labels: state.labels.map(function (l) { return l.id === label.id ? { id: l.id, name: l.name, color: newColor } : l; }),
          marks: state.marks,
        };
      }).then(render);
    });
    name.addEventListener('input', function () {
      const validName = normalizeLabelName(name.value);
      name.setAttribute('aria-invalid', validName === null ? 'true' : 'false');
      error.hidden = validName !== null;
      paintPreview(preview, validName === null ? label.name : validName, color.value);
    });
    name.addEventListener('change', function () {
      const newName = normalizeLabelName(name.value);
      if (newName === null) {
        return;
      }
      save(function (state) {
        return {
          labels: state.labels.map(function (l) { return l.id === label.id ? { id: l.id, name: newName, color: l.color } : l; }),
          marks: state.marks,
        };
      }).then(render);
    });
    remove.addEventListener('click', function () {
      if (row.querySelector('.confirm') !== null) {
        return;
      }
      const confirm = document.createElement('div');
      confirm.className = 'confirm';
      const question = document.createElement('p');
      question.textContent = used > 0
        ? message('optionsDeleteConfirmUsed', [label.name, String(used)])
        : message('optionsDeleteConfirm', [label.name]);
      const yes = document.createElement('button');
      yes.type = 'button';
      yes.className = 'danger';
      yes.textContent = message('optionsYesDelete');
      const no = document.createElement('button');
      no.type = 'button';
      no.textContent = message('optionsCancel');
      yes.addEventListener('click', function () {
        save(function (state) {
          if (state.labels.length <= 1) {
            return state;
          }
          return {
            labels: state.labels.filter(function (l) { return l.id !== label.id; }),
            marks: state.marks.filter(function (m) { return m.labelId !== label.id; }),
          };
        }).then(render);
      });
      no.addEventListener('click', function () {
        confirm.remove();
        remove.focus();
      });
      confirm.append(question, yes, no);
      row.appendChild(confirm);
      no.focus();
    });

    row.append(color, name, preview, remove, error);
    element.labels.appendChild(row);
  }
  element.buttonAdd.disabled = shown.labels.length >= MAX_LABELS;
  element.labelsNote.hidden = shown.labels.length < MAX_LABELS;
  element.labelsNote.textContent = message('optionsMaxLabels', [String(MAX_LABELS)]);
}

function renderSites() {
  element.sites.replaceChildren();
  element.sitesEmpty.hidden = shown.marks.length > 0;
  for (const mark of shown.marks) {
    const row = document.createElement('li');
    const host = document.createElement('span');
    host.className = 'site-host';
    host.textContent = mark.host;
    const select = document.createElement('select');
    select.setAttribute('aria-label', message('optionsSiteLabel', [mark.host]));
    for (const label of shown.labels) {
      const option = document.createElement('option');
      option.value = label.id;
      option.textContent = label.name;
      option.selected = label.id === mark.labelId;
      select.appendChild(option);
    }
    select.addEventListener('change', function () {
      const labelId = select.value;
      save(function (state) {
        if (state.labels.some(function (l) { return l.id === labelId; }) === false) {
          return state;
        }
        return {
          labels: state.labels,
          marks: state.marks.map(function (m) { return m.host === mark.host ? { host: m.host, labelId: labelId } : m; }),
        };
      }).then(render);
    });
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = message('optionsRemoveSite');
    remove.addEventListener('click', function () {
      save(function (state) {
        return { labels: state.labels, marks: state.marks.filter(function (m) { return m.host !== mark.host; }) };
      }).then(render);
    });
    row.append(host, select, remove);
    element.sites.appendChild(row);
  }
}

function render() {
  renderLabels();
  renderSites();
}

element.buttonAdd.addEventListener('click', function () {
  let newId = null;
  save(function (state) {
    if (state.labels.length >= MAX_LABELS) {
      return state;
    }
    newId = nextLabelId(state.labels);
    const label = { id: newId, name: message('optionsNewLabelName'), color: nextColor(state.labels) };
    return { labels: state.labels.concat([label]), marks: state.marks };
  }).then(function () {
    render();
    const inputs = element.labels.querySelectorAll('input[type="text"]');
    if (newId !== null && inputs.length > 0) {
      const last = inputs[inputs.length - 1];
      last.focus();
      last.select();
    }
  });
});

// Another page (the popup) changed the data: show it, unless it is what this page just saved.
chrome.storage.onChanged.addListener(function (changes, area) {
  if (area !== 'local') {
    return;
  }
  readStored().then(function (state) {
    if (JSON.stringify(state) !== JSON.stringify(shown)) {
      shown = state;
      render();
    }
  });
});

readStored().then(function (state) {
  shown = state;
  render();
});
