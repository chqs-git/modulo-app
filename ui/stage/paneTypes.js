import { el } from '../lib/dom.js';
import { terminalAt, terminalFolder, terminalTitle } from '../terminals/model.js';

function terminalBody({ options }) {
  const terminal = terminalAt(options.terminal);
  const state = terminal && terminal.finished_ms == null ? terminalFolder(options.terminal) : 'This terminal has ended';
  return el('div', { className: 'code' },
    el('div', { textContent: terminalTitle(options.terminal) }),
    el('div', { textContent: state }));
}

const types = new Map([
  ['terminal', { title: ({ options }) => terminalTitle(options.terminal), body: terminalBody }],
]);

const unknown = {
  title: ({ type }) => type,
  body: ({ type }) => el('div', { className: 'placeholder', textContent: `Nothing here can show a “${type}” pane yet` }),
};

const typeOf = (pane) => types.get(pane.type) ?? unknown;

export const paneTitle = (pane) => typeOf(pane).title(pane);
export const paneBody = (pane) => typeOf(pane).body(pane);
