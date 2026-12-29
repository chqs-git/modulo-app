const SYMBOLS = {
  Ctrl: '⌃', Alt: '⌥', Shift: '⇧', Cmd: '⌘', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
};

export const symbols = (shortcut) => shortcut.split('+').map((key) => SYMBOLS[key] ?? key).join('');

export function matches(event, shortcut) {
  const held = shortcut.split('+');
  const key = held.pop();
  return event.key.toLowerCase() === key.toLowerCase()
    && event.metaKey === held.includes('Cmd')
    && event.ctrlKey === held.includes('Ctrl')
    && event.altKey === held.includes('Alt')
    && event.shiftKey === held.includes('Shift');
}

// Shift+Cmd+arrow selects up to the end of a line. A terminal types into a textarea, so it is not meant here.
export const selectsText = ({ target, key, shiftKey }) => shiftKey && key.startsWith('Arrow') && target.matches?.('input');
