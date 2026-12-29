import { drawNeedsYou } from '../attention/needsYou.js';
import { notifyChanges } from '../attention/notify.js';
import { listenToCommands, setMenu } from '../commands/listen.js';
import { followConfig, restoreConfig } from '../config/follow.js';
import { clearAlert, showAlert } from '../lib/alert.js';
import { trackKeyboard } from '../lib/keyboard.js';
import { redraw, startDrawing } from '../lib/redraw.js';
import { Channel, invoke } from '../lib/tauri.js';
import { drawFooter } from '../sidebar/footer.js';
import { listenToSidebarKeys } from '../sidebar/keyboard.js';
import { drawSidebar } from '../sidebar/sidebar.js';
import { followBranches } from '../spaces/branches.js';
import { reload } from '../spaces/store.js';
import { drawStage } from '../stage/stage.js';
import { applyTerminalEvent, loseTerminals, replaceTerminals } from '../terminals/model.js';
import { restyleTerminals } from '../terminals/views.js';
import { followWebPanes } from '../web/follow.js';
import { syncWebPanes } from '../web/sync.js';

const SPACES = 'modulo.spaces';
const REFRESH_TIMES_MS = 30_000;
const CHANGES_PLACEMENT = new Set(['created', 'finished', 'removed', 'lost', 'restarted']);

// Panes that were just placed need a first state, or their next change goes unnoticed.
const reloadPanes = () => reload().then(notifyChanges);

function onEvent(event) {
  if (event.type === 'doc') {
    if (event.data.name === SPACES) reloadPanes();
    return;
  }
  applyTerminalEvent(event);
  notifyChanges();
  if (CHANGES_PLACEMENT.has(event.type)) reloadPanes();
  else redraw();
}

const updates = new Channel();
updates.onmessage = ({ type, data }) => {
  if (type === 'disconnected') {
    loseTerminals();
    return showAlert(data);
  }
  if (type === 'event') return onEvent(data);
  clearAlert();
  replaceTerminals(data);
  notifyChanges();
  return reloadPanes();
};

restoreConfig();
trackKeyboard();
drawFooter();
startDrawing(() => {
  drawSidebar();
  drawNeedsYou();
  drawStage();
  syncWebPanes();
});
listenToCommands();
listenToSidebarKeys();
followBranches();
followConfig(() => {
  setMenu();
  restyleTerminals();
  redraw();
});
followWebPanes();
setInterval(redraw, REFRESH_TIMES_MS);
invoke('herdr_watch', { updates }).catch(showAlert);
