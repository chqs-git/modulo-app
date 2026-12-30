import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newsBetween, snapshotOfStatus } from '../ui/attention/change.js';
import { API_VERSION, checkManifest } from '../ui/plugins/manifest.js';

const invoked = [];
globalThis.window = { __TAURI__: { core: { invoke: async (name, fields) => { invoked.push({ name, fields }); } }, path: {} } };
globalThis.localStorage = { getItem: () => null, setItem() {} };
globalThis.requestAnimationFrame = () => {};
globalThis.document = { createElement: (tag) => ({ tag, append() {}, replaceChildren(...children) { this.children = children; } }), querySelector: () => ({}) };

const { pluginApi } = await import('../ui/plugins/api.js');
const { startPlugin } = await import('../ui/plugins/start.js');
const { actions } = await import('../ui/commands/run.js');
const { layout } = await import('../ui/spaces/store.js');
const { paneAgentIcon, paneStatus, paneTitle } = await import('../ui/stage/paneTypes.js');
const { closeViewsExcept, focusPaneBody, openViewOf, paneBody, updateViews } = await import('../ui/stage/paneViews.js');

const manifest = { name: 'chat', version: '0.1.0', api: API_VERSION, script: 'src/main.js' };

test('a manifest says what is wrong with it', () => {
  checkManifest(manifest);
  checkManifest({ ...manifest, css: 'chat.css', helper: 'bin/helper' });
  for (const [fields, message] of [
    [{ name: 'My Chat' }, /name/],
    [{ api: '0' }, /“api” must be/],
    [{ version: 1 }, /“version” must be/],
    [{ script: undefined }, /“script” must be a file/],
    [{ script: '/etc/passwd' }, /“script” must be a file/],
    [{ script: 'https://example.test/x.js' }, /“script” must be a file/],
    [{ script: 'data:text/javascript,1' }, /“script” must be a file/],
    [{ script: '%2e%2e/main.js' }, /“script” must be a file/],
    [{ script: '..\\main.js' }, /“script” must be a file/],
    [{ css: 'a/../../b.css' }, /“css” must be a file/],
    [{ colour: 'red' }, /no field “colour”/],
  ]) assert.throws(() => checkManifest({ ...manifest, ...fields }), message);
  assert.throws(() => checkManifest(null), /must be an object/);
});

test('a plugin for another API version is refused before it runs', async () => {
  const load = () => assert.fail('it was loaded');
  const next = API_VERSION + 1;
  // A field only the next version knows must not hide the reason.
  await assert.rejects(startPlugin({ ...manifest, api: next, sound: 'ping' }, load),
    { message: `“chat” needs version ${next} of the plugin API, and this modulo has version ${API_VERSION}. Update modulo.` });
});

test('a plugin adds a pane type and a command', async () => {
  const pane = { id: 'p1', type: 'chat', options: { session: 'one' } };
  const seen = [];
  let modulo;
  assert.equal(paneTitle(pane), 'chat');
  assert.equal(paneStatus(pane), null);

  await startPlugin(manifest, async (script) => {
    assert.equal(script, manifest.script);
    return {
      activate(api) {
        modulo = api;
        api.panes.register({
          type: 'chat',
          title: ({ options }) => `Chat ${options.session}`,
          status: () => ({ state: 'blocked' }),
          open(opened) {
            seen.push(opened);
            return { focus: () => seen.push('focus'), update: ({ session }) => seen.push(session), close: () => seen.push('close') };
          },
        });
        api.commands.register({ id: 'chat.new', title: 'New chat', run: () => api.panes.open({ type: 'chat' }) });
      },
    };
  });

  assert.equal(paneTitle(pane), 'Chat one');
  assert.equal(paneStatus(pane).state, 'blocked');
  assert.equal(paneBody(pane), paneBody(pane));
  assert.equal(seen.length, 1);
  assert.equal(seen[0].element, paneBody(pane));
  assert.equal(openViewOf('web', 'p1'), undefined);
  focusPaneBody(pane);
  await seen[0].save({ session: 'two' });
  assert.deepEqual(invoked.find(({ name }) => name === 'spaces_edit').fields,
    { edit: { action: 'set_pane_options', pane: 'p1', options: { session: 'two' } } });
  updateViews([{ ...pane, options: { session: 'two' } }]);
  updateViews([{ ...pane, options: { session: 'three' } }]);
  closeViewsExcept(new Set(['p1']));
  closeViewsExcept(new Set());
  assert.deepEqual(seen.slice(1), ['focus', 'three', 'close']);

  layout.spaces = [{ id: 's1', tabs: [{ id: 't1', layout: pane }] }];
  invoked.length = 0;
  await actions['chat.new']();
  assert.deepEqual(invoked.find(({ name }) => name === 'spaces_edit').fields,
    { edit: { action: 'split_pane', target: 'p1', side: 'right', pane: { type: 'chat', options: {} } } });
  assert.throws(() => modulo.panes.register({ type: 'chat' }), /already a pane type/);
  assert.throws(() => modulo.commands.register({ id: 'tab.new' }), /already a command/);
});

test('a status a plugin reports is news', () => {
  const at = (state) => snapshotOfStatus(state && { state });
  assert.equal(newsBetween(at('working'), at('blocked')), 'needs you');
  assert.equal(newsBetween(at('working'), at('done')), 'finished');
  assert.equal(newsBetween(at(null), at('idle')), null);
});

const editsSent = () => invoked.filter(({ name }) => name === 'spaces_edit').map(({ fields }) => fields.edit);
const place = (...panes) => { layout.spaces = [{ id: 's1', name: 'Work', tabs: panes.map((pane) => ({ id: `t-${pane.id}`, layout: pane })) }]; };

test('a pane is not told about its own saves, also while more are on their way', async () => {
  const updates = [];
  let opened;
  pluginApi.panes.register({ type: 'draft', title: () => 'Draft', open(pane) { opened = pane; return { update: (options) => updates.push(options) }; } });
  const pane = (options) => ({ id: 'd1', type: 'draft', options });
  paneBody(pane({ b: 1, a: { y: 1, x: 2 } }));
  const saves = [opened.save({ text: 'h' }), opened.save({ text: 'he' })];
  updateViews([pane({ a: { x: 2, y: 1 }, b: 1, text: 'h' })]);
  await Promise.all(saves);
  updateViews([pane({ a: { x: 2, y: 1 }, b: 1, text: 'he' })]);
  assert.deepEqual(updates, []);
  updateViews([pane({ a: { x: 2, y: 1 }, b: 2, text: 'he' })]);
  assert.equal(updates.length, 1);
});

test('a pane type that throws leaves the rest working', () => {
  const fail = () => { throw new Error('oops'); };
  pluginApi.panes.register({ type: 'broken', title: fail, icon: fail, status: fail, open: fail });
  pluginApi.panes.register({ type: 'fragile', title: () => 'Fragile', open: () => ({ focus: fail, update: fail, close: fail }) });
  const broken = { id: 'b1', type: 'broken', options: {} };
  const fragile = { id: 'f1', type: 'fragile', options: {} };
  assert.equal(paneTitle(broken), 'broken');
  assert.match(paneAgentIcon(broken), /bot$/);
  assert.equal(paneStatus(broken), null);
  assert.match(paneBody(broken).children[0].textContent, /oops/);
  paneBody(fragile);
  focusPaneBody(fragile);
  updateViews([{ ...fragile, options: { a: 1 } }]);
  closeViewsExcept(new Set());
  assert.equal(openViewOf('fragile', 'f1'), undefined);
});

test('the first change after a plugin starts is news', () => {
  let state = 'working';
  place({ id: 'n1', type: 'late', options: {} });
  pluginApi.refresh();
  pluginApi.panes.register({ type: 'late', title: () => 'Late', status: () => ({ state }), open() {} });
  invoked.length = 0;
  state = 'blocked';
  pluginApi.refresh();
  assert.equal(invoked.find(({ name }) => name === 'notify_in_background').fields.title, 'Late needs you');
});

test('a web pane given another address is told to open it', async () => {
  place({ id: 'w1', type: 'web', options: { url: 'https://a.test/' } }, { id: 'n1', type: 'late', options: {} });
  invoked.length = 0;
  await pluginApi.panes.update('w1', { url: 'https://b.test/' });
  await pluginApi.panes.update('n1', { url: 'x' });
  const [web, other] = editsSent().map(({ options }) => options);
  assert.equal(web.sent.url, 'https://b.test/');
  assert.deepEqual(other, { url: 'x' });
});
