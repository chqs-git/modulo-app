import { showAlert } from '../lib/alert.js';
import { listen } from '../lib/tauri.js';
import { selectPane } from '../spaces/selection.js';
import { dropOnPaneBody } from './paneViews.js';

// Tauri calls the position physical, but on macOS it is in the page's own pixels.
function paneAt({ x, y }) {
  const key = document.elementFromPoint(x, y)?.closest('[data-key^="pane:"]')?.dataset.key;
  return key?.slice('pane:'.length);
}

function onDrop({ paths, position }) {
  const id = paneAt(position);
  if (id && paths.length && dropOnPaneBody(id, paths)) selectPane(id);
}

// The page's own `drop` event never comes: Tauri takes dropped files, and knows their paths.
export function followDrops() {
  listen('tauri://drag-drop', ({ payload }) => onDrop(payload)).catch(showAlert);
}
