import { showAlert } from '../lib/alert.js';
import { startTerminal } from '../terminals/model.js';
import { focusCurrentPane, selectPane, selectSpace } from './selection.js';
import { edit } from './store.js';

const terminalPane = (address) => ({ type: 'terminal', options: { terminal: address } });

async function editAndSelect(action, fields) {
  const pane = await edit(action, fields);
  if (pane) selectPane(pane);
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

export async function openWebPage({ space, pane }, url = '') {
  const page = webPane(url);
  if (pane) return editAndSelect('split_pane', { target: pane.id, side: 'right', pane: page });
  const id = space?.id ?? await createSpace();
  return id && editAndSelect('create_tab', { space: id, pane: page });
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
