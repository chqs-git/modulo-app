import { el } from '../lib/dom.js';

export const placeholder = (textContent) => el('div', { className: 'placeholder', textContent });

// Shows a pane whose own type is missing.
export const standIn = (type, reason) => ({
  type,
  title: () => type,
  open({ element }) { element.replaceChildren(placeholder(reason)); },
});
