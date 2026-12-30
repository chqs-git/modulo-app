import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { usualShortcuts } from '../ui/commands/table.js';
import { setInside, setValue, toJson } from '../ui/config/jsonc.js';
import { readConfig } from '../ui/config/read.js';
import { template } from '../ui/config/template.js';
import { DEFAULT_THEME, themes } from '../ui/config/themes.js';

const look = {
  usualTokens: { accent: '#a85a20', 'row-hover': 'color-mix(in srgb, red, blue)', 'space-s': '8px', 'font-code': '12px Menlo' },
  isFont: (value) => value.includes('px '),
};
const read = (settings) => readConfig(JSON.stringify(settings), look);

test('without a file everything is as usual', () => {
  assert.deepEqual(readConfig(null, look), { theme: DEFAULT_THEME, tokens: {}, shortcuts: usualShortcuts, plugins: {} });
});

test('a file changes only what it names', () => {
  const tokens = { accent: '#FF0000', 'row-hover': '#222222', 'space-s': '10.5px', 'font-code': '14px Menlo' };
  const config = read({ theme: 'olive', tokens, shortcuts: { 'palette.open': 'Cmd+Shift+P' }, plugins: { chat: false } });
  assert.deepEqual(config, { theme: 'olive', tokens, shortcuts: { ...usualShortcuts, 'palette.open': 'Shift+Cmd+P' }, plugins: { chat: false } });
});

test('two commands can swap shortcuts', () => {
  const swapped = { 'tab.new': usualShortcuts['tab.cycle'], 'tab.cycle': usualShortcuts['tab.new'] };
  assert.equal(read({ shortcuts: swapped }).shortcuts['tab.new'], usualShortcuts['tab.cycle']);
});

test('a broken file says what is wrong', () => {
  for (const text of ['', '{', '[]', 'null', '3']) assert.throws(() => readConfig(text, look), undefined, text);
  for (const [settings, message] of [
    [{ colours: {} }, /no setting “colours”/],
    [{ theme: 'nope' }, /no theme “nope”/],
    [{ theme: null }, /no theme/],
    [{ plugins: { chat: 'no' } }, /“chat” must be true or false/],
    [{ tokens: [] }, /“tokens” must be an object/],
    [{ tokens: { toString: '#000000' } }, /no token “toString”/],
    [{ tokens: { accent: 'red' } }, /#rrggbb/],
    [{ tokens: { accent: 3 } }, /#rrggbb/],
    [{ tokens: { 'space-s': 10 } }, /size in px/],
    [{ tokens: { 'font-code': 'Menlo' } }, /CSS font/],
    [{ tokens: { 'font-code': '12px var(--nope)' } }, /CSS font/],
    [{ shortcuts: { 'nope.nope': 'Cmd+K' } }, /no command/],
    [{ shortcuts: { 'palette.open': null } }, /must be Cmd or Ctrl/],
    [{ shortcuts: { 'palette.open': 'Shift+A' } }, /must be Cmd or Ctrl/],
    [{ shortcuts: { 'palette.open': 'Cmd+Shift+Z' } }, /macOS/],
    [{ shortcuts: { 'palette.open': usualShortcuts['space.new'] } }, /used by both/],
  ]) assert.throws(() => read(settings), message);
});

test('every theme sets every colour', () => {
  const colorsIn = (file) => [...readFileSync(new URL(`../ui/styles/${file}`, import.meta.url), 'utf8')
    .matchAll(/--([\w-]+): #[0-9a-f]{6};/g)].map(([, name]) => name).sort();
  const expected = colorsIn('tokens.css');
  assert.ok(expected.length > 20);
  for (const { id } of themes.filter(({ id }) => id !== DEFAULT_THEME)) assert.deepEqual(colorsIn(`themes/${id}.css`), expected, id);
});

const usualTokens = Object.fromEntries([...readFileSync(new URL('../ui/styles/tokens.css', import.meta.url), 'utf8')
  .matchAll(/^ {2}--([\w-]+): (.+);$/gm)].map(([, name, value]) => [name, value]));

test('comments and last commas are skipped, but not inside text', () => {
  const text = '// a "b\n{ /* c */ "a": "// no, }", "b": [1, 2,], // d\n}';
  assert.deepEqual(JSON.parse(toJson(text)), { a: '// no, }', b: [1, 2] });
  assert.equal(toJson(text).length, text.length);
});

test('a value changes without touching the rest', () => {
  for (const [text, changed] of [
    ['{ "theme": "a" /* why */, "tokens": {} } // end', '{ "theme": "b" /* why */, "tokens": {} } // end'],
    ['{ // "theme": "x"\n "tokens": { "theme": "a" }, "theme": {"a": [1]} }', '{ // "theme": "x"\n "tokens": { "theme": "a" }, "theme": "b" }'],
    ['{ "x": "theme" }', '{\n  "theme": "b", "x": "theme" }'],
    ['// {\n{}', '// {\n{\n  "theme": "b",}'],
  ]) {
    assert.equal(setValue(text, 'theme', 'b'), changed);
    assert.equal(JSON.parse(toJson(changed)).theme, 'b');
  }
});

test('a value inside an object changes without touching its comments', () => {
  const text = '{ "plugins": {\n  // slow\n  "git": false,\n  // "chat": false,\n}, "theme": "a" }';
  assert.equal(setInside(text, 'plugins', 'git', true), text.replace('"git": false', '"git": true'));
  const added = setInside(text, 'plugins', 'notes', false);
  assert.match(added, /\/\/ slow[^]*\/\/ "chat": false/);
  assert.deepEqual(JSON.parse(toJson(added)), { plugins: { notes: false, git: false }, theme: 'a' });
  for (const without of ['{}', '{ "plugins": {}, }']) {
    assert.deepEqual(JSON.parse(toJson(setInside(without, 'plugins', 'git', false))), { plugins: { git: false } });
  }
});

test('a new file changes nothing, and each of its lines works once uncommented', () => {
  const real = { usualTokens, isFont: () => true };
  const text = template(usualTokens);
  assert.deepEqual(readConfig(text, real), readConfig(null, real));
  const uncommented = text.replace(/^ {4}\/\/ (?=")/gm, '    ').replaceAll('"#rrggbb",', '"#000000",');
  const { tokens, shortcuts } = readConfig(uncommented, real);
  assert.deepEqual(Object.keys(tokens), Object.keys(usualTokens));
  assert.deepEqual(shortcuts, usualShortcuts);
});
