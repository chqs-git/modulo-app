import { notifyChanges } from '../attention/notify.js';
import { addCommand, removeCommand } from '../commands/run.js';
import { openGivenFrame } from '../html/givenFrames.js';
import { listenToFailures } from '../lib/attempt.js';
import { check } from '../lib/check.js';
import { closeDialog, openDialog, whenDialogCloses } from '../lib/dialog.js';
import { el } from '../lib/dom.js';
import { closeOverlayAround, openOverlay } from '../lib/overlay.js';
import { redraw } from '../lib/redraw.js';
import { closeAndFocus, openPane, updatePane } from '../spaces/actions.js';
import { current, currentFolder, selectPane } from '../spaces/selection.js';
import { registerPaneType, removePaneType } from '../stage/paneTypes.js';
import { registerTool, removeTool } from '../tools/registry.js';
import { toggleTool } from '../tools/shown.js';
import { connectHelper } from './helpers.js';
import { API_VERSION } from './manifest.js';

function refresh() {
  notifyChanges();
  redraw();
}

// What a plugin is given. A change here also updates `api.d.ts`, `GUIDE.md` and `template/` in `plugins/`.
export function pluginApi(run) {
  const checkRunning = () => check(!run.isOver(), `the plugin “${run.name}” is no longer running`);
  run.whenOver(refresh);

  function register(command) {
    addCommand(command);
    run.whenOver(() => removeCommand(command.id));
  }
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
    tools: {
      register(definition) {
        checkRunning();
        const { type, title } = definition;
        listenToFailures(registerTool(definition, run.name), run.fail);
        run.whenOver(() => removeTool(type));
        register({ id: `${type}.toggle`, title: `${title} panel`, keywords: 'tool side', run: () => toggleTool(type) });
        refresh();
      },
    },
    commands: {
      register({ id, title, keywords, run: act }) {
        checkRunning();
        register({ id, title, keywords, run: run.guard(() => act()) });
      },
    },
    dialogs: {
      open({ title, element, onClose }) {
        checkRunning();
        let isOpen = true;
        const close = () => { if (isOpen) closeDialog(); };
        openDialog(title, el('h2', { className: 'heading', textContent: title }), element);
        const forget = run.whenOver(close);
        whenDialogCloses(() => {
          isOpen = false;
          forget();
          if (onClose) run.guard(onClose)();
        });
        return { close };
      },
    },
    overlays: {
      open({ element, onClose }) {
        checkRunning();
        let isOpen = true;
        const close = () => { if (isOpen) closeOverlayAround(element); };
        const { pane } = current();
        openOverlay(element, {
          focusPane: () => { if (pane) selectPane(pane.id); },
          whenClosed() {
            isOpen = false;
            forget();
            if (onClose) run.guard(onClose)();
          },
        });
        const forget = run.whenOver(close);
        return { close };
      },
    },
    helpers: {
      connect(pane, listeners = {}) {
        checkRunning();
        return connectHelper(run, pane, listeners);
      },
    },
    frames: {
      open({ html, title, onSubmit }) {
        checkRunning();
        const frame = openGivenFrame({ html, title, onSubmit: onSubmit && run.guard(onSubmit) });
        const forget = run.whenOver(frame.close);
        return {
          element: frame.element,
          close() {
            forget();
            frame.close();
          },
        };
      },
    },
    currentFolder,
    refresh,
  };
}
