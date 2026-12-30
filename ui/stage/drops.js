import { showAlert } from '../lib/alert.js';
import { isBehindOverlay } from '../lib/overlay.js';
import { redraw } from '../lib/redraw.js';
import { listen } from '../lib/tauri.js';
import { selectPane } from '../spaces/selection.js';
import { dropOnPaneBody } from './paneViews.js';

// Tauri calls the position physical, but on macOS it is in the page's own pixels.
function keyAt({ x, y }) {
  const under = document.elementFromPoint(x, y);
  return isBehindOverlay(under) ? null : under?.closest('[data-key^="pane:"], [data-key^="tool:"]')?.dataset.key;
}

function onDrop({ paths, position }) {
  const key = keyAt(position);
  if (!key || !paths.length) return;
  const [kind, id] = key.split(':');
  if (!dropOnPaneBody(id, paths)) return;
  if (kind === 'tool') redraw(key);
  else selectPane(id);
}

// The page's own `drop` event never comes: Tauri takes dropped files, and knows their paths.
export function followDrops() {
  listen('tauri://drag-drop', ({ payload }) => onDrop(payload)).catch(showAlert);
}
