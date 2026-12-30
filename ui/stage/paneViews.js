import { showAlert } from '../lib/alert.js';
import { attempt } from '../lib/attempt.js';
import { isObject } from '../lib/check.js';
import { el } from '../lib/dom.js';
import { redraw } from '../lib/redraw.js';
import { savePaneOptions } from '../spaces/store.js';
import { shownTypeOf } from './paneTypes.js';
import { placeholder } from './standIn.js';

const open = new Map();

// herdr-core gives keys back in an order of its own.
const inOrder = (key, value) => (isObject(value) ? Object.fromEntries(Object.entries(value).sort()) : value);
const isSame = (one, other) => JSON.stringify(one, inOrder) === JSON.stringify(other, inOrder);

// A view can still save while its pane is being closed.
function failedToSave(error) {
  if (error.kind !== 'not_found') showAlert(error);
}

function openView({ id, type, options: saved }, definition, saves = { waiting: 0 }) {
  const element = el('div', { className: 'pane-body' });
  const options = saved ?? {};
  const shown = { type, definition, element, view: {}, known: { ...options }, saves };
  async function save(changes) {
    Object.assign(shown.known, changes);
    saves.waiting += 1;
    await savePaneOptions(id, changes, failedToSave);
    saves.waiting -= 1;
    redraw();
  }
  shown.view = attempt(definition, () => definition.open({ id, options, element, save }), (message) => {
    element.replaceChildren(placeholder(message));
  }) ?? {};
  return shown;
}

// A view lives as long as its pane, on screen or not. When a plugin comes, goes or reloads, a new one takes its place.
function shownView(pane) {
  const definition = shownTypeOf(pane);
  const shown = open.get(pane.id);
  if (shown?.definition === definition) return shown;
  // Until its saves are done, the old view knows more than the layout.
  const isBehind = shown?.type === pane.type && shown.saves.waiting > 0;
  const next = isBehind ? openView({ ...pane, options: shown.known }, definition, shown.saves) : openView(pane, definition);
  open.set(pane.id, next);
  shown?.element.replaceWith(next.element);
  return next;
}

export const paneBody = (pane) => shownView(pane).element;

export function openViewOf(type, id) {
  const shown = open.get(id);
  return shown?.type === type ? shown.view : undefined;
}

export const openViewsOf = (type) => [...open].filter(([, shown]) => shown.type === type).map(([id, { view }]) => ({ id, view }));

// Only about changes from outside, as with `modulo pane update`. Until its own saves are done, the layout is behind.
export function updateViews(panes) {
  for (const pane of panes.filter(({ id }) => open.has(id))) {
    const shown = shownView(pane);
    const options = pane.options ?? {};
    if (shown.saves.waiting || isSame(shown.known, options)) continue;
    shown.known = { ...options };
    attempt(shown.definition, () => shown.view.update?.(options));
  }
}

export function focusPaneBody({ id }) {
  const shown = open.get(id);
  if (shown) attempt(shown.definition, () => shown.view.focus?.());
}

// Whether the pane takes dropped files.
export function dropOnPaneBody(id, paths) {
  const shown = open.get(id);
  if (!shown?.view.drop) return false;
  attempt(shown.definition, () => shown.view.drop(paths));
  return true;
}

export function restyleViews() {
  for (const { definition, view } of open.values()) attempt(definition, () => view.restyle?.());
}

export function closeViewsExcept(paneIds) {
  for (const [id, { definition, view }] of open) {
    if (paneIds.has(id)) continue;
    open.delete(id);
    attempt(definition, () => view.close?.());
  }
}
