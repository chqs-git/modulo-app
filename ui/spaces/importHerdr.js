import { clearAlert, showAlert } from '../lib/alert.js';
import { invoke } from '../lib/tauri.js';
import { openSpace } from './selection.js';
import { reload } from './store.js';

export function importNews({ spaces, left_out: leftOut }) {
  const news = [];
  if (!spaces.length) news.push('Herdr has no new spaces to import.');
  if (leftOut) {
    const panes = leftOut === 1 ? '1 Herdr pane was' : `${leftOut} Herdr panes were`;
    news.push(`${panes} left out: already in use here, ended, or not a terminal.`);
  }
  return news.join(' ');
}

export async function importHerdrSpaces() {
  try {
    const imported = await invoke('spaces_import');
    const news = importNews(imported);
    if (news) showAlert(news);
    else clearAlert();
    // After the news, so an error from it stays visible.
    await reload();
    if (imported.spaces.length) openSpace(imported.spaces[0]);
  } catch (error) {
    showAlert(error);
  }
}
