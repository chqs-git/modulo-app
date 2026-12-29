import { $, el, iconButton } from '../lib/dom.js';
import { openMenu } from '../menus/menu.js';
import { renameSpace, spaceMenu } from '../menus/spaceMenu.js';
import { newSpace, placeUnplaced } from '../spaces/actions.js';
import { spaceName } from '../spaces/layout.js';
import { current, selectSpace } from '../spaces/selection.js';
import { layout } from '../spaces/store.js';
import { baseName, terminalFolder, terminalTitle } from '../terminals/model.js';

function entry(key, { icon, name, detail }, props) {
  const button = el('button', { type: 'button', className: 'entry', ...props },
    icon && el('span', { textContent: icon }),
    el('span', { className: 'name', textContent: name }),
    detail && el('span', { className: 'detail', textContent: detail }));
  button.dataset.key = key;
  return button;
}

function spaceItem(space, selected) {
  const menu = (event) => openMenu(event, spaceMenu(space));
  const button = entry(`space:${space.id}`, { icon: space.icon, name: spaceName(space) }, {
    onclick: () => selectSpace(space.id),
    ondblclick: () => renameSpace(space),
  });
  button.ariaCurrent = selected;
  return el('li', { className: `item ${selected ? 'selected' : ''}`, oncontextmenu: menu },
    button, iconButton('⋯', 'Space menu', menu));
}

function unplacedItem(address) {
  const name = terminalTitle(address);
  const folder = baseName(terminalFolder(address));
  const shown = { name, detail: name.endsWith(folder) ? '' : folder };
  const button = entry(`unplaced:${address}`, shown, {
    title: 'Open in this space',
    onclick: () => placeUnplaced(current().space, address),
  });
  return el('li', { className: 'item' }, button);
}

const heading = (text, ...tools) => el('h2', { className: 'heading' }, text, ...tools);

export function drawSidebar() {
  const { space: selected } = current();
  const sections = [
    heading('Spaces', iconButton('+', 'New space', newSpace)),
    el('ul', {}, ...layout.spaces.map((space) => spaceItem(space, space === selected))),
  ];
  if (layout.unplaced.length) {
    sections.push(heading('Unplaced'), el('ul', {}, ...layout.unplaced.map(unplacedItem)));
  }
  const list = $('#spaces');
  const scrolled = list.scrollTop;
  list.replaceChildren(...sections);
  list.scrollTop = scrolled;
}
