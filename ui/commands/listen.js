import { showAlert } from '../lib/alert.js';
import { Channel, invoke } from '../lib/tauri.js';
import { runCommand } from './run.js';
import { matches, selectsText } from './shortcuts.js';
import { commandGroups, commands } from './table.js';

// A key handled here never reaches the native menu, which runs the ones pressed outside this page.
function onKey(event) {
  const command = commands.find(({ shortcut }) => matches(event, shortcut));
  if (!command || selectsText(event)) return;
  event.preventDefault();
  event.stopPropagation();
  if (!event.repeat || command.repeats) runCommand(command.id);
}

export function listenToCommands() {
  addEventListener('keydown', onKey, true);
  const picked = new Channel();
  picked.onmessage = runCommand;
  invoke('menu_set', { groups: commandGroups, picked }).catch(showAlert);
}
