import { el } from './dom.js';

export function icon(name) {
  const node = el('span', { className: 'icon' });
  node.style.maskImage = `url(icons/${name}.svg)`;
  return node;
}
