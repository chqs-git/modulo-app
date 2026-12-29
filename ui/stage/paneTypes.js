import { el } from '../lib/dom.js';
import { htmlTitle, htmlView } from '../html/views.js';
import { agentIcon } from '../spaces/icons.js';
import { givenIcon, terminalStatus, terminalTitle } from '../terminals/model.js';
import { terminalView } from '../terminals/views.js';
import { webTitle, webView } from '../web/views.js';

const types = new Map([
  ['terminal', {
    agentIcon: ({ options }) => agentIcon(givenIcon(options.terminal)),
    status: ({ options }) => terminalStatus(options.terminal),
    title: ({ options }) => terminalTitle(options.terminal),
    body: (pane) => terminalView(pane).element,
    focus: (pane) => terminalView(pane).focus(),
  }],
  ['web', {
    title: webTitle,
    body: (pane) => webView(pane).element,
    focus: (pane) => webView(pane).focus(),
  }],
  ['html', {
    title: htmlTitle,
    body: (pane) => htmlView(pane).slot,
    focus: (pane) => htmlView(pane).focus(),
  }],
]);

const unknown = {
  agentIcon: () => 'unknown',
  title: ({ type }) => type,
  body: ({ type }) => el('div', { className: 'placeholder', textContent: `Nothing here can show a “${type}” pane yet` }),
};

const typeOf = (pane) => types.get(pane.type) ?? unknown;

export const paneTitle = (pane) => typeOf(pane).title(pane);
export const paneAgentIcon = (pane) => typeOf(pane).agentIcon(pane);
export const paneStatus = (pane) => typeOf(pane).status?.(pane) ?? null;
export const paneBody = (pane) => typeOf(pane).body(pane);
export const focusPaneBody = (pane) => typeOf(pane).focus?.(pane);
