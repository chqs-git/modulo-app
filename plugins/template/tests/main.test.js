import assert from 'node:assert/strict';
import { test } from 'node:test';

import { activate } from '../main.js';

function start() {
  const seen = {};
  activate({
    panes: { register: (type) => { seen.type = type; }, open: (pane) => { seen.opened = pane; } },
    commands: { register: (command) => { seen.command = command; } },
  });
  return seen;
}

// Makes a part for every selector that is looked up, and gives the same one the next time.
function fakeElement() {
  const parts = {};
  return { querySelector: (selector) => parts[selector] ??= {} };
}

test('the command opens a pane of the registered type', () => {
  const seen = start();
  seen.command.run();
  assert.equal(seen.opened.type, seen.type.type);
});

test('a submitted name is greeted and saved', () => {
  const { type } = start();
  const element = fakeElement();
  const [form, input, output] = ['form', 'input', 'output'].map(element.querySelector);
  const saved = [];
  const view = type.open({ element, options: { who: 'Ada' }, save: (options) => saved.push(options) });
  assert.equal(output.textContent, 'Hello, Ada!');

  let isPrevented = false;
  input.value = ' Grace ';
  form.onsubmit({ preventDefault: () => { isPrevented = true; } });
  assert.ok(isPrevented);
  assert.equal(output.textContent, 'Hello, Grace!');
  assert.deepEqual(saved, [{ who: 'Grace' }]);
  assert.equal(type.title({ options: saved[0] }), 'Greeting for Grace');

  view.update({ who: 'Alan' });
  assert.equal(input.value, 'Alan');
});
