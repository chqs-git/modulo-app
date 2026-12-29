import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newsBetween, snapshotOf } from '../ui/attention/change.js';
import { matches, selectsText, symbols } from '../ui/commands/shortcuts.js';
import { commands } from '../ui/commands/table.js';
import { findEntries } from '../ui/palette/match.js';

const NATIVE = ['Cmd+Z', 'Shift+Cmd+Z', 'Cmd+X', 'Cmd+C', 'Cmd+V', 'Cmd+A', 'Cmd+M', 'Cmd+H', 'Alt+Cmd+H', 'Cmd+Q', 'Ctrl+Cmd+F'];

test('no two commands share an id or a shortcut', () => {
  const shortcuts = [...NATIVE, ...commands.map(({ shortcut }) => shortcut)];
  assert.equal(new Set(shortcuts).size, shortcuts.length);
  assert.equal(new Set(commands.map(({ id }) => id)).size, commands.length);
});

test('every shortcut keeps its key on any keyboard layout', () => {
  for (const { shortcut } of commands) assert.match(shortcut, /^((Ctrl|Alt|Shift|Cmd)\+)+([A-Z]|Arrow(Up|Down|Left|Right))$/);
});

test('every command has something to run', async () => {
  globalThis.window = { __TAURI__: { core: {}, path: {} } };
  globalThis.localStorage = { getItem: () => null };
  const { actions } = await import('../ui/commands/run.js');
  assert.deepEqual(Object.keys(actions).sort(), commands.map(({ id }) => id).sort());
});

test('a shortcut matches its own keys only', () => {
  const keys = { key: 'D', metaKey: true, shiftKey: true, ctrlKey: false, altKey: false };
  assert.ok(matches(keys, 'Shift+Cmd+D'));
  assert.ok(!matches(keys, 'Cmd+D'));
  assert.ok(!matches({ ...keys, ctrlKey: true }, 'Shift+Cmd+D'));
  assert.equal(symbols('Alt+Cmd+ArrowRight'), '⌥⌘→');
});

test('the palette finds entries by any of their words', () => {
  const entries = [{ label: 'Close tab' }, { label: 'vim', detail: 'Tab in korvo' }, { label: 'Tab bar' }];
  const labels = (typed) => findEntries(entries, typed).map(({ label }) => label);
  assert.deepEqual(labels('tab'), ['Tab bar', 'vim', 'Close tab']);
  assert.deepEqual(labels('korvo VIM'), ['vim']);
  assert.deepEqual(labels('nothing'), []);
  assert.equal(labels(' ').length, entries.length);
});

test('only blocking and finishing are news', () => {
  const at = (state, live = true) => ({ state, live });
  assert.equal(newsBetween(at('working'), at('blocked')), 'needs you');
  assert.equal(newsBetween(at('working'), at('idle')), 'finished');
  assert.equal(newsBetween(at('working'), at('error')), 'failed');
  for (const [before, after] of [
    [undefined, at('blocked')], [at('blocked'), undefined], [at('blocked'), at('blocked')],
    [at('done'), at('idle')], [at('idle'), at('working')], [at('done', false), at(undefined, false)],
  ]) assert.equal(newsBetween(before, after), null);
});

test('an exit is news once, and tells success from failure', () => {
  const at = (fields, before) => snapshotOf({ finished_ms: null, status: null, ...fields }, before);
  const exit = (code) => ({ finished_ms: 1, reason: 'exited', exit_code: code });
  const running = at({});
  assert.equal(newsBetween(running, at(exit(0), running)), 'finished');
  assert.equal(newsBetween(running, at(exit(3), running)), 'failed');
  assert.equal(newsBetween(running, at(exit(null), running)), 'failed');
  assert.equal(newsBetween(running, at({ finished_ms: 1, reason: 'killed' }, running)), 'finished');
  const cleared = at({}, at({ status: { state: 'done' } }));
  assert.equal(newsBetween(cleared, at(exit(0), cleared)), null);
});

test('text fields keep the keys that select text, terminals do not', () => {
  const field = { matches: (selector) => selector === 'input' };
  assert.ok(selectsText({ target: field, key: 'ArrowLeft', shiftKey: true }));
  assert.ok(!selectsText({ target: field, key: 'ArrowLeft', shiftKey: false }));
  assert.ok(!selectsText({ target: field, key: 'R', shiftKey: true }));
  assert.ok(!selectsText({ target: { matches: () => false }, key: 'ArrowLeft', shiftKey: true }));
});
