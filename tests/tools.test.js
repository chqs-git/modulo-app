import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

const invoked = [];
let answer = () => undefined;
const dialog = { replaceChildren(...children) { this.children = children; }, showModal() {}, close() {} };
globalThis.window = { __TAURI__: { core: { Channel: class {}, invoke: async (name, fields) => { invoked.push({ name, fields }); return answer(name, fields); } }, path: {} } };
globalThis.localStorage = { getItem: () => null, setItem() {} };
globalThis.requestAnimationFrame = () => {};
globalThis.document = { createElement: (tag) => ({ tag, dataset: {}, append() {}, replaceChildren() {} }), querySelector: () => dialog };

const { actions } = await import('../ui/commands/run.js');
const { closeDialog } = await import('../ui/lib/dialog.js');
const { pluginApi } = await import('../ui/plugins/api.js');
const { createRun } = await import('../ui/plugins/run.js');
const { selectSpace } = await import('../ui/spaces/selection.js');
const { layout } = await import('../ui/spaces/store.js');
const { registerTool, removeTool } = await import('../ui/tools/registry.js');
const { endToolsOf } = await import('../ui/tools/ending.js');
const { shownTool, toggleTool } = await import('../ui/tools/shown.js');

const spaces = ['one', 'two'].map((id) => ({ id, name: '', folder: `/${id}`, tabs: [] }));
let tools = [];
let lastId = 0;

function applyEdit({ action, space, pane }) {
  if (action === 'close_pane') tools = tools.filter((tool) => tool.pane.id !== pane);
  if (action !== 'open_tool') return null;
  const open = tools.find((tool) => tool.space === space && tool.pane.type === pane.type);
  if (open) return open.pane.id;
  lastId += 1;
  tools = [...tools, { space, pane: { id: `p${lastId}`, ...pane } }];
  return `p${lastId}`;
}

answer = (name, fields) => {
  if (name === 'spaces_read') return { spaces, tools, hidden: {}, unplaced: [] };
  return name === 'spaces_edit' ? applyEdit(fields.edit) : undefined;
};

const problems = [];
const run = createRun('tools', { log() {}, whenFailed: (problem) => problems.push(problem) });
const modulo = pluginApi(run);
const open = () => ({});
modulo.tools.register({ type: 'state', title: 'State', options: ({ folder }) => ({ folder }), open });
modulo.tools.register({ type: 'notes', title: 'Notes', keep: true, open });
modulo.tools.register({ type: 'data', title: 'Data', scope: 'global', keep: true, open });

const shownIn = (id) => shownTool(spaces.find((space) => space.id === id))?.tool.type;

beforeEach(async () => {
  for (const id of ['one', 'two']) {
    selectSpace(id);
    while (shownIn(id)) await toggleTool(shownIn(id));
  }
  tools = [];
  Object.assign(layout, { spaces, tools });
  selectSpace('one');
});

test('a tool that is not kept is ended when it closes, and starts anew', async () => {
  await toggleTool('state');
  assert.equal(shownIn('one'), 'state');
  assert.equal(shownIn('two'), undefined);
  const [first] = tools;
  assert.deepEqual(first, { space: 'one', pane: { id: first.pane.id, type: 'tool:state', options: { folder: '/one' } } });
  await actions['state.toggle']();
  assert.equal(shownIn('one'), undefined);
  assert.deepEqual(tools, []);
  await toggleTool('state');
  assert.notEqual(tools[0].pane.id, first.pane.id);
});

test('a kept tool is only hidden, and every space has its own', async () => {
  await toggleTool('notes');
  const { id } = tools[0].pane;
  await toggleTool('notes');
  assert.equal(shownIn('one'), undefined);
  await toggleTool('notes');
  assert.deepEqual(tools.map(({ pane }) => pane.id), [id]);
  selectSpace('two');
  await toggleTool('notes');
  assert.deepEqual(tools.map(({ space }) => space), ['one', 'two']);
});

test('a global tool stays when the space changes, and gives way to another', async () => {
  await toggleTool('data');
  assert.deepEqual([shownIn('one'), shownIn('two')], ['data', 'data']);
  selectSpace('two');
  await toggleTool('state');
  assert.deepEqual([shownIn('one'), shownIn('two')], [undefined, 'state']);
  await toggleTool('data');
  assert.deepEqual(tools.map(({ space, pane }) => [space, pane.type]), [[null, 'tool:data']]);
});

test('turning a plugin off ends its tools, and stops the helper of those that are kept', async () => {
  await toggleTool('state');
  selectSpace('two');
  await toggleTool('notes');
  const kept = tools.find(({ space }) => space === 'two');
  invoked.length = 0;
  const stopped = () => invoked.filter(({ name }) => name === 'helper_stop').map(({ fields }) => fields.pane);
  const isOff = (plugin) => plugin === 'tools';
  await endToolsOf(isOff);
  assert.deepEqual(tools, [kept]);
  await endToolsOf(isOff);
  assert.deepEqual(stopped(), [kept.pane.id]);
  await endToolsOf(() => false);
  assert.deepEqual(tools, [kept]);
  await endToolsOf(isOff);
  assert.deepEqual(stopped(), [kept.pane.id, kept.pane.id]);
});

test('a tool that got another scope while it was shown is no longer shown', async () => {
  const definition = { type: 'moved', title: 'Moved', open };
  registerTool({ ...definition, scope: 'global' }, 'other');
  await toggleTool('moved');
  assert.equal(shownIn('two'), 'moved');
  removeTool('moved');
  registerTool(definition, 'other');
  assert.equal(shownTool(undefined), undefined);
  assert.equal(shownIn('one'), undefined);
  removeTool('moved');
});

test('a tool with a wrong or taken description is refused', () => {
  assert.throws(() => modulo.tools.register({ type: 'state', title: 'State', open }), /already a tool/);
  assert.throws(() => modulo.tools.register({ type: 'x', title: 'X', scope: 'tab', open }), /“scope”/);
  assert.throws(() => modulo.tools.register({ type: 'x', title: 'X' }), /“open”/);
});

test('a dialog tells once that it closed, whoever closed it', () => {
  const closed = [];
  const show = (name) => modulo.dialogs.open({ title: name, element: {}, onClose: () => closed.push(name) });
  const first = show('first');
  const second = show('second');
  assert.deepEqual(closed, ['first']);
  first.close();
  assert.deepEqual(closed, ['first']);
  closeDialog();
  second.close();
  assert.deepEqual(closed, ['first', 'second']);
});

test('the tools go with their plugin', async () => {
  await toggleTool('notes');
  modulo.dialogs.open({ title: 'last', element: {} });
  run.end();
  assert.equal(shownIn('one'), undefined);
  assert.equal(actions['notes.toggle'], undefined);
  assert.deepEqual(problems, []);
});
