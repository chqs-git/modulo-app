import { baseName, terminalFolder } from '../terminals/model.js';
import { paneTitle } from '../stage/paneTypes.js';

export const panesIn = (node) => (node.children ? node.children.flatMap((child) => panesIn(child.node)) : [node]);

export const panesOfSpace = (space) => space.tabs.flatMap((tab) => panesIn(tab.layout));

export const paneIds = (panes) => panes.map((pane) => pane.id);

export function spaceName(space) {
  if (space.name) return space.name;
  const terminal = panesOfSpace(space).find((pane) => pane.type === 'terminal');
  const folder = space.folder || (terminal ? terminalFolder(terminal.options.terminal) : '');
  return folder ? baseName(folder) : 'New space';
}

export const tabName = (tab) => tab.name || paneTitle(panesIn(tab.layout)[0]);
