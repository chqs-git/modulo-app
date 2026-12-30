import { redraw } from '../lib/redraw.js';
import { isRemote, terminalFolder } from '../terminals/model.js';
import { firstTerminal, panesIn } from './layout.js';
import { layout } from './store.js';

const SAVED = 'modulo.selection';

const selection = { space: null, tabs: {}, panes: {}, ...JSON.parse(localStorage.getItem(SAVED) ?? '{}') };

const byIdOrFirst = (items, id) => items.find((item) => item.id === id) ?? items[0];

export function current() {
  const space = byIdOrFirst(layout.spaces, selection.space);
  const tab = space && byIdOrFirst(space.tabs, selection.tabs[space.id]);
  const pane = tab && byIdOrFirst(panesIn(tab.layout), selection.panes[tab.id]);
  return { space, tab, pane };
}

// `null` when it is on another machine or not known.
export function currentFolder() {
  const { space, pane } = current();
  if (!space) return null;
  const terminal = pane?.type === 'terminal' ? pane.options.terminal : firstTerminal(space);
  if (!terminal) return space.folder || null;
  return isRemote(terminal) ? null : terminalFolder(terminal) || space.folder || null;
}

function save() {
  localStorage.setItem(SAVED, JSON.stringify(selection));
}

export function selectSpace(id) {
  selection.space = id;
  save();
  redraw();
}

export function focusCurrentPane() {
  const { pane } = current();
  if (pane) redraw(`pane:${pane.id}`);
}

export function openSpace(id) {
  selectSpace(id);
  focusCurrentPane();
}

export function selectTab(space, tab) {
  selection.tabs[space.id] = tab.id;
  selectSpace(space.id);
}

export function openTab(space, tab) {
  selectTab(space, tab);
  focusCurrentPane();
}

// Without giving it the focus.
export function showPane(id) {
  for (const space of layout.spaces) {
    const tab = space.tabs.find((candidate) => panesIn(candidate.layout).some((pane) => pane.id === id));
    if (!tab) continue;
    selection.panes[tab.id] = id;
    selectTab(space, tab);
  }
}

export function selectPane(id) {
  showPane(id);
  redraw(`pane:${id}`);
}
