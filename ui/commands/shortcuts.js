const SYMBOLS = {
  Ctrl: '⌃', Alt: '⌥', Shift: '⇧', Cmd: '⌘', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
};

// The menu gives these to macOS, whatever else asks for them.
export const NATIVE = ['Cmd+Z', 'Shift+Cmd+Z', 'Cmd+X', 'Cmd+C', 'Cmd+V', 'Cmd+A', 'Cmd+M', 'Cmd+H', 'Alt+Cmd+H', 'Cmd+Q', 'Ctrl+Cmd+F'];

const MODIFIERS = ['Ctrl', 'Alt', 'Shift', 'Cmd'];
// Letters and arrows only: macOS moves other keys on some layouts.
const SHORTCUT = /^(?=.*(Ctrl|Cmd)\+)((Ctrl|Alt|Shift|Cmd)\+)+([A-Z]|Arrow(Up|Down|Left|Right))$/;

export const isShortcut = (shortcut) => typeof shortcut === 'string' && SHORTCUT.test(shortcut);

export function canonical(shortcut) {
  const held = shortcut.split('+');
  const key = held.pop();
  return [...MODIFIERS.filter((modifier) => held.includes(modifier)), key].join('+');
}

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
