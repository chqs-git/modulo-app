import { notifyChanges } from '../attention/notify.js';
import { addCommand } from '../commands/run.js';
import { redraw } from '../lib/redraw.js';
import { closeAndFocus, openPane, updatePane } from '../spaces/actions.js';
import { selectPane } from '../spaces/selection.js';
import { registerPaneType } from '../stage/paneTypes.js';
import { API_VERSION } from './manifest.js';

function refresh() {
  notifyChanges();
  redraw();
}

// What a plugin is given. `plugins/api.d.ts` describes it, and changes with it.
export const pluginApi = {
  version: API_VERSION,
  panes: {
    register(definition) {
      registerPaneType(definition);
      // Its panes need a first state, or their next change goes unnoticed.
      refresh();
    },
    open: ({ type, options = {}, place }) => openPane({ type, options }, place),
    update: updatePane,
    focus: selectPane,
    close: (id) => closeAndFocus('close_pane', { pane: id }),
  },
  commands: { register: addCommand },
  refresh,
};
