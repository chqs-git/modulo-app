import { el, iconButton } from '../lib/dom.js';
import { openMenu } from '../menus/menu.js';
import { renameTab, tabMenu } from '../menus/tabMenu.js';
import { newTab } from '../spaces/actions.js';
import { tabName } from '../spaces/layout.js';
import { selectTab } from '../spaces/selection.js';

function tabButton(space, tab, selected) {
  const button = el('button', {
    type: 'button',
    className: `tab ${selected ? 'selected' : ''}`,
    textContent: tabName(tab),
    title: tabName(tab),
    onclick: () => selectTab(space, tab),
    ondblclick: () => renameTab(tab),
    oncontextmenu: (event) => openMenu(event, tabMenu(space, tab)),
  });
  button.dataset.key = `tab:${tab.id}`;
  button.ariaCurrent = selected;
  return button;
}

export function tabStrip(space, current) {
  return el('div', { className: 'tabs' },
    ...space.tabs.map((tab) => tabButton(space, tab, tab === current)),
    iconButton('+', 'New tab', () => newTab(space)));
}
