import { showAlert } from '../lib/alert.js';
import { Channel, invoke } from '../lib/tauri.js';

const ignore = () => {};

// Opens a stream to a terminal. Whatever arrives before the view has its number waits for it.
export function openStream(request, { write, ended }) {
  const output = new Channel();
  const view = invoke('terminal_attach', { request, output });
  let open = true;

  const send = (command, fields) => view.then((id) => open && invoke(command, { view: id, ...fields }));
  const end = (error) => {
    if (!open) return;
    open = false;
    ended(error);
  };

  output.onmessage = (piece) => {
    if (!open) return;
    if (!(piece instanceof ArrayBuffer)) {
      end();
      return;
    }
    // Acknowledged once drawn, so a flood never outruns the page.
    write(new Uint8Array(piece), () => send('terminal_ack', { bytes: piece.byteLength }).catch(ignore));
  };
  view.catch(end);

  const type = (command, fields) => send(command, fields).catch((error) => open && showAlert(error));

  return {
    input: (data) => type('terminal_input', { data }),
    // Old mouse reports: a string holding one byte per character.
    inputBytes: (data) => type('terminal_input_bytes', { bytes: Array.from(data, (character) => character.charCodeAt(0)) }),
    resize: (cols, rows) => send('terminal_resize', { cols, rows }).catch(ignore),
    recolor: (display) => send('terminal_recolor', { display }).catch(ignore),
    close() {
      open = false;
      view.then((id) => invoke('terminal_detach', { view: id })).catch(ignore);
    },
  };
}
