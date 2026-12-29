import { currentLook } from '../config/look.js';
import { showAlert } from '../lib/alert.js';
import { el } from '../lib/dom.js';
import { redraw } from '../lib/redraw.js';
import { invoke } from '../lib/tauri.js';
import { isConnected } from '../terminals/model.js';
import { grantFocus } from './focusGuard.js';

const REFUSED = 'This page asks for a password. What is typed in an HTML pane is saved to disk, so it is not shown.';
const SUBMITTED = 'Submitted';

// A frame starts over whenever it moves in the page, so it floats over its pane's `slot` instead.
export function createHtmlView(id) {
  const frame = el('iframe', { title: 'HTML page' });
  // Only the app can call this one.
  frame.focus = () => {
    grantFocus(frame);
    HTMLElement.prototype.focus.call(frame);
  };
  frame.setAttribute('sandbox', 'allow-scripts allow-forms');
  const notice = el('div', { className: 'notice', hidden: true, role: 'status' });
  const element = el('div', { className: 'html-view' }, frame, notice);
  const slot = el('div', { className: 'html-slot' });
  let page = null;
  let isReady = false;
  let isUnsaved = false;
  let problem = '';
  let saving = Promise.resolve();

  // Its sandbox leaves it without an origin to name.
  const tell = (type, fields) => frame.contentWindow.postMessage({ type, ...fields }, '*');

  function showNotice() {
    const text = (page.refused && REFUSED) || problem || (page.submitted && SUBMITTED) || '';
    if (notice.textContent !== text) notice.textContent = text;
    notice.hidden = !text;
    frame.hidden = page.refused;
  }

  function failed(error) {
    if (error.kind !== 'too_large') return showAlert(error);
    page.submitted = null;
    problem = error.message;
    return showNotice();
  }

  // One at a time, or older values could be saved last.
  function save(changes) {
    Object.assign(page, changes);
    // Saving would start a core that the user stopped.
    isUnsaved = !isConnected();
    if (isUnsaved) return;
    const report = { ...page };
    saving = saving.then(() => invoke('html_report', { pane: id, report })).then(showNotice, failed);
  }

  const reactions = {
    ready() {
      isReady = true;
      tell('look', { look: currentLook() });
      tell('start', { values: page.values });
    },
    state({ title, text, values }) {
      if (view.title !== title) redraw();
      view.title = title;
      save({ text, values });
    },
    submit({ values }) {
      problem = '';
      save({ submitted: values });
    },
    refused() {
      save({ text: null, values: null, submitted: null, refused: true });
      frame.src = 'about:blank';
      showNotice();
    },
  };

  const view = {
    frame,
    slot,
    title: '',
    // What the page before an update still says is not about the new one.
    react({ type, ...data }) {
      if (Object.hasOwn(reactions, type) && (isReady || type === 'ready')) reactions[type](data);
    },
    async load() {
      const read = await invoke('html_read', { pane: id }).catch(showAlert);
      if (!read) return;
      if (read.revision <= (page?.revision ?? 0)) {
        if (isUnsaved) save();
        return;
      }
      page = read;
      isUnsaved = false;
      problem = '';
      isReady = false;
      showNotice();
      if (!page.refused) frame.src = `modulo-pane://localhost/${id}?${page.revision}`;
    },
    place() {
      const { left, top, width, height } = slot.getBoundingClientRect();
      const isShown = width > 0 && height > 0;
      element.classList.toggle('away', !isShown);
      if (isShown) Object.assign(element.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
    },
    focus: () => frame.focus(),
    restyle: () => tell('look', { look: currentLook() }),
    close() {
      resized.disconnect();
      element.remove();
    },
  };

  const resized = new ResizeObserver(view.place);
  resized.observe(slot);
  document.body.append(element);
  view.load();
  return view;
}
