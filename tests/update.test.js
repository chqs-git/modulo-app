import assert from 'node:assert/strict';
import { test } from 'node:test';

const invoked = [];
const answers = {};
const saved = {};
const alert = {};
globalThis.window = { __TAURI__: { core: { invoke: async (name, fields) => { invoked.push({ name, fields }); return answers[name]?.(); } }, path: {} } };
globalThis.localStorage = { getItem: (key) => saved[key] ?? null, setItem: (key, value) => { saved[key] = value; } };
globalThis.requestAnimationFrame = () => {};
globalThis.document = { querySelector: () => alert };

const { checkForUpdate, shownUpdate } = await import('../ui/update/update.js');

const notifications = () => invoked.filter(({ name }) => name === 'notify_in_background').map(({ fields }) => fields.title);

test('an update is told until it is shown once, and installed and restarted from its button', async () => {
  answers.update_check = () => { throw new Error('offline'); };
  await checkForUpdate();
  assert.equal(shownUpdate(), null);

  answers.update_check = () => '0.2.0';
  answers.notify_in_background = () => false;
  await checkForUpdate();
  assert.equal(notifications().length, 1);

  answers.notify_in_background = () => true;
  await checkForUpdate();
  await checkForUpdate();
  assert.deepEqual(notifications(), Array(2).fill('modulo 0.2.0 is available'));

  answers.update_install = () => { throw new Error('no space left'); };
  await shownUpdate().act();
  assert.equal(alert.textContent, 'no space left');
  assert.equal(shownUpdate().name, 'Update to 0.2.0');

  answers.update_install = () => undefined;
  const installing = shownUpdate().act();
  assert.deepEqual(shownUpdate(), { name: 'Updating…' });
  await installing;
  assert.equal(alert.hidden, true);
  assert.equal(shownUpdate().name, 'Restart to update');

  answers.update_restart = () => { throw new Error('no processes left'); };
  await shownUpdate().act();
  assert.equal(alert.textContent, 'no processes left');
  assert.equal(shownUpdate().name, 'Restart to update');

  answers.update_restart = () => undefined;
  const restarting = shownUpdate().act();
  assert.deepEqual(shownUpdate(), { name: 'Restarting…' });
  await restarting;
  assert.equal(invoked.at(-1).name, 'update_restart');
  assert.deepEqual(shownUpdate(), { name: 'Restarting…' });
});
