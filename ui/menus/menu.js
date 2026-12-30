import { coverMoved, coverStage } from '../lib/cover.js';
import { $, el } from '../lib/dom.js';
import { icon } from '../lib/icon.js';

const STEPS = { ArrowLeft: -1, ArrowRight: 1 };

let close = () => {};

const cornerAt = (left, top) => () => ({ left, top });

const centreOf = (element) => (menu) => {
  const { left, top, width, height } = element.getBoundingClientRect();
  return { left: left + (width - menu.offsetWidth) / 2, top: top + (height - menu.offsetHeight) / 2 };
};

function position(menu, place) {
  const { left, top } = place(menu);
  menu.style.left = `${Math.max(0, Math.min(left, innerWidth - menu.offsetWidth))}px`;
  menu.style.top = `${Math.max(0, Math.min(top, innerHeight - menu.offsetHeight))}px`;
}

export const closeMenu = () => close();

export function openMenu(event, items) {
  event.preventDefault();
  event.stopPropagation();
  // A click made with the keyboard has no position.
  const under = event.currentTarget.getBoundingClientRect();
  open(items, cornerAt(event.clientX || under.left, event.clientY || under.bottom));
}

export const openMenuOver = (element, items) => open(items, centreOf(element));

function open(items, place) {
  close();
  const cameFrom = document.activeElement;
  $('#menu').showPopover();
  watchForClosing(cameFrom, coverStage($('#menu')));
  show(items, place);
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

function stepInBar(step) {
  const tiles = [...$('#menu').querySelectorAll('.bar .tile')];
  const focused = tiles.indexOf(document.activeElement);
  const next = focused < 0 && step < 0 ? tiles.length - 1 : (focused + step + tiles.length) % tiles.length;
  tiles[next]?.focus();
}

function onMenuKey(event) {
  const step = STEPS[event.key];
  // An Enter still held from opening the menu would choose its first tile.
  const isHeldEnter = event.key === 'Enter' && event.repeat;
  if (step) stepInBar(step);
  if (step || isHeldEnter) event.preventDefault();
}

function bar({ bar: items }, choose) {
  return el('div', { className: 'bar' }, ...items.map((item) => {
    const tile = el('button', {
      type: 'button',
      className: 'tile',
      title: item.label,
      onclick: () => choose(item),
      // Scrolling under a resting mouse also counts as a move, by nothing.
      onpointermove: ({ movementX, movementY }) => { if (movementX || movementY) tile.focus({ preventScroll: true }); },
    }, icon(item.icon), el('span', { className: 'name', textContent: item.label }));
    return tile;
  }));
}

function draw(item, choose) {
  if (item.bar) return bar(item, choose);
  return item.grid ? grid(item, choose) : row(item, choose);
}

function show(items, place) {
  const menu = $('#menu');
  const choose = ({ act, items: next }) => {
    if (next) return show(next, place);
    close();
    return act();
  };
  menu.onkeydown = onMenuKey;
  menu.replaceChildren(...items.filter(Boolean).map((item) => draw(item, choose)));
  position(menu, place);
  coverMoved();
  (menu.querySelector('.bar .tile') ?? menu).focus();
}
