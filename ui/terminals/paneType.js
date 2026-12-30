import { givenIcon, terminalStatus, terminalTitle } from './model.js';
import { createTerminalView } from './view.js';

function open({ options, element }) {
  let address = options.terminal;
  let view = createTerminalView(address, element);
  return {
    focus: () => view.focus(),
    restyle: () => view.restyle(),
    // `modulo pane update` puts another terminal in the same pane.
    update({ terminal }) {
      if (terminal === address) return;
      address = terminal;
      view.close();
      element.replaceChildren();
      view = createTerminalView(address, element);
    },
    close: () => view.close(),
  };
}

export const terminalPaneType = {
  type: 'terminal',
  icon: ({ options }) => givenIcon(options.terminal),
  status: ({ options }) => terminalStatus(options.terminal),
  title: ({ options }) => terminalTitle(options.terminal),
  open,
};
