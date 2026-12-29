import { $, el, iconButton } from '../lib/dom.js';
import { openMenu } from '../menus/menu.js';
import { paneMenu } from '../menus/paneMenu.js';
import { newSpace, newTab } from '../spaces/actions.js';
import { current } from '../spaces/selection.js';
import { divider } from './divider.js';
import { paneView } from './pane.js';
import { paneTitle } from './paneTypes.js';
import { tabStrip } from './tabs.js';

let shownTab = null;

function header(space, pane) {
  const title = pane && el('span', { className: 'title', textContent: paneTitle(pane) });
  if (title) title.dataset.key = 'title';
  const bar = el('header', { className: 'header' },
    title,
    pane && iconButton('⋯', 'Pane menu', (event) => openMenu(event, paneMenu(space, pane))));
  bar.dataset.tauriDragRegion = '';
  return bar;
}

function nodeView(node) {
  if (!node.children) return paneView(node);
  const split = el('div', { className: `split ${node.direction}` });
  node.children.forEach((child, index) => {
    const view = nodeView(child.node);
    view.style.flex = `${child.size} 1 0`;
    if (index) split.append(divider(node, index));
    split.append(view);
  });
  return split;
}

function empty(text, label, onclick) {
  return el('div', { className: 'placeholder' }, text, el('button', { type: 'button', textContent: label, onclick }));
}

function content({ space, tab }) {
  if (!space) return empty('No spaces yet', 'New space', newSpace);
  if (!tab) return empty('This space is empty', 'New terminal', () => newTab(space));
  return el('div', { className: 'layout' }, nodeView(tab.layout));
}

export function drawStage() {
  const shown = current();
  const { space, tab, pane } = shown;
  const scrolled = $('.tabs')?.scrollLeft ?? 0;
  $('#stage').replaceChildren(...[
    header(space, pane),
    space?.tabs.length > 1 && tabStrip(space, tab),
    content(shown),
  ].filter(Boolean));
  const strip = $('.tabs');
  if (strip) strip.scrollLeft = scrolled;
  if (tab?.id !== shownTab) $('.tab.selected')?.scrollIntoView({ inline: 'nearest' });
  shownTab = tab?.id;
}
