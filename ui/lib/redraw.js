let draw = () => {};
let scheduled = false;
let holds = 0;
let missed = false;
let focusNext = null;

export function startDrawing(callback) {
  draw = callback;
  holdWhilePressed();
  redraw();
}

// Replacing a button between press and release would lose the click.
function holdWhilePressed() {
  let release = null;
  const letGo = () => {
    // Later, since the click comes after this event.
    setTimeout(() => {
      release?.();
      release = null;
    });
  };
  addEventListener('pointerdown', ({ button, target }) => {
    if (button === 0 && !target.hasAttribute('data-tauri-drag-region')) release ??= holdRedraw();
  }, true);
  // macOS keeps the release to itself after a window drag or a native menu.
  addEventListener('pointermove', ({ buttons }) => { if (release && !buttons) letGo(); }, true);
  for (const type of ['pointerup', 'pointercancel', 'blur']) addEventListener(type, letGo, true);
}

export function redraw(focus = null) {
  focusNext = focus ?? focusNext;
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame(() => {
    scheduled = false;
    missed = holds > 0;
    if (missed) return;
    const key = focusNext ?? document.activeElement?.closest('[data-key]')?.dataset.key;
    focusNext = null;
    draw();
    const target = key && document.querySelector(`[data-key="${CSS.escape(key)}"]`);
    if (target && !target.contains(document.activeElement)) target.focus();
  });
}

export function dropNextFocus() {
  focusNext = null;
}

export function holdRedraw() {
  holds += 1;
  return () => {
    holds -= 1;
    if (missed) redraw();
  };
}
