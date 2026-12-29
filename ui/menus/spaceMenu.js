import { newTab } from '../spaces/actions.js';
import { paneIds, panesOfSpace } from '../spaces/layout.js';
import { edit, layout } from '../spaces/store.js';
import { closeItem } from './closeItem.js';
import { editText } from './rename.js';

function editField(space, field, label) {
  editText(`space:${space.id}`, space[field], label, (text) => edit('update_space', { space: space.id, [field]: text }));
}

export const renameSpace = (space) => editField(space, 'name', 'Name');

export function spaceMenu(space) {
  const index = layout.spaces.findIndex(({ id }) => id === space.id);
  const panes = panesOfSpace(space);
  const move = (to) => edit('move_space', { space: space.id, index: to });
  return [
    { label: 'New tab', act: () => newTab(space) },
    { label: 'Rename', act: () => renameSpace(space) },
    { label: 'Change folder', act: () => editField(space, 'folder', 'Folder for new terminals') },
    { label: 'Change icon', act: () => editField(space, 'icon', 'Icon') },
    index > 0 && { label: 'Move up', act: () => move(index - 1) },
    index < layout.spaces.length - 1 && { label: 'Move down', act: () => move(index + 1) },
    closeItem('Close space', panes, () => edit('close_space', { space: space.id, panes: paneIds(panes) })),
  ];
}
