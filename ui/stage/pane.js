import { el, iconButton } from '../lib/dom.js';
import { openMenu } from '../menus/menu.js';
import { hiddenMenu, paneMenu } from '../menus/paneMenu.js';
import { current, selectPane } from '../spaces/selection.js';
import { layout } from '../spaces/store.js';
import { focusPaneBody, paneBody } from './paneTypes.js';

function hiddenCount(pane) {
  const hidden = layout.hidden[pane.id];
  if (!hidden) return null;
  const button = iconButton(`+${hidden.length}`, 'Hidden terminals started from here',
    (event) => openMenu(event, hiddenMenu(pane.id, hidden)));
  button.classList.add('hidden-count');
  return button;
}

export function paneView(pane) {
  const view = el('section', { className: 'pane', tabIndex: 0 }, paneBody(pane), hiddenCount(pane));
  view.dataset.key = `pane:${pane.id}`;
  view.addEventListener('focusin', ({ target }) => {
    if (current().pane?.id !== pane.id) selectPane(pane.id);
    if (target === view) focusPaneBody(pane);
  });
  view.oncontextmenu = (event) => {
    view.focus();
    openMenu(event, paneMenu(current().space, pane));
  };
  return view;
}
