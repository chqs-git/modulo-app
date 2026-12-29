import { el } from '../lib/dom.js';
import { holdRedraw, redraw } from '../lib/redraw.js';

export function editText(key, value, label, keep) {
  const shown = document.querySelector(`[data-key="${CSS.escape(key)}"]`);
  if (!shown) return;
  const field = el('input', { className: 'rename', value, spellcheck: false, ariaLabel: label, placeholder: label });
  // Hands the focus back to what it stood in for.
  field.dataset.key = key;
  const release = holdRedraw();
  let done = false;
  const finish = async (kept) => {
    if (done) return;
    done = true;
    if (kept && field.value !== value) await keep(field.value.trim());
    release();
    redraw();
  };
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
