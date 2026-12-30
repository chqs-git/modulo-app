import { coverStage } from './cover.js';
import { $ } from './dom.js';

let release = null;
let tellClosed = () => {};

export function openDialog(label, ...content) {
  closeDialog();
  const dialog = $('#dialog');
  dialog.ariaLabel = label;
  dialog.replaceChildren(...content);
  dialog.oncancel = (event) => {
    event.preventDefault();
    closeDialog();
  };
  dialog.onclick = ({ target }) => { if (target === dialog) closeDialog(); };
  release = coverStage();
  dialog.showModal();
}

export function closeDialog() {
  if (!release) return;
  $('#dialog').close();
  release();
  release = null;
  const tell = tellClosed;
  tellClosed = () => {};
  tell();
}

// Only for the dialog that is open now.
export function whenDialogCloses(callback) {
  tellClosed = callback;
}
