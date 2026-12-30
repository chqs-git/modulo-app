import { clearAlert, showAlert } from '../lib/alert.js';
import { redraw } from '../lib/redraw.js';
import { invoke } from '../lib/tauri.js';

export const layout = { spaces: [], tools: [], hidden: {}, unplaced: [] };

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
  return change(action, fields, clearAlert);
}

// For edits the user did not make, which must not take away an alert they have not read.
export const editQuietly = (action, fields) => change(action, fields, () => {});

let saving = Promise.resolve();

// One at a time, or older options could be saved last.
export function savePaneOptions(pane, options, failed = showAlert) {
  saving = saving.then(() => change('set_pane_options', { pane, options }, () => {}, failed));
  return saving;
}

async function change(action, fields, succeeded, failed = showAlert) {
  try {
    const created = await invoke('spaces_edit', { edit: { action, ...fields } });
    succeeded();
    await reload();
    return created;
  } catch (error) {
    await reload();
    failed(error);
    return null;
  }
}
