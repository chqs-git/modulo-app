import { showAlert } from '../lib/alert.js';
import { isCovered } from '../lib/cover.js';
import { invoke } from '../lib/tauri.js';
import { panesOfSpace } from '../spaces/layout.js';
import { layout } from '../spaces/store.js';
import { openWebView } from './views.js';

let sent = '';

export const webPanes = () => layout.spaces.flatMap(panesOfSpace).filter(({ type }) => type === 'web');

function placeOf(view) {
  if (!view?.url || view.failed) return null;
  const box = view.page.getBoundingClientRect();
  const { left, top, width, height } = box;
  return width && height && !isCovered(box) ? { left, top, width, height } : null;
}

// Everything that should be on screen, so a native view can never be left behind.
export async function syncWebPanes() {
  const panes = webPanes().map(({ id }) => {
    const view = openWebView(id);
    return { id, url: view?.url ?? '', place: placeOf(view) };
  });
  const text = JSON.stringify(panes);
  if (text === sent) return;
  sent = text;
  await invoke('web_show', { panes }).catch(showAlert);
}
