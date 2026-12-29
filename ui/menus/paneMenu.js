import { closeAndFocus, movePane, movePaneToNewTab, openBeside, splitPane, turnIntoWebPane } from '../spaces/actions.js';
import { panesIn, panesOfSpace } from '../spaces/layout.js';
import { paneTitle } from '../stage/paneTypes.js';
import { givenName, renameTerminal, terminalTitle } from '../terminals/model.js';
import { closeItem } from './closeItem.js';
import { editText } from './rename.js';
import { moveToSpaceItem } from './tabMenu.js';

const SIDES = ['left', 'right', 'up', 'down'];

const sideGrid = (verb, act) => ({ grid: SIDES.map((side) => ({ label: `${verb} ${side}`, icon: side, act: () => act(side) })) });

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
        items: [sideGrid('Move', (side) => movePane(pane.id, other.id, side))],
      })),
    ],
  };
}

export const closePaneItem = (pane) => closeItem('Close pane', [pane], () => closeAndFocus('close_pane', { pane: pane.id }));

const turnIntoWebItem = (pane) => (
  { ...closeItem('Turn into a web pane', [pane], () => turnIntoWebPane(pane.id)), tone: 'info' });

export function paneMenu(space, pane) {
  const tab = space.tabs.find(({ layout }) => panesIn(layout).some(({ id }) => id === pane.id));
  return [
    sideGrid('Split', (side) => splitPane(space, pane.id, side)),
    pane.type !== 'web' && turnIntoWebItem(pane),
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
