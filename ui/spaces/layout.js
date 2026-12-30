import { baseName, isRemote, terminalFolder } from '../terminals/model.js';
import { paneTitle } from '../stage/paneTypes.js';

export const panesIn = (node) => (node.children ? node.children.flatMap((child) => panesIn(child.node)) : [node]);

export const panesOfSpace = (space) => space.tabs.flatMap((tab) => panesIn(tab.layout));

export const paneIds = (panes) => panes.map((pane) => pane.id);

export const firstTerminal = (space) => panesOfSpace(space).find(({ type }) => type === 'terminal')?.options.terminal;

export function spaceFolder(space) {
  const terminal = firstTerminal(space);
  return (terminal && terminalFolder(terminal)) || space.folder;
}

export const isOnThisMachine = (space) => !isRemote(firstTerminal(space) ?? '');

export const spaceName = (space) => space.name || baseName(space.folder || spaceFolder(space)) || 'New space';

export const tabName = (tab) => tab.name || paneTitle(panesIn(tab.layout)[0]);
