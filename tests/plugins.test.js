import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newsBetween, snapshotOfStatus } from '../ui/attention/change.js';
import { API_VERSION, checkManifest, readManifest } from '../ui/plugins/manifest.js';

const invoked = [];
let answer = () => undefined;
globalThis.window = { __TAURI__: { core: { Channel: class {}, invoke: async (name, fields) => { invoked.push({ name, fields }); return answer(name, fields); } }, path: {} } };
globalThis.localStorage = { getItem: () => null, setItem() {} };
globalThis.requestAnimationFrame = () => {};
globalThis.document = { createElement: (tag) => ({ tag, append() {}, replaceChildren(...children) { this.children = children; }, replaceWith(next) { this.replacedBy = next; } }), querySelector: () => ({}) };

const { pluginApi } = await import('../ui/plugins/api.js');
const { findGivenFrame } = await import('../ui/html/givenFrames.js');
const { createRun } = await import('../ui/plugins/run.js');
const { startPlugin } = await import('../ui/plugins/start.js');
const { actions } = await import('../ui/commands/run.js');
const { paneMenu } = await import('../ui/menus/paneMenu.js');
const { layout } = await import('../ui/spaces/store.js');
const { selectPane } = await import('../ui/spaces/selection.js');
const { replaceTerminals } = await import('../ui/terminals/model.js');
const { paneAgentIcon, paneStatus, paneTitle } = await import('../ui/stage/paneTypes.js');
const { closeViewsExcept, dropOnPaneBody, focusPaneBody, openViewOf, paneBody, restyleViews, updateViews } = await import('../ui/stage/paneViews.js');

function newRun(name = 'test') {
  const logged = [];
  const problems = [];
  return Object.assign(createRun(name, { log: (text) => logged.push(text), whenFailed: (problem) => problems.push(problem) }), { logged, problems });
}

const testApi = pluginApi(newRun());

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

test('a plugin for another API version is refused', () => {
  const next = API_VERSION + 1;
  // A field only the next version knows must not hide the reason.
  assert.throws(() => readManifest('chat', JSON.stringify({ ...manifest, api: next, sound: 'ping' })),
    { message: `“chat” needs version ${next} of the plugin API, and this modulo has version ${API_VERSION}. Update modulo.` });
});

test('a plugin made for version 0 still runs', () => {
  assert.equal(readManifest('chat', JSON.stringify({ ...manifest, api: 0 })).api, 0);
});

test('a plugin adds a pane type and a command', async () => {
  const pane = { id: 'p1', type: 'chat', options: { session: 'one' } };
  const seen = [];
  let modulo;
  assert.equal(paneTitle(pane), 'chat');
  assert.equal(paneStatus(pane), null);

  const run = newRun('chat');
  await startPlugin(run, async () => ({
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
  }));
  assert.deepEqual(run.problems, []);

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

test('splitting offers a terminal, a web page and the plugin panes that ask for it', async () => {
  const pane = { id: 'p1', type: 'web', options: {} };
  const space = { id: 's1', tabs: [{ id: 't1', layout: pane }] };
  layout.spaces = [space];
  const choices = () => paneMenu(space, pane)[0].grid.find(({ label }) => label === 'Split down').items[0].bar;
  const run = newRun('notes');
  const api = pluginApi(run);
  const type = { title: () => 'Notes', open() {} };
  api.panes.register({ ...type, type: 'quiet' });
  api.panes.register({ ...type, type: 'notes', split: { label: 'Notes', options: () => ({ folder: '/work' }) } });
  assert.throws(() => api.panes.register({ ...type, type: 'nameless', split: {} }), /needs a “label”/);
  assert.deepEqual(choices().map(({ label }) => label), ['Terminal', 'Web', 'Notes']);

  for (const [index, added] of [[1, { type: 'web', options: { url: '' } }], [2, { type: 'notes', options: { folder: '/work' } }]]) {
    invoked.length = 0;
    await choices()[index].act();
    assert.deepEqual(invoked.find(({ name }) => name === 'spaces_edit').fields,
      { edit: { action: 'split_pane', target: 'p1', side: 'down', pane: added } });
  }
  run.end();
  assert.deepEqual(choices().map(({ label }) => label), ['Terminal', 'Web']);
});

test('the current folder is that of the focused terminal, or else of its space', () => {
  const pane = (id, type, options = {}) => ({ node: { id, type, options } });
  const terminal = (id, address) => pane(id, 'terminal', { terminal: address });
  const space = (id, folder, children) => ({ id, folder, tabs: [{ id: `${id}-tab`, layout: { children } }] });
  replaceTerminals([
    { address: 't1', cwd: '/first' },
    { address: 't2', cwd: '/started', foreground: { cwd: '/moved' } },
    { address: 'vps/t1', cwd: '/remote' },
  ]);
  layout.spaces = [];
  assert.equal(testApi.currentFolder(), null);
  layout.spaces = [
    space('mixed', '/set', [terminal('first', 't1'), terminal('moved', 't2'), terminal('remote', 'vps/t1'), pane('web', 'web')]),
    space('away', '/set', [terminal('away-terminal', 'vps/t1'), pane('away-web', 'web')]),
    space('set', '/set', [pane('set-web', 'web')]),
    space('empty', '', [pane('empty-web', 'web')]),
  ];
  for (const [id, folder] of Object.entries({
    first: '/first', moved: '/moved', remote: null, web: '/first', 'away-web': null, 'set-web': '/set', 'empty-web': null,
  })) {
    selectPane(id);
    assert.equal(testApi.currentFolder(), folder, id);
  }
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
  testApi.panes.register({ type: 'draft', title: () => 'Draft', open(pane) { opened = pane; return { update: (options) => updates.push(options) }; } });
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

const fail = () => { throw new Error('oops'); };

test('a plugin that throws while it draws is turned off, and the rest goes on', async () => {
  const [broken, fine] = [newRun('broken'), newRun('fine')];
  await startPlugin(broken, async () => ({
    activate({ panes, commands }) {
      commands.register({ id: 'broken.new', title: 'New', run() {} });
      panes.register({ type: 'broken', title: fail, icon: fail, status: fail, open: fail });
    },
  }));
  pluginApi(fine).panes.register({ type: 'fine', title: () => 'Fine', open: () => ({}) });
  const pane = { id: 'b1', type: 'broken', options: {} };
  assert.equal(paneTitle(pane), 'broken');
  assert.equal(paneStatus(pane), null);
  assert.match(paneAgentIcon(pane), /bot$/);
  assert.match(paneBody(pane).children[0].textContent, /“broken” was turned off: oops/);
  assert.deepEqual(broken.problems, ['oops']);
  assert.match(broken.logged[0], /oops[^]*plugins\.test\.js/);
  assert.equal(actions['broken.new'], undefined);
  assert.throws(() => pluginApi(broken).panes.register({ type: 'late', title: fail, open: fail }), /no longer running/);
  assert.equal(paneTitle({ type: 'fine' }), 'Fine');
  assert.deepEqual(fine.problems, []);
});

test('a plugin that throws in a callback is turned off', async () => {
  for (const callback of ['open', 'focus', 'update', 'close']) {
    const run = newRun(callback);
    const type = `fragile-${callback}`;
    const view = { [callback]: fail };
    pluginApi(run).panes.register({ type, title: () => 'Fragile', open: callback === 'open' ? fail : () => view });
    const pane = { id: type, type, options: {} };
    paneBody(pane);
    focusPaneBody(pane);
    updateViews([{ ...pane, options: { a: 1 } }]);
    closeViewsExcept(new Set());
    assert.deepEqual(run.problems, ['oops'], callback);
    assert.equal(openViewOf(type, type), undefined);
  }
  for (const act of [fail, async () => fail()]) {
    const run = newRun();
    pluginApi(run).commands.register({ id: 'fragile.run', title: 'Fail', run: act });
    await actions['fragile.run']();
    assert.deepEqual(run.problems, ['oops']);
  }
});

test('a reload keeps open panes, and a broken one says why', async () => {
  const pane = { id: 'r1', type: 'notes', options: { text: 'kept' } };
  const seen = [];
  const version = (name) => async () => ({
    activate(api) {
      api.panes.register({ type: 'notes', title: () => name, open: ({ options }) => { seen.push(name, options.text); return { close: fail }; } });
      return () => seen.push(`${name} ended`);
    },
  });
  const [first, second, third, fourth, fifth] = Array.from({ length: 5 }, () => newRun('notes'));
  await startPlugin(first, version('one'));
  const body = paneBody(pane);
  await startPlugin(second, version('two'), first);
  updateViews([pane]);
  assert.deepEqual(seen, ['one', 'kept', 'one ended', 'two', 'kept']);
  assert.equal(body.replacedBy, paneBody(pane));

  await startPlugin(third, fail, second);
  assert.match(paneBody(pane).children[0].textContent, /turned off: oops/);
  await startPlugin(fourth, async () => { throw new Error('worse'); }, third);
  assert.match(paneBody(pane).children[0].textContent, /turned off: worse/);
  await startPlugin(fifth, version('five'), fourth);
  assert.equal(paneTitle(pane), 'five');
  assert.deepEqual([first, second, fifth].flatMap(({ problems }) => problems), []);
});

test('a version that never finishes loading does not block the next one', async () => {
  const api = (title) => async () => ({ activate: (modulo) => modulo.panes.register({ type: 'slow', title: () => title, open() {} }) });
  const [first, stuck, last] = [newRun(), newRun(), newRun()];
  await startPlugin(first, api('one'));
  let finish;
  const waiting = startPlugin(stuck, () => new Promise((resolve) => { finish = resolve; }), first);
  assert.equal(paneTitle({ type: 'slow' }), 'one');
  await startPlugin(last, api('three'), stuck);
  finish(await api('two')());
  await waiting;
  assert.equal(paneTitle({ type: 'slow' }), 'three');
  assert.deepEqual([first, stuck, last].flatMap(({ problems }) => problems), []);
});

test('a manifest is read from the folder it names', () => {
  assert.equal(readManifest('chat', JSON.stringify(manifest)).script, manifest.script);
  assert.throws(() => readManifest('chat', null), /no plugin\.json/);
  assert.throws(() => readManifest('chat', '{'), /plugin\.json: /);
  assert.throws(() => readManifest('talk', JSON.stringify(manifest)), /must be named “chat”/);
});

test('the first change after a plugin starts is news', () => {
  let state = 'working';
  place({ id: 'n1', type: 'late', options: {} });
  testApi.refresh();
  testApi.panes.register({ type: 'late', title: () => 'Late', status: () => ({ state }), open() {} });
  invoked.length = 0;
  state = 'blocked';
  testApi.refresh();
  assert.equal(invoked.find(({ name }) => name === 'notify_in_background').fields.title, 'Late needs you');
});

test('a web pane given another address is told to open it', async () => {
  place({ id: 'w1', type: 'web', options: { url: 'https://a.test/' } }, { id: 'n1', type: 'late', options: {} });
  invoked.length = 0;
  await testApi.panes.update('w1', { url: 'https://b.test/' });
  await testApi.panes.update('n1', { url: 'x' });
  const [web, other] = editsSent().map(({ options }) => options);
  assert.equal(web.sent.url, 'https://b.test/');
  assert.deepEqual(other, { url: 'x' });
});

test('an old view that fails after a reload does not turn off the new version', async () => {
  const pane = { id: 'o1', type: 'canvas', options: {} };
  const version = (view) => async () => ({ activate: ({ panes }) => panes.register({ type: 'canvas', title: () => 'Canvas', open: () => view }) });
  const [first, second] = [newRun(), newRun()];
  await startPlugin(first, version({ restyle: fail }));
  paneBody(pane);
  await startPlugin(second, version({}), first);
  restyleViews();
  assert.deepEqual([...first.problems, ...second.problems], []);
  assert.ok(!second.isOver());
});

test('a pane that is reloaded while it saves keeps what it saved', async () => {
  const seen = [];
  const version = async () => ({
    activate: ({ panes }) => panes.register({
      type: 'saving', title: () => 'Saving', open(opened) { seen.push(opened); return { update: () => seen.push('update') }; },
    }),
  });
  const [first, second] = [newRun(), newRun()];
  const pane = (text) => ({ id: 's1', type: 'saving', options: { text } });
  await startPlugin(first, version);
  paneBody(pane('old'));
  const saved = seen[0].save({ text: 'new' });
  await startPlugin(second, version, first);
  updateViews([pane('old')]);
  assert.equal(seen[1].options.text, 'new');
  await saved;
  updateViews([pane('new')]);
  assert.equal(seen.length, 2);
});

test('an error without a message still counts', () => {
  for (const error of [new Error(), '', undefined]) {
    const run = newRun();
    run.fail(error);
    assert.ok(run.problems[0]);
  }
});

test('news is told once, also when a plugin fails while it is asked', () => {
  let state = 'working';
  let isBroken = false;
  const run = newRun();
  testApi.panes.register({ type: 'steady', title: () => 'Steady', status: () => ({ state }), open() {} });
  pluginApi(run).panes.register({ type: 'shaky', title: () => 'Shaky', status: () => (isBroken ? fail() : null), open() {} });
  place({ id: 'k1', type: 'steady', options: {} }, { id: 'k2', type: 'shaky', options: {} });
  testApi.refresh();
  invoked.length = 0;
  state = 'blocked';
  isBroken = true;
  testApi.refresh();
  assert.deepEqual(run.problems, ['oops']);
  assert.equal(invoked.filter(({ name }) => name === 'notify_in_background').length, 1);
});

test('a helper is heard in order, and asked one thing at a time', async () => {
  const run = Object.assign(newRun('chat'), { helper: 'bin/helper' });
  const heard = [];
  invoked.length = 0;
  answer = (name) => (name === 'helper_connect' ? 4 : undefined);
  const helper = pluginApi(run).helpers.connect('p1', {
    after: 7,
    onMessage: ({ n }, position) => heard.push(`${n} at ${position}`),
    onCaughtUp: (isRunning) => heard.push(`caught up ${isRunning}`),
    onExit: () => heard.push('exit'),
  });
  const { heard: channel, after } = invoked[0].fields;
  assert.equal(after, 7);

  channel.onmessage({ type: 'lines', lines: [{ text: '{"n":1}', position: 8 }, { text: 'oops', position: 13 }, { text: '{"n":2}', position: 21 }] });
  channel.onmessage({ type: 'caughtUp', isRunning: true });
  channel.onmessage({ type: 'exited' });
  assert.deepEqual(heard, ['1 at 8', '2 at 21', 'caught up true', 'exit']);
  assert.match(run.logged[0], /not JSON: oops/);

  helper.start({ args: ['--resume'], folder: '/work' });
  helper.send({ text: 'a\nb' });
  await helper.send(2);
  assert.deepEqual(invoked.slice(1).map(({ name, fields }) => [name, fields]), [
    ['helper_start', { pane: 'p1', plugin: 'chat', program: 'bin/helper', args: ['--resume'], folder: '/work' }],
    ['helper_send', { pane: 'p1', line: '{"text":"a\\nb"}' }],
    ['helper_send', { pane: 'p1', line: '2' }],
  ]);

  run.end();
  channel.onmessage({ type: 'exited' });
  await new Promise(setImmediate);
  assert.equal(heard.length, 4);
  assert.deepEqual(invoked.at(-1), { name: 'helper_disconnect', fields: { connection: 4 } });
  answer = () => undefined;
});

test('a message that cannot be sent rejects, and the next one still goes', async () => {
  const run = Object.assign(newRun('chat'), { helper: 'bin/helper' });
  const helper = pluginApi(run).helpers.connect('p1');
  answer = (name) => { if (name === 'helper_send') throw { kind: 'not_running', message: 'not running' }; };
  await assert.rejects(helper.send(1), /not running/);
  answer = () => undefined;
  await helper.send(2);
  assert.throws(() => pluginApi(newRun('bare')).helpers.connect('p1'), /no “helper”/);
});

test('a listener that throws turns the plugin off', () => {
  const run = Object.assign(newRun('chat'), { helper: 'bin/helper' });
  invoked.length = 0;
  pluginApi(run).helpers.connect('p1', { onMessage: fail });
  invoked[0].fields.heard.onmessage({ type: 'lines', lines: [{ text: '1', position: 2 }, { text: '2', position: 4 }] });
  return new Promise(setImmediate).then(() => assert.deepEqual(run.problems, ['oops']));
});

const helperOf = (listeners) => pluginApi(Object.assign(newRun('chat'), { helper: 'bin/helper' })).helpers.connect('p1', listeners);
const asked = () => invoked.map(({ name }) => name.replace('helper_', ''));

test('stop takes back a waiting start, and the next start waits for it', async () => {
  invoked.length = 0;
  let endSend;
  let endStop;
  answer = (name) => {
    if (name === 'helper_send') return new Promise((resolve, reject) => { endSend = reject; });
    if (name === 'helper_stop') return new Promise((resolve) => { endStop = resolve; });
    return undefined;
  };
  const helper = helperOf();
  const stuck = helper.send(1).catch(({ message }) => message);
  const takenBack = helper.start();
  await new Promise(setImmediate);
  const stopped = helper.stop();
  const next = helper.start();
  await new Promise(setImmediate);
  assert.deepEqual(asked(), ['connect', 'send', 'stop']);
  endSend({ message: 'gone' });
  assert.equal(await stuck, 'gone');
  await new Promise(setImmediate);
  assert.deepEqual(asked(), ['connect', 'send', 'stop']);
  endStop();
  await Promise.all([takenBack, stopped, next]);
  assert.deepEqual(asked(), ['connect', 'send', 'stop', 'start']);
  answer = () => undefined;
});

test('stop waits for a start that is under way', async () => {
  invoked.length = 0;
  let endStart;
  answer = (name) => (name === 'helper_start' ? new Promise((resolve) => { endStart = resolve; }) : undefined);
  const helper = helperOf();
  const started = helper.start();
  await new Promise(setImmediate);
  const stopped = helper.stop();
  await new Promise(setImmediate);
  assert.deepEqual(asked(), ['connect', 'start']);
  endStart();
  await Promise.all([started, stopped]);
  assert.deepEqual(asked(), ['connect', 'start', 'stop']);
  answer = () => undefined;
});

test('a connection that fails is tried again, before anything is sent', async () => {
  invoked.length = 0;
  answer = () => { if (invoked.length === 1) throw { kind: 'disconnected', message: 'lost' }; };
  await helperOf().start();
  assert.deepEqual(asked(), ['connect', 'connect', 'start']);

  answer = () => { throw { kind: 'closed', message: 'this pane is closed' }; };
  await assert.rejects(helperOf().start(), /closed/);
  answer = () => undefined;
});

test('a log that cannot be read turns the plugin off', () => {
  const run = Object.assign(newRun('chat'), { helper: 'bin/helper' });
  invoked.length = 0;
  pluginApi(run).helpers.connect('p1');
  invoked[0].fields.heard.onmessage({ type: 'failed', message: 'no log' });
  assert.deepEqual(run.problems, ['no log']);
});

test('dropped files go only to a pane that takes them', () => {
  const dropped = [];
  testApi.panes.register({ type: 'takes-files', title: () => '', open: () => ({ drop: (paths) => dropped.push(...paths) }) });
  testApi.panes.register({ type: 'takes-none', title: () => '', open: () => ({}) });
  paneBody({ id: 'takes-files', type: 'takes-files' });
  paneBody({ id: 'takes-none', type: 'takes-none' });

  assert.equal(dropOnPaneBody('takes-files', ['/a.png']), true);
  assert.equal(dropOnPaneBody('takes-none', ['/b.png']), false);
  assert.equal(dropOnPaneBody('not open', ['/c.png']), false);
  assert.deepEqual(dropped, ['/a.png']);
});

test('a run forgets what was taken back before it ended', () => {
  const run = newRun();
  const ended = [];
  run.whenOver(() => ended.push('kept'));
  run.whenOver(() => ended.push('forgotten'))();
  run.end();
  assert.deepEqual(ended, ['kept']);
});

test('a frame reports its forms, and is taken back when the plugin ends', async () => {
  const usual = globalThis.document;
  const windowOf = { sent: [], postMessage(message) { this.sent.push(message); } };
  globalThis.document = {
    createElement: (tag) => ({ tag, style: {}, contentWindow: windowOf, setAttribute() {}, append() {}, closest: () => null, remove() { this.isRemoved = true; }, replaceChildren() {} }),
    documentElement: {}, styleSheets: [{ cssRules: [{ selectorText: ':root', style: [] }] }],
  };
  globalThis.getComputedStyle = () => ({ colorScheme: 'light' });
  invoked.length = 0;
  answer = (name) => (name === 'html_give' ? 7 : undefined);
  const run = newRun();
  const submitted = [];
  assert.throws(() => pluginApi(run).frames.open({}), /needs its “html”/);
  const frame = pluginApi(run).frames.open({ html: '<form>', onSubmit: (values) => submitted.push(values) });
  await new Promise(setImmediate);

  const { view } = findGivenFrame(windowOf);
  assert.equal(view.frame.src, 'modulo-pane://localhost/given/7');
  view.react({ type: 'state', values: { a: 'typed' } });
  view.react({ type: 'values', values: { a: 'typed more' } });
  view.react({ type: 'height', height: 120 });
  view.react({ type: 'submit', values: { a: 'sent' } });
  for (const values of [undefined, null, 'text', ['text'], { a: 1 }, { a: [{}] }]) view.react({ type: 'submit', values });
  view.react({ type: 'constructor' });
  view.react({ type: 'ready' });
  assert.equal(frame.element.style.height, '120px');
  assert.deepEqual(submitted, [{ a: 'sent' }]);
  assert.deepEqual(windowOf.sent.at(-1), { type: 'start', values: { a: 'typed more' } });

  run.end();
  await new Promise(setImmediate);
  assert.ok(frame.element.isRemoved);
  assert.equal(findGivenFrame(windowOf), undefined);
  assert.deepEqual(invoked.at(-1), { name: 'html_take_back', fields: { id: 7 } });
  answer = () => undefined;
  globalThis.document = usual;
});
