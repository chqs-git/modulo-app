import { attempt } from '../lib/attempt.js';
import { isObject } from '../lib/check.js';
import { el } from '../lib/dom.js';
import { redraw } from '../lib/redraw.js';
import { savePaneOptions } from '../spaces/store.js';
import { paneTypeOf } from './paneTypes.js';

const open = new Map();

const placeholder = (textContent) => el('div', { className: 'placeholder', textContent });

// herdr-core gives keys back in an order of its own.
const inOrder = (key, value) => (isObject(value) ? Object.fromEntries(Object.entries(value).sort()) : value);
const isSame = (one, other) => JSON.stringify(one, inOrder) === JSON.stringify(other, inOrder);

function openView({ id, type, options: saved }, definition) {
  const element = el('div', { className: 'pane-body' });
  const options = saved ?? {};
  const shown = { type, element, view: {}, known: { ...options }, saves: 0 };
  async function save(changes) {
    Object.assign(shown.known, changes);
    shown.saves += 1;
    await savePaneOptions(id, changes);
    shown.saves -= 1;
    redraw();
  }
  shown.view = attempt(type, () => definition.open({ id, options, element, save }), (message) => {
    element.replaceChildren(placeholder(message));
  }) ?? {};
  return shown;
}

// A view lives as long as its pane, on screen or not.
export function paneBody(pane) {
  const definition = paneTypeOf(pane);
  if (!definition) return placeholder(`Nothing here can show a “${pane.type}” pane yet`);
  if (!open.has(pane.id)) open.set(pane.id, openView(pane, definition));
  return open.get(pane.id).element;
}

export function openViewOf(type, id) {
  const shown = open.get(id);
  return shown?.type === type ? shown.view : undefined;
}

export const openViewsOf = (type) => [...open].filter(([, shown]) => shown.type === type).map(([id, { view }]) => ({ id, view }));

// Only about changes from outside, as with `modulo pane update`. Until its own saves are done, the layout is behind.
export function updateViews(panes) {
  for (const { id, options: saved } of panes) {
    const shown = open.get(id);
    const options = saved ?? {};
    if (!shown || shown.saves || isSame(shown.known, options)) continue;
    shown.known = { ...options };
    attempt(shown.type, () => shown.view.update?.(options));
  }
}

export const focusPaneBody = ({ id, type }) => attempt(type, () => open.get(id)?.view.focus?.());

export function restyleViews() {
  for (const { type, view } of open.values()) attempt(type, () => view.restyle?.());
}

export function closeViewsExcept(paneIds) {
  for (const [id, { type, view }] of open) {
    if (paneIds.has(id)) continue;
    open.delete(id);
    attempt(type, () => view.close?.());
  }
}
