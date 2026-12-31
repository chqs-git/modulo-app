import { currentLook } from '../config/look.js';
import { showAlert } from '../lib/alert.js';
import { check, isObject } from '../lib/check.js';
import { el } from '../lib/dom.js';
import { invoke } from '../lib/tauri.js';
import { sandboxedFrame, tellFrame } from './sandbox.js';

const REFUSED = 'This page asks for a password, so it is not shown.';

const open = new Set();

// Any script in the page can send these, in any shape.
const isText = (value) => typeof value === 'string';
const areFormValues = (values) => isObject(values) && Object.values(values).flat().every(isText);

const paneAround = (element) => element.closest('[data-key^="pane:"]')?.dataset.key.slice('pane:'.length);

export function findGivenFrame(source) {
  const view = [...open].find(({ frame }) => frame.contentWindow && frame.contentWindow === source);
  return view && { id: paneAround(view.slot), view };
}

export const givenFrameUnder = (elements) => [...open].find(({ slot }) => elements.includes(slot))?.frame;

export function restyleGivenFrames() {
  for (const { frame } of open) if (frame.contentWindow) tellFrame(frame, 'look', { look: currentLook() });
}

// A page that a plugin gives, in an element that is as tall as the page.
export function openGivenFrame({ html, title = 'HTML page', onSubmit = () => {} }) {
  check(typeof html === 'string', 'a frame needs its “html” as text');
  const frame = sandboxedFrame(title);
  const element = el('div', { className: 'given-frame' }, frame);
  let values = null;

  const reactions = {
    // Again whenever the element is moved in the page, which starts the frame over.
    ready() {
      tellFrame(frame, 'look', { look: currentLook() });
      // Not in the side panel or a dialog, which have no menu of their own.
      tellFrame(frame, 'start', { values, ...(paneAround(element) && { hasPaneMenu: true }) });
    },
    state(seen) { values = seen.values; },
    values(typed) { values = typed.values; },
    height({ height }) { element.style.height = `${height}px`; },
    submit(sent) { if (areFormValues(sent.values)) onSubmit(sent.values); },
    refused() {
      forget();
      element.style.height = '';
      element.replaceChildren(el('p', { textContent: REFUSED }));
    },
  };

  const view = {
    frame,
    slot: element,
    react({ type, ...data }) {
      if (Object.hasOwn(reactions, type)) reactions[type](data);
    },
  };
  open.add(view);

  const adding = invoke('html_give', { html });
  adding.then((id) => { if (open.has(view)) frame.src = `modulo-pane://localhost/given/${id}`; }).catch(showAlert);

  function forget() {
    if (open.delete(view)) adding.then((id) => invoke('html_take_back', { id })).catch(() => {});
  }

  return {
    element,
    close() {
      forget();
      element.remove();
    },
  };
}
