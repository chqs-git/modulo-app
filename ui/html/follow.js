import { closeDialog } from '../lib/dialog.js';
import { $ } from '../lib/dom.js';
import { keyPressed } from '../lib/keyboard.js';
import { closeOverlayAround } from '../lib/overlay.js';
import { dropNextFocus } from '../lib/redraw.js';
import { closeMenu } from '../menus/menu.js';
import { leaveEditing } from '../menus/rename.js';
import { showPane } from '../spaces/selection.js';
import { checkFocus, guardFocus, holdsFocus, takeMenuGrant } from './focusGuard.js';
import { findGivenFrame } from './givenFrames.js';
import { findHtmlView } from './views.js';

const reactions = {
  // A page can send this without a press, but only a real one has given it the keyboard already.
  pressed(id, view) {
    checkFocus();
    if (!holdsFocus(view.frame)) return;
    closeMenu();
    // A plugin's dialog can hold a frame of its own.
    if (!$('#dialog').contains(view.frame)) closeDialog();
    leaveEditing();
    if (id) showPane(id);
    dropNextFocus();
    view.frame.focus();
  },
  // A right click in a frame does not reach its pane. Only a real one opens the menu, not a page's script.
  menu(id, { frame, slot }, { left, top }) {
    if (!takeMenuGrant(frame)) return;
    const box = frame.getBoundingClientRect();
    const place = { clientX: box.left + left, clientY: box.top + top };
    slot.dispatchEvent(new MouseEvent('contextmenu', { ...place, bubbles: true, cancelable: true }));
  },
  typed: keyPressed,
  escaped: (id, { frame }) => closeOverlayAround(frame),
  // Another page may have taken the keyboard from this one.
  left: checkFocus,
};

export function followHtmlPanes() {
  guardFocus();
  addEventListener('message', ({ source, data }) => {
    const found = findHtmlView(source) ?? findGivenFrame(source);
    if (!found) return;
    const { id, view } = found;
    if (Object.hasOwn(reactions, data.type)) reactions[data.type](id, view, data);
    else view.react(data);
  });
}
