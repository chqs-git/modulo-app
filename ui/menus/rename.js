import { coverStage } from '../lib/cover.js';
import { el } from '../lib/dom.js';
import { redraw } from '../lib/redraw.js';
import { focusCurrentPane } from '../spaces/selection.js';

let finishOpen = null;
let givesFocusBack = true;

// Resolves once the name is kept, so what comes next sees it.
export const finishEditing = () => finishOpen?.(true);

// For a click into a web page, which already has the keyboard.
export function leaveEditing() {
  givesFocusBack = false;
  finishEditing();
}

// The title is plain text, so its pane takes the focus instead.
const giveBackFocus = (key) => (key === 'title' ? focusCurrentPane() : redraw(key));

export function editText(key, value, label, keep) {
  const shown = document.querySelector(`[data-key="${CSS.escape(key)}"]`);
  if (!shown) return;
  const field = el('input', { className: 'rename', value, spellcheck: false, ariaLabel: label, placeholder: label });
  const release = coverStage(field);
  const finish = async (kept) => {
    if (finishOpen !== finish) return;
    finishOpen = null;
    const hadFocus = document.activeElement === field;
    field.replaceWith(shown);
    if (kept && field.value !== value) await keep(field.value.trim());
    release();
    if (hadFocus && givesFocusBack) giveBackFocus(key);
    else redraw();
  };
  finishOpen = finish;
  givesFocusBack = true;
  field.onblur = () => finish(true);
  field.onkeydown = (event) => {
    if (event.isComposing) return;
    if (event.key === 'Enter') finish(true);
    if (event.key === 'Escape') finish(false);
  };
  shown.replaceWith(field);
  field.focus();
  field.select();
}
