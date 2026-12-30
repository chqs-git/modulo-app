import { canonical, isShortcut, NATIVE } from '../commands/shortcuts.js';
import { usualShortcuts } from '../commands/table.js';
import { check, checkObject } from '../lib/check.js';
import { toJson } from './jsonc.js';
import { DEFAULT_THEME, themes } from './themes.js';

const COLOR = /^#[0-9a-f]{6}$/i;
const SIZE = /^\d+(\.\d+)?px$/;

// No file means no settings.
export const parseSettings = (text) => checkObject(text === null ? {} : JSON.parse(toJson(text)), 'the file');

// Not worked out from other tokens.
export const isPlainToken = (name, value) => name.startsWith('font-') || SIZE.test(value) || COLOR.test(value);

function checkToken(name, value, { usualTokens, isFont }) {
  check(Object.hasOwn(usualTokens, name), `there is no token “${name}”`);
  if (name.startsWith('font-')) {
    // A `var()` always counts as a font, even when it leads nowhere.
    const isKnown = typeof value === 'string' && !value.includes('var(') && isFont(value);
    check(isKnown, `“${name}” must be a CSS font, with its size and family`);
  } else if (SIZE.test(usualTokens[name])) check(SIZE.test(value), `“${name}” must be a size in px`);
  else check(COLOR.test(value), `“${name}” must be a colour written as #rrggbb`);
}

function readShortcuts(remapped) {
  for (const [id, shortcut] of Object.entries(remapped)) {
    check(Object.hasOwn(usualShortcuts, id), `there is no command “${id}”`);
    check(isShortcut(shortcut), `the shortcut of “${id}” must be Cmd or Ctrl with a letter or an arrow, like Shift+Cmd+K`);
  }
  const shortcuts = { ...usualShortcuts };
  for (const [id, shortcut] of Object.entries(remapped)) shortcuts[id] = canonical(shortcut);
  const taken = new Map(NATIVE.map((shortcut) => [canonical(shortcut), 'macOS']));
  for (const [id, shortcut] of Object.entries(shortcuts)) {
    const keys = canonical(shortcut);
    check(!taken.has(keys), `${shortcut} is used by both “${taken.get(keys)}” and “${id}”`);
    taken.set(keys, id);
  }
  return shortcuts;
}

function readPlugins(plugins) {
  for (const [name, isOn] of Object.entries(plugins)) check(typeof isOn === 'boolean', `the plugin “${name}” must be true or false`);
  return plugins;
}

export function readConfig(text, look) {
  const { theme = DEFAULT_THEME, tokens = {}, shortcuts = {}, plugins = {}, ...others } = parseSettings(text);
  const [unknown] = Object.keys(others);
  check(!unknown, `there is no setting “${unknown}”`);
  check(themes.some(({ id }) => id === theme), `there is no theme “${theme}”, only ${themes.map(({ id }) => id).join(', ')}`);
  for (const [name, value] of Object.entries(checkObject(tokens, '“tokens”'))) checkToken(name, value, look);
  return {
    theme,
    tokens,
    shortcuts: readShortcuts(checkObject(shortcuts, '“shortcuts”')),
    plugins: readPlugins(checkObject(plugins, '“plugins”')),
  };
}
