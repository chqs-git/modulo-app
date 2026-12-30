import { showAlert } from './alert.js';

const told = new Set();
const listeners = new WeakMap();

// Panes are asked on every redraw, and the same alert each time could never be dismissed.
export function tellOnce(message) {
  if (told.has(message)) return;
  told.add(message);
  showAlert(message);
}

// Takes the failures of a pane type, in place of the usual alert. By its definition, since after a reload
// the old one can still fail while the new one has the same name.
export const listenToFailures = (definition, listener) => listeners.set(definition, listener);

// For what a pane type does, so that one that fails never stops the rest of the window.
export function attempt(definition, act, whenFailed = () => undefined) {
  try {
    return act();
  } catch (error) {
    const message = `A “${definition.type}” pane failed: ${error?.message ?? error}`;
    const listener = listeners.get(definition);
    if (listener) listener(error);
    else tellOnce(message);
    return whenFailed(message);
  }
}
