import { $, el, iconButton } from '../lib/dom.js';
import { openMenu } from '../menus/menu.js';
import { paneMenu } from '../menus/paneMenu.js';
import { newSpace, newTab } from '../spaces/actions.js';
import { paneIds, panesIn, panesOfSpace } from '../spaces/layout.js';
import { current } from '../spaces/selection.js';
import { layout } from '../spaces/store.js';
import { divider } from './divider.js';
import { paneView } from './pane.js';
import { paneTitle, paneTypeOf } from './paneTypes.js';
import { closeViewsExcept, updateViews } from './paneViews.js';
import { tabStrip } from './tabs.js';

let shownTab = null;
let shownBody = { element: null, drawnFrom: null };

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

// Open views are told about new options, and stay where they are.
const withoutOptions = (key, value) => (key === 'options' ? undefined : value);

// Moving a terminal in the page drops its focus and selection, so an unchanged body stays where it is.
function body(shown) {
  const { space, tab } = shown;
  const panes = tab ? panesIn(tab.layout) : [];
  const hidden = panes.map(({ id }) => layout.hidden[id]);
  const isKnown = panes.map((pane) => Boolean(paneTypeOf(pane)));
  const drawnFrom = JSON.stringify([space?.id, tab, hidden, isKnown], withoutOptions);
  if (!tab || drawnFrom !== shownBody.drawnFrom) shownBody = { element: content(shown), drawnFrom };
  return shownBody.element;
}

function replaceStage(bars, element) {
  const stage = $('#stage');
  if (element.parentElement !== stage) {
    stage.replaceChildren(...bars, element);
    return;
  }
  while (stage.firstChild !== element) stage.firstChild.remove();
  element.before(...bars);
}

function labelPanes(tab) {
  for (const pane of panesIn(tab.layout)) $(`[data-key="pane:${CSS.escape(pane.id)}"]`).ariaLabel = paneTitle(pane);
}

export function drawStage() {
  const shown = current();
  const { space, tab, pane } = shown;
  const scrolled = $('.tabs')?.scrollLeft ?? 0;
  const bars = [header(space, pane), space?.tabs.length > 1 && tabStrip(space, tab)].filter(Boolean);
  replaceStage(bars, body(shown));
  if (tab) labelPanes(tab);
  const panes = layout.spaces.flatMap(panesOfSpace);
  updateViews(panes);
  closeViewsExcept(new Set(paneIds(panes)));
  const strip = $('.tabs');
  if (strip) strip.scrollLeft = scrolled;
  if (tab?.id !== shownTab) $('.tab.selected')?.scrollIntoView({ inline: 'nearest' });
  shownTab = tab?.id;
}
