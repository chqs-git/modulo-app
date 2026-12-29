import { $ } from './dom.js';
import { holdRedraw } from './redraw.js';

let release = null;

export function openDialog(label, ...content) {
  const dialog = $('#dialog');
  dialog.ariaLabel = label;
  dialog.replaceChildren(...content);
  dialog.oncancel = (event) => {
    event.preventDefault();
    closeDialog();
  };
  dialog.onclick = ({ target }) => { if (target === dialog) closeDialog(); };
  release = holdRedraw();
  dialog.showModal();
}

export function closeDialog() {
  if (!release) return;
  $('#dialog').close();
  release();
  release = null;
}
