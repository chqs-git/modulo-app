import { newTab } from '../spaces/actions.js';
import { spaceIcons } from '../spaces/icons.js';
import { paneIds, panesOfSpace } from '../spaces/layout.js';
import { edit, layout } from '../spaces/store.js';
import { closeItem } from './closeItem.js';
import { editText } from './rename.js';

function editField(space, field, label) {
  editText(`space:${space.id}`, space[field], label, (text) => edit('update_space', { space: space.id, [field]: text }));
}

export const renameSpace = (space) => editField(space, 'name', 'Name');

export async function shiftSpace(space, by) {
  const index = layout.spaces.findIndex(({ id }) => id === space.id) + by;
  if (index >= 0 && index < layout.spaces.length) await edit('move_space', { space: space.id, index });
}

const iconItem = (space) => ({
  label: 'Change icon…',
  items: [{
    wide: true,
    grid: spaceIcons.map(({ name, file }) => ({
      label: name,
      icon: file,
      act: () => edit('update_space', { space: space.id, icon: name }),
    })),
  }],
});

export function spaceMenu(space) {
  const index = layout.spaces.findIndex(({ id }) => id === space.id);
  const panes = panesOfSpace(space);
  return [
    { label: 'New tab', act: () => newTab(space) },
    { label: 'Rename', act: () => renameSpace(space) },
    { label: 'Change folder', act: () => editField(space, 'folder', 'Folder for new terminals') },
    iconItem(space),
    index > 0 && { label: 'Move up', act: () => shiftSpace(space, -1) },
    index < layout.spaces.length - 1 && { label: 'Move down', act: () => shiftSpace(space, 1) },
    closeItem('Close space', panes, () => edit('close_space', { space: space.id, panes: paneIds(panes) })),
  ];
}
