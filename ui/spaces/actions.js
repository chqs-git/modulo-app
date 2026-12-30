import { showAlert } from '../lib/alert.js';
import { startTerminal } from '../terminals/model.js';
import { panesOfSpace } from './layout.js';
import { current, focusCurrentPane, selectPane, selectSpace } from './selection.js';
import { edit, layout, savePaneOptions } from './store.js';

const terminalPane = (address) => ({ type: 'terminal', options: { terminal: address } });

async function editAndSelect(action, fields) {
  const pane = await edit(action, fields);
  if (pane) selectPane(pane);
  return pane;
}

async function withNewTerminal(space, place) {
  try {
    await place(await startTerminal(space.folder));
  } catch (error) {
    showAlert(error);
  }
}

async function createSpace() {
  const id = await edit('create_space');
  if (id) selectSpace(id);
  return id;
}

export const openInTab = (space, address) => editAndSelect('create_tab', { space: space.id, pane: terminalPane(address) });

export const openBeside = (target, side, address) => editAndSelect('split_pane', { target, side, pane: terminalPane(address) });

export const newTab = (space) => withNewTerminal(space, (address) => openInTab(space, address));

export const splitPane = (space, target, side) => withNewTerminal(space, (address) => openBeside(target, side, address));

export async function newSpace() {
  const id = await createSpace();
  if (id) await newTab({ id, folder: '' });
}

export async function placeUnplaced(space, address) {
  const id = space?.id ?? await createSpace();
  if (id) await openInTab({ id }, address);
}

const webPane = (url) => ({ type: 'web', options: { url } });

export const turnIntoWebPane = (pane) => editAndSelect('replace_pane', { pane, with: webPane('') });

// `place` is a side of the pane that is shown, or `tab`.
export async function openPane(pane, place = 'right', { space, pane: target } = current()) {
  if (target && place !== 'tab') return editAndSelect('split_pane', { target: target.id, side: place, pane });
  const id = space?.id ?? await createSpace();
  return id && editAndSelect('create_tab', { space: id, pane });
}

export const openWebPage = (shown, url = '') => openPane(webPane(url), 'right', shown);

// A web pane saves every address it moves to, so `sent` is what tells it to open one.
export function updatePane(id, options) {
  const pane = layout.spaces.flatMap(panesOfSpace).find((candidate) => candidate.id === id);
  const isAddress = pane?.type === 'web' && options.url !== undefined;
  return savePaneOptions(id, isAddress ? { ...options, sent: { url: options.url, at: Date.now() } } : options);
}

export async function closeAndFocus(action, fields) {
  await edit(action, fields);
  focusCurrentPane();
}

export async function movePane(pane, target, side) {
  await edit('move_pane', { pane, target, side });
  selectPane(pane);
}

export async function movePaneToNewTab(pane, space) {
  await edit('move_pane_to_new_tab', { pane, space });
  selectPane(pane);
}
