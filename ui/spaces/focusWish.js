import { showAlert } from '../lib/alert.js';
import { whenNotTyping } from '../lib/keyboard.js';
import { invoke } from '../lib/tauri.js';
import { selectPane } from './selection.js';
import { reload } from './store.js';

export const FOCUS_WISH = 'modulo.focus';

// `modulo pane focus` leaves the pane it wants shown in a document.
export async function followFocusWish() {
  const pane = await invoke('spaces_take_focus').catch(showAlert);
  if (!pane) return;
  await reload();
  await whenNotTyping();
  selectPane(pane);
}
