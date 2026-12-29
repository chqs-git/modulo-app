import { createTerminalView } from './view.js';

const views = new Map();

// `modulo pane update` puts another terminal in the same pane.
export function terminalView({ id, options: { terminal } }) {
  const open = views.get(id);
  if (open?.address === terminal) return open;
  open?.close();
  views.set(id, createTerminalView(terminal));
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
