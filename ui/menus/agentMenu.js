import { redraw } from '../lib/redraw.js';
import { changeTerminalIcon } from '../terminals/model.js';
import { iconItem } from './iconItem.js';
import { renamePane } from './paneMenu.js';

export const renameAgent = (pane) => renamePane(pane, `agent:${pane.id}`);

async function changeIcon({ options }, icon) {
  await changeTerminalIcon(options.terminal, icon);
  redraw();
}

export const agentMenu = (pane) => [
  { label: 'Rename', act: () => renameAgent(pane) },
  iconItem((icon) => changeIcon(pane, icon)),
];
