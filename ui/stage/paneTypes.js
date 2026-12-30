import { attempt } from '../lib/attempt.js';
import { agentIcon } from '../spaces/icons.js';

const types = new Map();

const unknown = { title: ({ type }) => type };

export const paneTypeOf = (pane) => types.get(pane.type);

export function registerPaneType(definition) {
  const { type } = definition;
  if (types.has(type)) throw new Error(`there is already a pane type “${type}”`);
  types.set(type, definition);
}

const typeOrUnknown = (pane) => paneTypeOf(pane) ?? unknown;

export const paneTitle = (pane) => attempt(pane.type, () => typeOrUnknown(pane).title(pane), () => pane.type);
export const paneAgentIcon = (pane) => agentIcon(attempt(pane.type, () => typeOrUnknown(pane).icon?.(pane)));
export const paneStatus = (pane) => attempt(pane.type, () => typeOrUnknown(pane).status?.(pane)) ?? null;
