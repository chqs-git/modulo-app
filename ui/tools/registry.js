import { check } from '../lib/check.js';
import { registerPaneType, removePaneType } from '../stage/paneTypes.js';

const SCOPES = ['space', 'global'];

const SAVED = 'modulo.tool-origins';

const tools = new Map();
// By type, and saved: a plugin that no longer loads can have left tools that are still open.
const origins = JSON.parse(localStorage.getItem(SAVED) ?? '{}');

const isText = (value) => typeof value === 'string' && value !== '';

const paneTypeOf = (type) => `tool:${type}`;

export const isPaneOf = ({ pane }, type) => pane.type === paneTypeOf(type);

export const originOf = (tool) => Object.entries(origins).find(([type]) => isPaneOf(tool, type))?.[1];

export const toolOf = (type) => tools.get(type);

export const toolsFor = (space) => [...tools.values()].filter(({ scope }) => scope === 'global' || space);

// The panel shows a tool as a pane, of a type that no plugin can take for its own panes.
export function registerTool({ type, title, icon, scope = 'space', keep = false, options, open }, plugin) {
  check(isText(type) && isText(title), 'a tool needs a “type” and a “title”');
  check(!tools.has(type), `there is already a tool “${type}”`);
  check(typeof open === 'function', `the tool “${type}” needs the function “open”`);
  check(SCOPES.includes(scope), `the “scope” of the tool “${type}” must be one of: ${SCOPES.join(', ')}`);
  const paneType = { type: paneTypeOf(type), title: () => title, open };
  registerPaneType(paneType);
  tools.set(type, { type, title, icon, scope, keep, options, paneType });
  origins[type] = { plugin, isKept: keep };
  localStorage.setItem(SAVED, JSON.stringify(origins));
  return paneType;
}

export function removeTool(type) {
  removePaneType(tools.get(type).paneType.type);
  tools.delete(type);
}
