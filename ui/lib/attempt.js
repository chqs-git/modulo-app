import { showAlert } from './alert.js';

const told = new Set();

// Panes are asked on every redraw, and the same alert each time could never be dismissed.
function tellOnce(message) {
  if (told.has(message)) return;
  told.add(message);
  showAlert(message);
}

// For what a pane type does, so that one that fails never stops the rest of the window.
export function attempt(type, act, whenFailed = () => undefined) {
  try {
    return act();
  } catch (error) {
    const message = `A “${type}” pane failed: ${error?.message ?? error}`;
    tellOnce(message);
    return whenFailed(message);
  }
}
