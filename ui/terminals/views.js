import { createTerminalView } from './view.js';

const views = new Map();

export function terminalView({ id, options }) {
  if (!views.has(id)) views.set(id, createTerminalView(options.terminal));
  return views.get(id);
}

export function restyleTerminals() {
  for (const view of views.values()) view.restyle();
}

export function closeViewsExcept(paneIds) {
  for (const [id, view] of views) {
    if (paneIds.has(id)) continue;
    view.close();
    views.delete(id);
  }
}
