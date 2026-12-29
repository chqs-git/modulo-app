import { el } from '../lib/dom.js';
import { holdRedraw, redraw } from '../lib/redraw.js';
import { focusCurrentPane } from '../spaces/selection.js';

let finishOpen = null;

// Resolves once the name is kept, so what comes next sees it.
export const finishEditing = () => finishOpen?.(true);

// The title is plain text, so its pane takes the focus instead.
const giveBackFocus = (key) => (key === 'title' ? focusCurrentPane() : redraw(key));

export function editText(key, value, label, keep) {
  const shown = document.querySelector(`[data-key="${CSS.escape(key)}"]`);
  if (!shown) return;
  const field = el('input', { className: 'rename', value, spellcheck: false, ariaLabel: label, placeholder: label });
  const release = holdRedraw();
  const finish = async (kept) => {
    if (finishOpen !== finish) return;
    finishOpen = null;
    const hadFocus = document.activeElement === field;
    field.replaceWith(shown);
    if (kept && field.value !== value) await keep(field.value.trim());
    release();
    if (hadFocus) giveBackFocus(key);
    else redraw();
  };
  finishOpen = finish;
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
