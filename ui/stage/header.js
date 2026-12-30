import { $, el, iconButton } from '../lib/dom.js';
import { openMenu } from '../menus/menu.js';
import { paneMenu } from '../menus/paneMenu.js';
import { current } from '../spaces/selection.js';
import { toolButtons } from '../tools/buttons.js';
import { paneTitle } from './paneTypes.js';

export function drawHeader() {
  const { space, pane } = current();
  const title = pane && el('span', { className: 'title', textContent: paneTitle(pane) });
  if (title) title.dataset.key = 'title';
  const bar = el('header', { className: 'header' },
    title,
    el('div', { className: 'actions' },
      pane && iconButton('⋯', 'Pane menu', (event) => openMenu(event, paneMenu(space, pane))),
      ...toolButtons(space)));
  bar.dataset.tauriDragRegion = '';
  $('#header').replaceChildren(bar);
}
