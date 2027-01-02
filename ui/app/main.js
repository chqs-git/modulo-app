import { drawNeedsYou } from '../attention/needsYou.js';
import { notifyChanges } from '../attention/notify.js';
import { listenToCommands, setMenu } from '../commands/listen.js';
import { followConfig, restoreConfig } from '../config/follow.js';
import { followHtmlPanes } from '../html/follow.js';
import { restyleGivenFrames } from '../html/givenFrames.js';
import { htmlPaneType } from '../html/paneType.js';
import { openHtmlView, reloadHtmlPanes, syncHtmlPanes } from '../html/views.js';
import { clearAlert, showAlert } from '../lib/alert.js';
import { trackKeyboard } from '../lib/keyboard.js';
import { redraw, startDrawing } from '../lib/redraw.js';
import { Channel, invoke } from '../lib/tauri.js';
import { followPlugins } from '../plugins/loader.js';
import { drawFooter } from '../sidebar/footer.js';
import { listenToSidebarKeys } from '../sidebar/keyboard.js';
import { drawSidebar } from '../sidebar/sidebar.js';
import { followBranches } from '../spaces/branches.js';
import { FOCUS_WISH, followFocusWish } from '../spaces/focusWish.js';
import { reload } from '../spaces/store.js';
import { registerPaneType } from '../stage/paneTypes.js';
import { followDrops } from '../stage/drops.js';
import { restyleViews } from '../stage/paneViews.js';
import { drawHeader } from '../stage/header.js';
import { drawStage } from '../stage/stage.js';
import { applyTerminalEvent, loseTerminals, replaceTerminals } from '../terminals/model.js';
import { terminalPaneType } from '../terminals/paneType.js';
import { drawTool, prepareToolPanel } from '../tools/panel.js';
import { followUpdates } from '../update/update.js';
import { followWebPanes } from '../web/follow.js';
import { webPaneType } from '../web/paneType.js';
import { syncWebPanes } from '../web/sync.js';

const SPACES = 'modulo.spaces';
const PAGE = 'modulo.pane.';
const REFRESH_TIMES_MS = 30_000;
const CHANGES_PLACEMENT = new Set(['created', 'finished', 'removed', 'lost', 'restarted']);

// Panes that were just placed need a first state, or their next change goes unnoticed.
const reloadPanes = () => reload().then(notifyChanges);

function onDocument(name) {
  if (name === SPACES) reloadPanes();
  if (name === FOCUS_WISH) followFocusWish();
  if (name.startsWith(PAGE)) openHtmlView(name.slice(PAGE.length))?.load();
}

function onEvent(event) {
  if (event.type === 'doc') return onDocument(event.data.name);
  applyTerminalEvent(event);
  notifyChanges();
  return CHANGES_PLACEMENT.has(event.type) ? reloadPanes() : redraw();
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
  reloadHtmlPanes();
  followFocusWish();
  return reloadPanes();
};

[terminalPaneType, webPaneType, htmlPaneType].forEach(registerPaneType);
restoreConfig();
trackKeyboard();
prepareToolPanel();
startDrawing(() => {
  drawSidebar();
  drawNeedsYou();
  drawFooter();
  drawHeader();
  drawStage();
  drawTool();
  syncHtmlPanes();
  syncWebPanes();
});
listenToCommands();
listenToSidebarKeys();
followBranches();
followConfig(() => {
  setMenu();
  restyleViews();
  restyleGivenFrames();
  redraw();
}).then(followPlugins);
followWebPanes();
followHtmlPanes();
followDrops();
followUpdates();
setInterval(redraw, REFRESH_TIMES_MS);
invoke('herdr_watch', { updates }).catch(showAlert);
