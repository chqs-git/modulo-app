import { clearAlert, showAlert } from '../lib/alert.js';
import { redraw } from '../lib/redraw.js';
import { invoke } from '../lib/tauri.js';

export const layout = { spaces: [], hidden: {}, unplaced: [] };

let loading = Promise.resolve();

async function load() {
  try {
    Object.assign(layout, await invoke('spaces_read'));
    redraw();
  } catch (error) {
    showAlert(error);
  }
}

// One at a time, so an older layout never lands on top of a newer one.
export function reload() {
  loading = loading.then(load);
  return loading;
}

export async function edit(action, fields = {}) {
  try {
    const created = await invoke('spaces_edit', { edit: { action, ...fields } });
    clearAlert();
    await reload();
    return created;
  } catch (error) {
    await reload();
    showAlert(error);
    return null;
  }
}
