import { showAlert } from '../lib/alert.js';
import { invoke } from '../lib/tauri.js';
import { editQuietly, layout } from '../spaces/store.js';
import { originOf } from './registry.js';

// The panes of tools that were ended and whose plugin is still off.
const ended = new Set();

// Without its icon nobody could end a tool. One that is kept only stops running.
export async function endToolsOf(isOff) {
  for (const tool of layout.tools) {
    const { id } = tool.pane;
    const origin = originOf(tool);
    if (!origin || !isOff(origin.plugin)) {
      ended.delete(id);
    } else if (!ended.has(id)) {
      ended.add(id);
      if (origin.isKept) await invoke('helper_stop', { pane: id }).catch(showAlert);
      else await editQuietly('close_pane', { pane: id });
    }
  }
}
