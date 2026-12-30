import { closeAndFocus, movePane, movePaneToNewTab, openBeside } from '../spaces/actions.js';
import { panesIn, panesOfSpace } from '../spaces/layout.js';
import { paneTitle } from '../stage/paneTypes.js';
import { givenName, renameTerminal, terminalTitle } from '../terminals/model.js';
import { closeItem } from './closeItem.js';
import { editText } from './rename.js';
import { splitBar } from './splitBar.js';
import { moveToSpaceItem } from './tabMenu.js';

const SIDES = ['left', 'right', 'up', 'down'];

// `choice` is what a side does: an `act`, or the `items` to show next.
const sideGrid = (verb, choice) => ({ grid: SIDES.map((side) => ({ label: `${verb} ${side}`, icon: side, ...choice(side) })) });

export function renamePane({ options: { terminal } }, key) {
  editText(key, givenName(terminal), 'Name', (name) => renameTerminal(terminal, name));
}

const renameItem = (pane) => pane.type === 'terminal' && { label: 'Rename', act: () => renamePane(pane, 'title') };

function moveItem(space, tab, pane) {
  const others = panesOfSpace(space).filter(({ id }) => id !== pane.id);
  const isAlone = panesIn(tab.layout).length === 1;
  return others.length > 0 && {
    label: 'Move pane…',
    items: [
      !isAlone && { label: 'To a new tab', act: () => movePaneToNewTab(pane.id, space.id) },
      ...others.map((other) => ({
        label: `Beside ${paneTitle(other)}…`,
        items: [sideGrid('Move', (side) => ({ act: () => movePane(pane.id, other.id, side) }))],
      })),
    ],
  };
}

export const closePaneItem = (pane) => closeItem('Close pane', [pane], () => closeAndFocus('close_pane', { pane: pane.id }));

export function paneMenu(space, pane) {
  const tab = space.tabs.find(({ layout }) => panesIn(layout).some(({ id }) => id === pane.id));
  return [
    sideGrid('Split', (side) => ({ items: [splitBar(space, pane, side)] })),
    renameItem(pane),
    moveItem(space, tab, pane),
    moveToSpaceItem(space, tab),
    closePaneItem(pane),
  ];
}

export const hiddenMenu = (parent, addresses) => addresses.map((address) => ({
  label: `Show ${terminalTitle(address)}`,
  act: () => openBeside(parent, 'right', address),
}));
