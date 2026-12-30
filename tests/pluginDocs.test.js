import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

globalThis.window = { __TAURI__: { core: { Channel: class {}, invoke: async () => undefined }, path: {} } };
globalThis.localStorage = { getItem: () => null, setItem() {} };
globalThis.requestAnimationFrame = () => {};

const { actions } = await import('../ui/commands/run.js');
const { pluginApi } = await import('../ui/plugins/api.js');
const { readManifest } = await import('../ui/plugins/manifest.js');
const { createRun } = await import('../ui/plugins/run.js');
const { startPlugin } = await import('../ui/plugins/start.js');
const { paneTypeOf } = await import('../ui/stage/paneTypes.js');

const plugins = new URL('../plugins/', import.meta.url);
const read = (path) => readFileSync(new URL(path, plugins), 'utf8');

test('the template runs on this version of the API', async () => {
  const { script, css } = readManifest('template', read('template/plugin.json'));
  assert.ok(read(`template/${css}`));
  const problems = [];
  const run = createRun('template', { log() {}, whenFailed: (problem) => problems.push(problem) });
  await startPlugin(run, () => import(new URL(`template/${script}`, plugins)));
  assert.deepEqual(problems, []);
  assert.ok(paneTypeOf({ type: 'template' }));
  assert.ok(actions['template.new']);
  run.end();
});

test('the guide and the types name everything in the API', () => {
  const [guide, types] = [read('GUIDE.md'), read('api.d.ts')];
  const code = [...guide.matchAll(/```[^]*?```|`[^`\n]+`/g)].join('\n');
  const names = (text) => new Set(text.match(/\w+/g));
  const missingFrom = (text, wanted) => wanted.filter((name) => !names(text).has(name));

  const api = pluginApi(createRun('docs', { log() {}, whenFailed() {} }));
  const calls = Object.entries(api).flatMap(([name, part]) => [name, ...(typeof part === 'object' ? Object.keys(part) : [])]);
  assert.deepEqual(missingFrom(types, calls), []);

  const members = [...types.matchAll(/^ +(?:readonly )?(\w+)\??[(<:]/gm)].map(([, name]) => name);
  assert.ok(members.length > 40);
  assert.deepEqual(missingFrom(code, members), []);
});
