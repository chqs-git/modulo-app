import { notifyChanges } from '../attention/notify.js';
import { addCommand, removeCommand } from '../commands/run.js';
import { listenToFailures } from '../lib/attempt.js';
import { check } from '../lib/check.js';
import { redraw } from '../lib/redraw.js';
import { closeAndFocus, openPane, updatePane } from '../spaces/actions.js';
import { currentFolder, selectPane } from '../spaces/selection.js';
import { registerPaneType, removePaneType } from '../stage/paneTypes.js';
import { connectHelper } from './helpers.js';
import { API_VERSION } from './manifest.js';

function refresh() {
  notifyChanges();
  redraw();
}

// What a plugin is given. `plugins/api.d.ts` describes it, and changes with it.
export function pluginApi(run) {
  const checkRunning = () => check(!run.isOver(), `the plugin “${run.name}” is no longer running`);
  run.whenOver(refresh);
  return {
    version: API_VERSION,
    panes: {
      register(definition) {
        checkRunning();
        registerPaneType(definition);
        const { type } = definition;
        listenToFailures(definition, run.fail);
        run.paneTypes.add(type);
        run.whenOver(() => removePaneType(type));
        // Its panes need a first state, or their next change goes unnoticed.
        refresh();
      },
      open: ({ type, options = {}, place }) => openPane({ type, options }, place),
      update: updatePane,
      focus: selectPane,
      close: (id) => closeAndFocus('close_pane', { pane: id }),
    },
    commands: {
      register({ id, title, keywords, run: act }) {
        checkRunning();
        addCommand({ id, title, keywords, run: run.guard(() => act()) });
        run.whenOver(() => removeCommand(id));
      },
    },
    helpers: {
      connect(pane, listeners = {}) {
        checkRunning();
        return connectHelper(run, pane, listeners);
      },
    },
    currentFolder,
    refresh,
  };
}
