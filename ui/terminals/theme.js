const COLORS = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white'];

const token = (name) => getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();

const brightKey = (color) => `bright${color[0].toUpperCase()}${color.slice(1)}`;

export function terminalTheme() {
  const ansi = COLORS.flatMap((color) => [
    [color, token(`ansi-${color}`)],
    [brightKey(color), token(`ansi-bright-${color}`)],
  ]);
  return {
    background: token('stage'),
    foreground: token('text'),
    cursor: token('text'),
    cursorAccent: token('stage'),
    selectionBackground: token('selection'),
    ...Object.fromEntries(ansi),
  };
}

// herdr-core answers programs that ask for the terminal's colours.
export function displayColors({ background, foreground, cursor }) {
  return { bg: background, fg: foreground, cursor };
}
