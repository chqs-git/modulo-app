const GRANT_MS = 500;

// `ANY` is for the Tab key, which can lead into any of them.
const ANY = Symbol('any frame');

let granted = { to: null, at: 0 };
let menuGrant = { to: null, at: 0 };
let holder = null;

export const holdsFocus = (element) => holder === element;

export function grantFocus(to) {
  granted = { to, at: performance.now() };
  if (to?.inert) to.inert = false;
}

const isGranted = (frame) => [ANY, frame].includes(granted.to) && performance.now() - granted.at < GRANT_MS;

export function grantMenu(to) {
  menuGrant = { to, at: performance.now() };
}

// Once for each press, or a page could open the menu again and again.
export function takeMenuGrant(frame) {
  const { to, at } = menuGrant;
  if (!to || to !== frame) return false;
  menuGrant = { to: null, at: 0 };
  return performance.now() - at < GRANT_MS;
}

function takeBack(frame) {
  // A page that tries once may go on trying, so it stays out of reach until it is pressed.
  frame.inert = true;
  window.focus();
  if (!holder?.isConnected) return;
  holder.blur();
  holder.focus();
}

// WebKit lets a page that was clicked once take the keyboard again later, while the user types elsewhere.
export function checkFocus() {
  const focused = document.activeElement;
  if (focused?.localName !== 'iframe' || focused === holder) return;
  if (isGranted(focused)) holder = focused;
  else takeBack(focused);
}

export function guardFocus() {
  addEventListener('focusin', ({ target }) => { if (target.localName !== 'iframe') holder = target; });
  // Terminals keep the key to themselves, and so prevent it.
  addEventListener('keydown', ({ key, defaultPrevented }) => { if (key === 'Tab' && !defaultPrevented) grantFocus(ANY); });
  // Later, as WebKit is still moving the focus and would undo any change to it.
  addEventListener('blur', ({ target }) => { if (target === window) setTimeout(checkFocus); });
}
