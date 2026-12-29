// `:focus-visible` cannot tell: a redraw focuses panes from code, which counts as visible after a click too.
export function trackKeyboard() {
  const root = document.documentElement;
  addEventListener('keydown', ({ key }) => { if (key === 'Tab') root.toggleAttribute('data-keyboard', true); }, true);
  addEventListener('pointerdown', () => root.toggleAttribute('data-keyboard', false), true);
}
