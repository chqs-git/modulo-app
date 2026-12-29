import { showAlert } from '../lib/alert.js';
import { isCovered } from '../lib/cover.js';
import { invoke } from '../lib/tauri.js';
import { panesOfSpace } from '../spaces/layout.js';
import { layout } from '../spaces/store.js';
import { openSentAddress, openWebView } from './views.js';

let sent = '';
let shown = new Set();

export const webPanes = () => layout.spaces.flatMap(panesOfSpace).filter(({ type }) => type === 'web');

function placeOf(id, view) {
  if (!view?.url || view.failed) return null;
  const box = view.page.getBoundingClientRect();
  const { left, top, width, height } = box;
  if (!width || !height) return null;
  const { standIn } = view;
  if (!isCovered(box)) standIn.drop();
  else if (!shown.has(id) || standIn.state === 'ready') return null;
  // The page stays until its picture is there, or the pane would flash empty.
  else if (standIn.state === 'none') standIn.take(syncWebPanes);
  return { left, top, width, height };
}

// Everything that should be on screen, so a native view can never be left behind.
export async function syncWebPanes() {
  const panes = webPanes().map((pane) => {
    openSentAddress(pane);
    const { id } = pane;
    const view = openWebView(id);
    return { id, url: view?.url ?? '', place: placeOf(id, view) };
  });
  const text = JSON.stringify(panes);
  if (text === sent) return;
  sent = text;
  shown = new Set(panes.filter(({ place }) => place).map(({ id }) => id));
  await invoke('web_show', { panes }).catch(showAlert);
  for (const { id } of panes) openWebView(id)?.standIn.clear();
}
