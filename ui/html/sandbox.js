import { el } from '../lib/dom.js';
import { grantFocus } from './focusGuard.js';

export function sandboxedFrame(title) {
  const frame = el('iframe', { title });
  // Only the app can call this one.
  frame.focus = () => {
    grantFocus(frame);
    HTMLElement.prototype.focus.call(frame);
  };
  frame.setAttribute('sandbox', 'allow-scripts allow-forms');
  return frame;
}

// Its sandbox leaves it without an origin to name.
export const tellFrame = (frame, type, fields) => frame.contentWindow.postMessage({ type, ...fields }, '*');
