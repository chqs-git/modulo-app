import { coverMoved, coverStage } from '../lib/cover.js';
import { $, el } from '../lib/dom.js';
import { icon } from '../lib/icon.js';

let close = () => {};

function position(menu, left, top) {
  menu.style.left = `${Math.max(0, Math.min(left, innerWidth - menu.offsetWidth))}px`;
  menu.style.top = `${Math.max(0, Math.min(top, innerHeight - menu.offsetHeight))}px`;
}

export const closeMenu = () => close();

export function openMenu(event, items) {
  event.preventDefault();
  event.stopPropagation();
  close();
  // A click made with the keyboard has no position.
  const under = event.currentTarget.getBoundingClientRect();
  const left = event.clientX || under.left;
  const top = event.clientY || under.bottom;
  const cameFrom = document.activeElement;
  $('#menu').showPopover();
  watchForClosing(cameFrom, coverStage($('#menu')));
  show(items, left, top);
}

// Not the browser's own light dismiss: on macOS, releasing the right button that opened a menu closes it.
function watchForClosing(cameFrom, release) {
  const menu = $('#menu');
  const listening = new AbortController();
  close = () => {
    close = () => {};
    listening.abort();
    menu.hidePopover();
    cameFrom?.focus();
    release();
  };
  const listen = (type, react) => addEventListener(type, react, { capture: true, signal: listening.signal });
  listen('pointerdown', (event) => { if (!menu.contains(event.target)) close(); });
  listen('keydown', (event) => { if (event.key === 'Escape') close(); });
  listen('blur', (event) => { if (event.target === window) close(); });
}

function row(item, choose) {
  return el('button', {
    type: 'button',
    className: `choice ${item.tone ?? ''}`,
    textContent: item.label,
    onclick: () => choose(item),
  });
}

function grid({ grid: items, wide }, choose) {
  return el('div', { className: `grid ${wide ? 'wide' : ''}` }, ...items.map((item) => el('button', {
    type: 'button',
    className: 'tile',
    title: item.label,
    ariaLabel: item.label,
    onclick: () => choose(item),
  }, icon(item.icon))));
}

function show(items, left, top) {
  const menu = $('#menu');
  const choose = ({ act, items: next }) => {
    if (next) return show(next, left, top);
    close();
    return act();
  };
  menu.replaceChildren(...items.filter(Boolean).map((item) => (item.grid ? grid(item, choose) : row(item, choose))));
  position(menu, left, top);
  coverMoved();
  menu.focus();
}
