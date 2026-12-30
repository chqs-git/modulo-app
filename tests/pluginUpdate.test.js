import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

const alert = {};
const invoked = [];
const answers = { plugins_go_back: () => true };
const invoke = async (name, fields) => { invoked.push({ name, ...fields }); return answers[name]?.(fields); };
globalThis.window = { __TAURI__: { core: { Channel: class {}, invoke }, path: {} } };
globalThis.localStorage = { getItem: () => null, setItem() {} };
globalThis.requestAnimationFrame = () => {};
globalThis.document = { styleSheets: [{ cssRules: [{ selectorText: ':root', style: [] }] }], querySelector: () => alert, documentElement: { style: { setProperty() {}, removeProperty() {} }, dataset: {} } };
globalThis.addEventListener = () => {};

// Stands in for the app, which serves the files of a plugin.
let script = '';
registerHooks({
  resolve: (address, context, next) => (address.startsWith('/plugin-files/')
    ? { url: `data:text/javascript,${encodeURIComponent(script)}//${address}`, shortCircuit: true }
    : next(address, context)),
});

const { setPluginOn } = await import('../ui/plugins/loader.js');
const about = (name) => invoked.filter((call) => call.name === name).map(({ plugin, stamp }) => ({ plugin, stamp }));

async function load(stamp, source) {
  script = source;
  const manifest = JSON.stringify({ name: 'chat', version: stamp, api: 1, script: 'main.js' });
  answers.plugins_list = () => [{ name: 'chat', folder: '/chat', isShipped: false, stamp, manifest }];
  answers.config_read = () => '{}';
  invoked.length = 0;
  await setPluginOn('chat', true);
  await new Promise((resolve) => { setTimeout(resolve, 50); });
}

test('an update is confirmed once it started, and undone when it does not', async () => {
  await load('one', 'export function activate(modulo) { globalThis.modulo = modulo; }');
  assert.deepEqual(about('plugins_confirm'), [{ plugin: 'chat', stamp: 'one' }]);

  await load('two', 'export function activate() { throw new Error("broken"); }');
  assert.deepEqual(about('plugins_go_back'), [{ plugin: 'chat', stamp: 'two' }]);
  assert.deepEqual(about('plugins_confirm'), []);
  assert.match(alert.textContent, /old version is back: broken/);
});
