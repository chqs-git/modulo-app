import { el, iconButton } from '../lib/dom.js';
import { icon } from '../lib/icon.js';
import { redraw } from '../lib/redraw.js';
import { timeSince } from '../lib/time.js';
import { agentMenu, renameAgent } from '../menus/agentMenu.js';
import { openMenu } from '../menus/menu.js';
import { panesOfSpace, spaceName } from '../spaces/layout.js';
import { selectPane } from '../spaces/selection.js';
import { statusName } from '../spaces/status.js';
import { layout } from '../spaces/store.js';
import { paneAgentIcon, paneStatus, paneTitle } from '../stage/paneTypes.js';
import { entry, heading, list } from './entry.js';

const SAVED = 'modulo.folded';

const folded = new Set(JSON.parse(localStorage.getItem(SAVED) ?? '[]'));

function toggle(id) {
  if (!folded.delete(id)) folded.add(id);
  localStorage.setItem(SAVED, JSON.stringify([...folded]));
  redraw();
}

function agentItem({ pane, status: { state, since } }) {
  // The name and icon it changes are kept on a terminal.
  const menu = pane.type === 'terminal' ? (event) => openMenu(event, agentMenu(pane)) : null;
  const name = paneTitle(pane);
  const ring = el('span', { className: `ring ${state}`, title: statusName(state) });
  ring.role = 'img';
  ring.ariaLabel = statusName(state);
  const shown = { iconName: paneAgentIcon(pane), name, detail: since ? timeSince(since) : '' };
  const button = entry(`agent:${pane.id}`, shown, {
    title: name,
    onclick: () => selectPane(pane.id),
    ondblclick: menu && (() => renameAgent(pane)),
  }, ring);
  const more = menu && iconButton('⋯', 'Agent menu', menu);
  if (more) more.dataset.key = `menu:${pane.id}`;
  return el('li', { className: 'item agent', oncontextmenu: menu }, button, more);
}

function group(space, agents) {
  const isOpen = !folded.has(space.id);
  const button = el('button', { type: 'button', className: 'entry group', onclick: () => toggle(space.id) },
    icon('chevron'), el('span', { className: 'name', textContent: spaceName(space) }));
  button.dataset.key = `group:${space.id}`;
  button.ariaExpanded = isOpen;
  return el('li', {}, el('div', { className: 'item' }, button), isOpen && list(agents.map(agentItem)));
}

export function agentsSection() {
  // Asked once, since a plugin can fail or answer differently the second time.
  const agentsIn = (space) => panesOfSpace(space).map((pane) => ({ pane, status: paneStatus(pane) })).filter(({ status }) => status);
  const groups = layout.spaces.map((space) => ({ space, agents: agentsIn(space) })).filter(({ agents }) => agents.length);
  if (!groups.length) return [];
  return [el('hr'), heading('Agents'), list(groups.map(({ space, agents }) => group(space, agents)))];
}
