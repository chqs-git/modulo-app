import { el } from '../lib/dom.js';
import { icon } from '../lib/icon.js';

export function entry(key, { iconName, name, detail }, props, ...marks) {
  const button = el('button', { type: 'button', className: 'entry', ...props },
    iconName && icon(iconName),
    el('span', { className: 'name', textContent: name }),
    detail && el('span', { className: 'detail', textContent: detail }),
    ...marks);
  button.dataset.key = key;
  return button;
}

export const heading = (text, ...tools) => el('h2', { className: 'heading' }, text, ...tools);

export const list = (items) => el('ul', {}, ...items);
