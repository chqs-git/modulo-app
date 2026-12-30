import { commandGroups, usualShortcuts } from '../commands/table.js';
import { isPlainToken } from './read.js';
import { DEFAULT_THEME, themes } from './themes.js';

const example = (name, value) => `    // ${JSON.stringify(name)}: ${JSON.stringify(value)},`;

const tokenLine = ([name, value]) => example(name, isPlainToken(name, value) ? value : '#rrggbb');

const shortcutLines = ({ title, commands }) => [
  `    // ${title}`,
  ...commands.map(({ id, title: does }) => `${example(id, usualShortcuts[id])} // ${does}`),
];

// What a new settings file holds. Every line in it that can be changed is there, commented out.
export const template = (usualTokens) => `// modulo's settings. Save this file and the app follows within a second.
// Remove the // in front of a line to change what it sets. Put it back for the usual value.
// Keep the quotes straight ("). When something is wrong, the sidebar says what.
{
  // One of: ${themes.map(({ id }) => id).join(', ')}.
  "theme": ${JSON.stringify(DEFAULT_THEME)},

  // Changes on top of the theme. The values shown are the ones of ${DEFAULT_THEME}.
  // Colours are written as #rrggbb. Those shown as "#rrggbb" follow other colours until you set them.
  // Sizes are in px. Fonts need a size and a family, and only JetBrains Mono and the ones that come with macOS work.
  "tokens": {
${Object.entries(usualTokens).map(tokenLine).join('\n')}
  },

  // Cmd or Ctrl, with Shift or Alt if you like, then a capital letter or
  // ArrowUp, ArrowDown, ArrowLeft or ArrowRight. No two commands can share one.
  "shortcuts": {
${commandGroups.map((group) => shortcutLines(group).join('\n')).join('\n\n')}
  },

  // Plugins are on unless one is set to false here, as in "chat": false. The Plugins page changes this too.
  "plugins": {},
}
`;
