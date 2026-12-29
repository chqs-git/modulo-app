import { panesOfSpace } from '../spaces/layout.js';
import { layout } from '../spaces/store.js';
import { createHtmlView } from './view.js';

const views = new Map();

export const openHtmlView = (id) => views.get(id);

export function htmlView({ id }) {
  if (!views.has(id)) views.set(id, createHtmlView(id));
  return views.get(id);
}

export const htmlTitle = ({ id }) => views.get(id)?.title || 'HTML page';

// Found by its pane, since `elementFromPoint` looks through an inert frame.
export function frameAt({ left, top }) {
  const under = document.elementsFromPoint(left, top);
  return [...views.values()].find(({ slot }) => under.includes(slot))?.frame;
}

export const findHtmlView = (source) => [...views].find(([, { frame }]) => frame.contentWindow === source);

// Every page runs from the start, also in a tab nobody looked at, so commands can read it.
export function syncHtmlPanes() {
  const panes = layout.spaces.flatMap(panesOfSpace).filter(({ type }) => type === 'html');
  for (const pane of panes) htmlView(pane).place();
  const kept = new Set(panes.map(({ id }) => id));
  for (const [id, view] of views) {
    if (kept.has(id)) continue;
    view.close();
    views.delete(id);
  }
}

export function reloadHtmlPanes() {
  for (const view of views.values()) view.load();
}

export function restyleHtmlPanes() {
  for (const view of views.values()) view.restyle();
}
