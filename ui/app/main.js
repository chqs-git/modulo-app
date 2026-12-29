import { clearAlert, showAlert } from '../lib/alert.js';
import { trackKeyboard } from '../lib/keyboard.js';
import { redraw, startDrawing } from '../lib/redraw.js';
import { Channel, invoke } from '../lib/tauri.js';
import { drawSidebar } from '../sidebar/sidebar.js';
import { reload } from '../spaces/store.js';
import { drawStage } from '../stage/stage.js';
import { applyTerminalEvent, loseTerminals, replaceTerminals } from '../terminals/model.js';

const SPACES = 'modulo.spaces';
const CHANGES_PLACEMENT = new Set(['created', 'finished', 'removed', 'lost', 'restarted']);

function onEvent(event) {
  if (event.type === 'doc') {
    if (event.data.name === SPACES) reload();
    return;
  }
  applyTerminalEvent(event);
  if (CHANGES_PLACEMENT.has(event.type)) reload();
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
  return reload();
};

trackKeyboard();
startDrawing(() => {
  drawSidebar();
  drawStage();
});
invoke('herdr_watch', { updates }).catch(showAlert);
