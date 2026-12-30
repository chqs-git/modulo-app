import { attempt } from '../lib/attempt.js';
import { check } from '../lib/check.js';
import { agentIcon } from '../spaces/icons.js';
import { standIn } from './standIn.js';

const types = new Map();
const standIns = new Map();

export const paneTypeOf = (pane) => types.get(pane.type);

export const splittableTypes = () => [...types.values()].filter(({ split }) => split);

export function registerPaneType(definition) {
  const { type, title, open, split } = definition;
  check(!types.has(type), `there is already a pane type “${type}”`);
  check(typeof type === 'string' && type, 'a pane type needs a “type”');
  check(typeof title === 'function' && typeof open === 'function', `the pane type “${type}” needs the functions “title” and “open”`);
  check(split === undefined || (typeof split?.label === 'string' && split.label), `the “split” of the pane type “${type}” needs a “label”`);
  types.set(type, definition);
  standIns.delete(type);
}

export const removePaneType = (type) => types.delete(type);

// What its panes say while nothing can show them.
export function explainMissing(type, reason) {
  if (!types.has(type)) standIns.set(type, standIn(type, reason));
}

// The same object until the type is added or removed, which is how an open view notices.
export function shownTypeOf({ type }) {
  if (types.has(type)) return types.get(type);
  if (!standIns.has(type)) standIns.set(type, standIn(type, `Nothing here can show a “${type}” pane yet`));
  return standIns.get(type);
}

function ask(pane, question, whenFailed) {
  const definition = shownTypeOf(pane);
  return attempt(definition, () => question(definition), whenFailed);
}

export const paneTitle = (pane) => ask(pane, (type) => String(type.title(pane)), () => pane.type);
export const paneAgentIcon = (pane) => agentIcon(ask(pane, (type) => type.icon?.(pane)));
export const paneStatus = (pane) => ask(pane, (type) => type.status?.(pane)) ?? null;
