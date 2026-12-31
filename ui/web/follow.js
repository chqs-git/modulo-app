import { commands } from '../commands/table.js';
import { showAlert } from '../lib/alert.js';
import { isStageCovered, whenCoverChanges } from '../lib/cover.js';
import { closeDialog } from '../lib/dialog.js';
import { keyPressed } from '../lib/keyboard.js';
import { dropNextFocus, redraw } from '../lib/redraw.js';
import { Channel, invoke } from '../lib/tauri.js';
import { grantFocus, grantMenu } from '../html/focusGuard.js';
import { frameAt } from '../html/views.js';
import { closeMenu } from '../menus/menu.js';
import { leaveEditing } from '../menus/rename.js';
import { current, showPane } from '../spaces/selection.js';
import { savePaneOptions } from '../spaces/store.js';
import { focusTool, isToolFocused } from '../tools/panel.js';
import { isWebAddress } from './address.js';
import { syncWebPanes } from './sync.js';
import { openWebView } from './views.js';

// WebKit's own menu already has the page's commands.
const IN_MENU = new Set(['pane.split-right', 'pane.split-down', 'pane.close']);

function save(id, view) {
  const { url } = view;
  if (url === view.saved) return;
  view.saved = url;
  savePaneOptions(id, { url });
}

const reactions = {
  address(id, view, url) {
    if (!isWebAddress(url)) return;
    view.moveTo(url);
    syncWebPanes();
    save(id, view);
  },
  moved(id, view, url) {
    if (!view.failed) reactions.address(id, view, url);
  },
  loading(id, view, { progress }) {
    view.showProgress(progress);
  },
  failed(id, view, { url, message }) {
    view.fail(url || view.url, message);
    syncWebPanes();
    if (current().pane?.id === id && hasNoFocus(document)) view.focus();
  },
  downloaded(id, view, { name, saved }) {
    showAlert(saved ? `Saved ${name} in Downloads` : `Could not download ${name}`);
  },
  title(id, view, title) {
    view.title = title;
    redraw();
  },
  typed: keyPressed,
  // The page has the keyboard already, and giving it to the app first would close what the click opened.
  clicked(id, view) {
    closeMenu();
    closeDialog();
    leaveEditing();
    showPane(id);
    dropNextFocus();
    view.focus();
  },
};

// WebKit keeps the focus in a closed dialog for a moment.
const hasNoFocus = ({ activeElement: focused, body }) => focused === body || !focused?.checkVisibility();

let wasCovered = false;
let cameFromTool = false;

function onCoverChange() {
  syncWebPanes();
  if (isStageCovered() && !wasCovered) cameFromTool = isToolFocused();
  wasCovered = isStageCovered();
  // A page still in view would keep the keyboard.
  if (isStageCovered()) invoke('web_take_focus_back').catch(showAlert);
  else if (!hasNoFocus(document)) return;
  else if (cameFromTool) focusTool();
  else openWebView(current().pane?.id)?.focus();
}

// A page takes the keyboard when it focuses a field of its own.
function onBlur({ target }) {
  if (target !== window) return;
  const isWanted = current().pane?.type === 'web' && hasNoFocus(document);
  if (!isWanted) invoke('web_take_focus_back').catch(showAlert);
}

export function followWebPanes() {
  addEventListener('blur', onBlur);
  whenCoverChanges(onCoverChange);
  const events = new Channel();
  events.onmessage = ({ pane: id, type, data }) => {
    if (type === 'app_pressed') {
      const frame = frameAt(data);
      grantFocus(frame);
      grantMenu(data.opens_menu ? frame : null);
      return;
    }
    const view = openWebView(id);
    if (view) reactions[type](id, view, data);
  };
  invoke('web_watch', { events, menu: commands.filter(({ id }) => IN_MENU.has(id)) }).catch(showAlert);
}
