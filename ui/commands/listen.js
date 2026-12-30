import { showAlert } from '../lib/alert.js';
import { Channel, invoke } from '../lib/tauri.js';
import { runCommand } from './run.js';
import { matches, selectsText } from './shortcuts.js';
import { commandGroups, commands } from './table.js';

let setting = Promise.resolve();

// A key handled here never reaches the native menu, which runs the ones pressed outside this page.
function onKey(event) {
  const command = commands.find(({ shortcut }) => shortcut && matches(event, shortcut));
  if (!command || selectsText(event)) return;
  event.preventDefault();
  event.stopPropagation();
  if (!event.repeat || command.repeats) runCommand(command.id);
}

export function listenToCommands() {
  addEventListener('keydown', onKey, true);
  setMenu();
}

// One at a time, or an older menu could land last. Each needs its own channel, as the replaced one closes.
export function setMenu() {
  setting = setting.then(() => {
    const picked = new Channel();
    picked.onmessage = runCommand;
    return invoke('menu_set', { groups: commandGroups, picked });
  }).catch(showAlert);
}
