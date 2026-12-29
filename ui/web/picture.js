import { el } from '../lib/dom.js';
import { invoke } from '../lib/tauri.js';

async function takePicture(id) {
  const bitmap = await createImageBitmap(new Blob([await invoke('web_picture', { pane: id })]));
  const picture = el('canvas', { className: 'picture', width: bitmap.width, height: bitmap.height });
  picture.getContext('bitmaprenderer').transferFromImageBitmap(bitmap);
  return picture;
}

// Stands in for a native page while something is drawn over it. `state` is none, taking or ready.
export function createStandIn(id, page) {
  const standIn = {
    state: 'none',
    async take(done) {
      standIn.state = 'taking';
      // Without a picture the page is hidden all the same, or it would hide what covers it.
      const picture = await takePicture(id).catch(() => null);
      if (standIn.state !== 'taking') return;
      standIn.state = 'ready';
      if (picture) page.replaceChildren(picture);
      done();
    },
    drop() {
      standIn.state = 'none';
    },
    clear() {
      if (standIn.state === 'none') page.querySelector('.picture')?.remove();
    },
  };
  return standIn;
}
