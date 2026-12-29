import { showAlert } from '../lib/alert.js';
import { herdr, homeDir } from '../lib/tauri.js';

const terminals = new Map();
let connected = false;

export const isConnected = () => connected;

// Shells title themselves `user@host:folder`, which says the same thing for every terminal.
const USER_AND_HOST = /^[^\s@]+@[^\s:]+:\s*(?=.)/;

export const terminalAt = (address) => terminals.get(address);

export function replaceTerminals(list) {
  connected = true;
  terminals.clear();
  for (const terminal of list) terminals.set(terminal.address, terminal);
}

export function loseTerminals() {
  connected = false;
}

export function applyTerminalEvent({ type, terminal: address, data }) {
  if (type === 'created') terminals.set(address, data);
  else if (type === 'removed') terminals.delete(address);
  else if (type === 'foreground' && terminals.has(address)) terminals.get(address).foreground = data;
  else if (terminals.has(address)) Object.assign(terminals.get(address), data);
}

const NAME_LABEL = 'modulo.name';
const ICON_LABEL = 'modulo.icon';

const labelOf = (address, label) => terminals.get(address)?.labels[label] ?? '';

export const givenName = (address) => labelOf(address, NAME_LABEL);
export const givenIcon = (address) => labelOf(address, ICON_LABEL);

async function setLabel(address, label, value) {
  try {
    const { labels } = await herdr('terminal.label', { terminal: address, labels: { [label]: value } });
    if (terminals.has(address)) terminals.get(address).labels = labels;
  } catch (error) {
    showAlert(error);
  }
}

export const renameTerminal = (address, name) => setLabel(address, NAME_LABEL, name);
export const changeTerminalIcon = (address, icon) => setLabel(address, ICON_LABEL, icon);

export function terminalTitle(address) {
  const terminal = terminals.get(address);
  if (!terminal) return address;
  return givenName(address) || terminal.title.replace(USER_AND_HOST, '') || terminal.name || terminal.foreground?.name || baseName(terminal.argv[0]);
}

export const isLive = (terminal) => terminal?.finished_ms === null;

// Attaching starts a stopped herdr-core, which only the user may ask for.
export const canAttach = (address) => connected && isLive(terminals.get(address));

// Another machine names a parent without itself: the parent of `vps/t2` is `t1`, not `vps/t1`.
function parentAddress({ address, parent }) {
  const machine = address.slice(0, address.lastIndexOf('/') + 1);
  return parent && !parent.includes('/') ? machine + parent : parent;
}

export function endingWith(addresses) {
  const ending = new Set(addresses.filter((address) => isLive(terminals.get(address))));
  // A set also visits what is added on the way.
  for (const parent of ending) {
    for (const terminal of terminals.values()) {
      if (isLive(terminal) && terminal.die_with_parent && parentAddress(terminal) === parent) ending.add(terminal.address);
    }
  }
  return ending;
}

export function terminalFolder(address) {
  const terminal = terminals.get(address);
  return terminal?.foreground?.cwd ?? terminal?.cwd ?? '';
}

export const isRemote = (address) => address.includes('/');

export function terminalStatus(address) {
  const terminal = terminals.get(address);
  return terminal?.status ? { state: terminal.status.state, since: terminal.status_ms } : null;
}

export const baseName = (path) => path.split('/').filter(Boolean).pop() ?? path;

// Starts a shell with no parent, or it would end with the terminal modulo was launched from.
export async function startTerminal(folder) {
  const cwd = folder || await homeDir();
  const terminal = await herdr('terminal.run', { cwd, no_parent: true });
  // Its first events may have arrived before this answer, and are newer.
  if (!terminals.has(terminal.address)) terminals.set(terminal.address, terminal);
  return terminal.address;
}
