import { clearAlert, showAlert } from '../lib/alert.js';
import { redraw } from '../lib/redraw.js';
import { invoke } from '../lib/tauri.js';

const CHECK_EVERY_MS = 6 * 60 * 60_000;
const TOLD = 'modulo.update-told';

let version = null;
let step = 'waiting';

function enter(next) {
  step = next;
  redraw();
}

async function tell(version) {
  if (localStorage.getItem(TOLD) === version) return;
  const isShown = await invoke('notify_in_background', { title: `modulo ${version} is available`, body: 'Update it from the sidebar.' }).catch(showAlert);
  if (isShown) localStorage.setItem(TOLD, version);
}

export async function checkForUpdate() {
  // Without a connection there is nothing to tell, and the next check comes by itself.
  const found = await invoke('update_check').catch(() => null);
  if (!found || step !== 'waiting') return;
  version = found;
  redraw();
  await tell(found);
}

async function install() {
  clearAlert();
  enter('installing');
  try {
    await invoke('update_install');
    enter('installed');
  } catch (error) {
    showAlert(error);
    enter('waiting');
  }
}

async function restart() {
  clearAlert();
  enter('restarting');
  try {
    await invoke('update_restart');
  } catch (error) {
    showAlert(error);
    enter('installed');
  }
}

export function shownUpdate() {
  if (!version) return null;
  if (step === 'installing') return { name: 'Updating…' };
  if (step === 'restarting') return { name: 'Restarting…' };
  if (step === 'installed') return { name: 'Restart to update', isNew: true, act: restart };
  return { name: `Update to ${version}`, isNew: true, act: install };
}

export function followUpdates() {
  checkForUpdate();
  setInterval(checkForUpdate, CHECK_EVERY_MS);
}
