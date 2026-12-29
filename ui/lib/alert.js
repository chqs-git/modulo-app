import { $ } from './dom.js';

export function showAlert(error) {
  const alert = $('#alert');
  alert.textContent = error?.message ?? String(error);
  alert.hidden = false;
  alert.onclick = clearAlert;
}

export function clearAlert() {
  $('#alert').hidden = true;
}
