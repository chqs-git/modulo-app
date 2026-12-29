import { el } from '../lib/dom.js';
import { terminalTitle } from '../terminals/model.js';
import { terminalView } from '../terminals/views.js';

const types = new Map([
  ['terminal', {
    title: ({ options }) => terminalTitle(options.terminal),
    body: (pane) => terminalView(pane).element,
    focus: (pane) => terminalView(pane).focus(),
  }],
]);

const unknown = {
  title: ({ type }) => type,
  body: ({ type }) => el('div', { className: 'placeholder', textContent: `Nothing here can show a “${type}” pane yet` }),
};

const typeOf = (pane) => types.get(pane.type) ?? unknown;

export const paneTitle = (pane) => typeOf(pane).title(pane);
export const paneBody = (pane) => typeOf(pane).body(pane);
export const focusPaneBody = (pane) => typeOf(pane).focus?.(pane);
