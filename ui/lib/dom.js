export const $ = (selector) => document.querySelector(selector);

export function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter(Boolean));
  return node;
}

export function iconButton(textContent, title, onclick) {
  const button = el('button', { type: 'button', className: 'icon-button', textContent, title, onclick });
  button.ariaLabel = title;
  return button;
}
