// Replacing a button between press and release would lose the click, so `act` waits for the release.
export function waitForRelease(element, act) {
  let isPressed = false;
  let isWaiting = false;

  element.onpointerdown = ({ button }) => {
    if (button !== 0 || isPressed) return;
    isPressed = true;
    const over = new AbortController();
    const letGo = () => {
      over.abort();
      // Later, since the click comes after this event.
      setTimeout(() => {
        isPressed = false;
        if (isWaiting) act();
        isWaiting = false;
      });
    };
    const listening = { capture: true, signal: over.signal };
    for (const type of ['pointerup', 'pointercancel', 'blur']) addEventListener(type, letGo, listening);
    // macOS keeps the release to itself after a native menu.
    addEventListener('pointermove', ({ buttons }) => { if (!buttons) letGo(); }, listening);
  };

  return () => {
    if (isPressed) isWaiting = true;
    else act();
  };
}
