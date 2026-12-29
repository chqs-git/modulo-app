import { $ } from '../lib/dom.js';
import { panesOfSpace } from '../spaces/layout.js';
import { current, selectPane } from '../spaces/selection.js';
import { layout } from '../spaces/store.js';
import { paneStatus, paneTitle } from '../stage/paneTypes.js';

const waitingPanes = () => layout.spaces.flatMap(panesOfSpace).filter((pane) => paneStatus(pane)?.state === 'blocked');

// Goes on to the next one when a waiting pane is already in front.
export function goToWaitingPane() {
  const waiting = waitingPanes();
  const at = waiting.findIndex(({ id }) => id === current().pane?.id);
  if (waiting.length) selectPane(waiting[(at + 1) % waiting.length].id);
}

export function drawNeedsYou() {
  const button = $('#needs-you');
  const waiting = waitingPanes();
  const text = waiting.length > 1 ? `${waiting.length} panes need you` : waiting.map((pane) => `${paneTitle(pane)} needs you`).join('');
  button.hidden = !waiting.length;
  button.onclick = goToWaitingPane;
  // Writing the same text again would have a screen reader repeat it.
  if (button.textContent !== text) button.textContent = text;
}
