import { check } from './check.js';
import { coverStage } from './cover.js';
import { closeDialog } from './dialog.js';
import { $ } from './dom.js';

// What can still open over an overlay.
const STAYS_USABLE = new Set(['menu', 'dialog']);

let shown = null;
let close = () => {};

export const closeOverlay = () => close();

export function closeOverlayAround(node) {
  if (shown?.contains(node)) close();
}

export const isBehindOverlay = (node) => shown !== null && !shown.contains(node);

const isBehindAnother = () => $('#dialog').open || $('#menu').matches(':popover-open');

function siblingsOnTheWayUp(element) {
  const siblings = [];
  for (let node = element; node !== document.body; node = node.parentElement) {
    siblings.push(...[...node.parentElement.children].filter((other) => other !== node));
  }
  return siblings;
}

// Neither the keyboard nor the mouse reaches the rest of the page, as with a modal dialog.
function disableAround(element) {
  const disabled = siblingsOnTheWayUp(element).filter(({ id, inert }) => !inert && !STAYS_USABLE.has(id));
  for (const other of disabled) other.inert = true;
  return () => { for (const other of disabled) other.inert = false; };
}

function showAsPopover(element) {
  element.popover = 'manual';
  try {
    element.showPopover();
  } catch (error) {
    element.removeAttribute('popover');
    throw error;
  }
}

// Shows `element` over the panes from where it is in the page: a frame that is moved would start over.
// `focusPane` gives the keyboard back to a web page, which the document does not know had it.
export function openOverlay(element, { focusPane, whenClosed }) {
  const isInPage = element instanceof HTMLElement && document.body.contains(element);
  check(isInPage, 'an overlay needs an HTML “element” that is in the page');
  check(!$('#dialog').contains(element), 'an overlay cannot show a part of a dialog');
  close();
  closeDialog();
  const cameFrom = document.activeElement;
  showAsPopover(element);
  const release = coverStage();
  const enableAround = disableAround(element);
  const needsTabIndex = !element.hasAttribute('tabindex');
  const listening = new AbortController();
  const { signal } = listening;
  // Taken out of the page, it closes without an event.
  const resized = new ResizeObserver(() => { if (!element.matches(':popover-open')) close(); });
  close = () => {
    close = () => {};
    shown = null;
    listening.abort();
    resized.disconnect();
    const hadFocus = element.contains(document.activeElement);
    element.classList.remove('modulo-overlay');
    element.removeAttribute('popover');
    enableAround();
    if (hadFocus && cameFrom === document.body) focusPane();
    else if (hadFocus && !element.contains(cameFrom)) cameFrom?.focus({ preventScroll: true });
    if (needsTabIndex) element.removeAttribute('tabindex');
    release();
    whenClosed();
  };

  shown = element;
  element.classList.add('modulo-overlay');
  if (needsTabIndex) element.tabIndex = -1;
  resized.observe(element);
  if (!element.contains(cameFrom)) element.focus();
  closeFromOutside(element, signal);
  // The menu of its pane would act on what the overlay hides.
  element.addEventListener('contextmenu', (event) => {
    event.preventDefault();
    event.stopPropagation();
  }, { signal });
  addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229 || isBehindAnother()) return;
    event.preventDefault();
    event.stopPropagation();
    close();
  }, { capture: true, signal });
}

// WebKit lets presses through the backdrop, and what is behind it must not react to them.
function closeFromOutside(element, signal) {
  // A drag that starts inside and ends outside also gives a click outside.
  let pressedOutside = false;
  for (const type of ['pointerdown', 'mousedown', 'click', 'contextmenu']) {
    addEventListener(type, (event) => {
      const isOutside = !isBehindAnother() && !element.contains(event.target);
      if (type === 'pointerdown') pressedOutside = isOutside;
      if (!isOutside) return;
      event.preventDefault();
      event.stopPropagation();
      if (type === 'contextmenu' || (type === 'click' && pressedOutside)) close();
    }, { capture: true, signal });
  }
}
