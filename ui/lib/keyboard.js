const TYPING_MS = 1500;

let lastKey = -Infinity;

export const keyPressed = () => { lastKey = performance.now(); };

export async function whenNotTyping() {
  for (;;) {
    const left = lastKey + TYPING_MS - performance.now();
    if (left <= 0) return;
    await new Promise((resolve) => { setTimeout(resolve, left); });
  }
}

// `:focus-visible` cannot tell: a redraw focuses panes from code, which counts as visible after a click too.
export function trackKeyboard() {
  const root = document.documentElement;
  addEventListener('keydown', ({ key }) => {
    keyPressed();
    if (key === 'Tab') root.toggleAttribute('data-keyboard', true);
  }, true);
  addEventListener('pointerdown', () => root.toggleAttribute('data-keyboard', false), true);
}
