import { el, iconButton } from '../lib/dom.js';
import { openMenu } from '../menus/menu.js';
import { renameSpace, spaceMenu } from '../menus/spaceMenu.js';
import { spacesMenu } from '../menus/spacesMenu.js';
import { spaceBranch } from '../spaces/branches.js';
import { spaceDetail } from '../spaces/detail.js';
import { spaceIcon } from '../spaces/icons.js';
import { panesOfSpace, spaceFolder, spaceName } from '../spaces/layout.js';
import { openSpace } from '../spaces/selection.js';
import { mostUrgent, statusName } from '../spaces/status.js';
import { layout } from '../spaces/store.js';
import { paneStatus } from '../stage/paneTypes.js';
import { baseName } from '../terminals/model.js';
import { entry, heading, list } from './entry.js';

function statusDot(space) {
  const state = mostUrgent(panesOfSpace(space).map((pane) => paneStatus(pane)?.state));
  if (state === 'idle') return null;
  const dot = el('span', { className: `dot ${state}`, title: statusName(state) });
  dot.role = 'img';
  dot.ariaLabel = statusName(state);
  return dot;
}

function spaceItem(space, selected) {
  const menu = (event) => openMenu(event, spaceMenu(space));
  const name = spaceName(space);
  const detail = spaceDetail({ name, folder: baseName(spaceFolder(space)), branch: spaceBranch(space) });
  const button = entry(`space:${space.id}`, { iconName: spaceIcon(space), name, detail }, {
    title: [name, detail].filter(Boolean).join('\n'),
    onclick: () => openSpace(space.id),
    ondblclick: () => renameSpace(space),
  }, statusDot(space));
  button.ariaCurrent = selected;
  const more = iconButton('⋯', 'Space menu', menu);
  more.dataset.key = `menu:${space.id}`;
  return el('li', { className: `item ${selected ? 'selected' : ''}`, oncontextmenu: menu }, button, more);
}

export const spacesSection = (selected) => [
  heading('Spaces', iconButton('⋯', 'Spaces menu', (event) => openMenu(event, spacesMenu()))),
  list(layout.spaces.map((space) => spaceItem(space, space === selected))),
];
