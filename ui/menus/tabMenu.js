import { paneIds, panesIn, spaceName } from '../spaces/layout.js';
import { selectTab } from '../spaces/selection.js';
import { edit, layout } from '../spaces/store.js';
import { closeItem } from './closeItem.js';
import { editText } from './rename.js';

export function renameTab(tab) {
  editText(`tab:${tab.id}`, tab.name, 'Name', (name) => edit('rename_tab', { tab: tab.id, name }));
}

async function moveTab(tab, space, index) {
  await edit('move_tab', { tab: tab.id, space: space.id, index });
  selectTab(space, tab);
}

export function moveToSpaceItem(space, tab) {
  const others = layout.spaces.filter(({ id }) => id !== space.id);
  return others.length > 0 && {
    label: 'Move tab to space…',
    items: others.map((other) => ({ label: spaceName(other), act: () => moveTab(tab, other, other.tabs.length) })),
  };
}

export function tabMenu(space, tab) {
  const panes = panesIn(tab.layout);
  const index = space.tabs.findIndex(({ id }) => id === tab.id);
  return [
    { label: 'Rename', act: () => renameTab(tab) },
    index > 0 && { label: 'Move left', act: () => moveTab(tab, space, index - 1) },
    index < space.tabs.length - 1 && { label: 'Move right', act: () => moveTab(tab, space, index + 1) },
    moveToSpaceItem(space, tab),
    closeItem('Close tab', panes, () => edit('close_tab', { tab: tab.id, panes: paneIds(panes) })),
  ];
}
