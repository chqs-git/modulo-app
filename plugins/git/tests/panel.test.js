import assert from 'node:assert/strict';
import { mock, test } from 'node:test';

import { activate } from '../main.js';
import { installPage } from './fakePage.js';

const settle = () => new Promise((resolve) => { setImmediate(resolve); });

async function openPanel(t, { folder = '/repo', isRunning = false, draft, sendError = null, ...saved } = {}) {
  mock.timers.enable({ apis: ['setInterval'] });
  t.after(() => mock.timers.reset());
  const seen = { saved: {}, sent: [], starts: 0, sendError };
  const element = installPage();
  if (draft) sessionStorage.setItem(`git.draft:${folder}`, draft);
  const deactivate = activate({
    tools: { register: (tool) => { seen.tool = tool; } },
    dialogs: {
      open(dialog) {
        seen.dialog = dialog;
        return { close() { seen.dialog = null; dialog.onClose(); } };
      },
    },
    helpers: {
      connect(id, listeners) {
        seen.listeners = listeners;
        return {
          start: async () => { seen.starts += 1; },
          send: async (message) => {
            if (seen.sendError) throw seen.sendError;
            seen.sent.push(message);
          },
        };
      },
    },
  });
  const save = (options) => Object.assign(seen.saved, options);
  const view = seen.tool.open({ id: 'p1', element, options: { folder, ...saved }, save });
  seen.listeners.onCaughtUp(isRunning);
  await settle();
  const find = (matches) => [...element.all(), ...(seen.dialog?.element.all() ?? [])].find(matches);
  return {
    seen, view, element, deactivate, find,
    button: (label) => find((part) => part.tag === 'button' && (part.ariaLabel ?? part.textContent) === label),
    fileButton: (name) => find((part) => part.className === 'git-file' && part.title === name),
    openDialog() {
      find((part) => part.tag === 'button' && part.textContent === 'Commit…').onclick();
      const form = seen.dialog.element;
      const part = (className) => form.all().find((each) => each.className === className);
      return { form, message: part('git-message'), textOf: (className) => part(className).textContent, submit: form.all().at(-1) };
    },
    textOf: (className) => find((part) => part.className === className).textContent,
    receive: (message, position = 10) => seen.listeners.onMessage(message, position),
    tick: () => mock.timers.tick(2000),
  };
}

const file = (name, side, letter = 'M') => ({ id: name, name, side, letter, origin: null });

function status(...files) {
  const counts = {};
  for (const { side } of files) counts[side] = (counts[side] ?? 0) + 1;
  return { kind: 'status', root: '/repo', branch: 'main', files, counts, head: { hash: 'abc1234', subject: 'Last one' } };
}

test('it is a tool of each space, in the folder of that space', async (t) => {
  const { tool } = (await openPanel(t)).seen;
  assert.deepEqual([tool.type, tool.scope, tool.keep], ['git', undefined, undefined]);
  assert.deepEqual(tool.options({ folder: '/repo', other: 1 }), { folder: '/repo' });
});

test('it shows that it is loading until the first answer', async (t) => {
  const { find, receive } = await openPanel(t);
  const skeleton = find(({ className }) => className === 'git-skeleton');
  assert.ok(!skeleton.hidden);
  receive(status());
  assert.ok(skeleton.hidden);
});

test('without a folder it says so and starts nothing', async (t) => {
  const { seen, textOf } = await openPanel(t, { folder: null });
  assert.equal(seen.starts, 0);
  assert.match(textOf('git-problem'), /no folder/);
});

test('it starts the helper once and looks again while it is on screen', async (t) => {
  const { seen, element, tick, deactivate } = await openPanel(t);
  assert.equal(seen.starts, 1);
  assert.deepEqual(seen.sent, [{ folder: '/repo', do: 'look', chosen: null, forget: ['status', 'diff', 'problem'] }]);
  tick();
  assert.equal(seen.sent.length, 2);
  element.isConnected = false;
  tick();
  assert.equal(seen.sent.length, 2);
  element.isConnected = true;
  deactivate();
  tick();
  assert.equal(seen.sent.length, 2);
});

test('a running helper is not started again', async (t) => {
  assert.equal((await openPanel(t, { isRunning: true })).seen.starts, 0);
});

test('choosing a file shows its diff, and ignores the diff of another', async (t) => {
  const { seen, receive, fileButton, textOf } = await openPanel(t);
  receive(status(file('a', 'unstaged'), file('b', 'untracked', '?')));
  fileButton('b').onclick();
  assert.deepEqual(seen.saved.chosen, { id: 'b', side: 'untracked' });
  assert.equal(fileButton('b').ariaPressed, 'true');
  receive({ kind: 'diff', id: 'a', side: 'unstaged', text: 'wrong', isCut: false });
  assert.equal(textOf('git-diff'), '');
  receive({ kind: 'diff', id: 'b', side: 'untracked', text: 'New file\n@@ -0,0 +1 @@\n+hi', isCut: true });
  assert.match(textOf('git-diff'), /\+hiToo long/);
});

test('the choice and the keyboard follow a file that is staged', async (t) => {
  const { seen, receive, button } = await openPanel(t);
  receive(status(file('a', 'unstaged'), file('b', 'unstaged')));
  button('Stage b').focus();
  button('Stage b').onclick();
  assert.deepEqual(seen.sent.at(-2), { folder: '/repo', do: 'stage', id: 'b' });
  receive(status(file('b', 'staged'), file('a', 'unstaged')));
  assert.equal(document.activeElement.title, 'b');
});

test('stage all and unstage all name no file', async (t) => {
  const { seen, receive, button } = await openPanel(t);
  receive(status(file('a', 'staged'), file('b', 'unstaged')));
  button('Stage all').onclick();
  button('Unstage all').onclick();
  const actions = seen.sent.filter((message) => message.do !== 'look');
  assert.deepEqual(actions, [{ folder: '/repo', do: 'stage', id: null }, { folder: '/repo', do: 'unstage', id: null }]);
});

test('one button stages all, and file buttons say what changed', async (t) => {
  const { receive, element, button } = await openPanel(t);
  receive(status(file('a', 'unstaged'), file('b', 'untracked', '?')));
  assert.equal(element.all().filter(({ textContent, tag }) => tag === 'button' && textContent === 'Stage all').length, 1);
  assert.ok(button('b, new'));
});

test('the first file is shown when none is chosen', async (t) => {
  const { seen, receive } = await openPanel(t);
  receive(status(file('b', 'untracked', '?'), file('a', 'staged')));
  assert.deepEqual(seen.saved.chosen, { id: 'a', side: 'staged' });
});

test('the commit dialog shows the last commit and what goes into the next', async (t) => {
  const { receive, openDialog, seen } = await openPanel(t);
  receive(status(file('a', 'unstaged')));
  const { form, textOf } = openDialog();
  assert.equal(textOf('git-last'), 'main  abc1234  Last one');
  assert.equal(textOf('git-hint'), 'Nothing is staged.');
  form.all().find(({ textContent, tag }) => tag === 'button' && textContent === 'Stage all').onclick();
  assert.deepEqual(seen.sent.at(-2), { folder: '/repo', do: 'stage', id: null });
  receive(status(file('a', 'staged')));
  assert.equal(textOf('git-list git-staged-list'), 'amodified');
  receive({ ...status(), head: null });
  assert.equal(textOf('git-last'), 'main  No commits yet');
});

test('a refused commit keeps the message and shows why, an accepted one closes the dialog', async (t) => {
  const { seen, receive, openDialog, textOf: textInPanel, tick } = await openPanel(t);
  receive(status(file('a', 'staged')));
  const { form, message, submit, textOf } = openDialog();
  assert.ok(submit.disabled);
  message.value = 'One\n\nTwo';
  message.oninput();
  assert.equal(submit.textContent, 'Commit 1 file');
  assert.equal(sessionStorage.getItem('git.draft:/repo'), 'One\n\nTwo');
  form.requestSubmit();
  assert.deepEqual(seen.sent.at(-2), { folder: '/repo', do: 'commit', message: 'One\n\nTwo' });
  assert.equal(submit.textContent, 'Committing…');
  const { length } = seen.sent;
  tick();
  assert.equal(seen.sent.length, length);

  receive({ kind: 'failed', action: 'commit', error: 'hook says no' });
  assert.equal(textOf('git-error'), 'Could not commit: hook says no');
  assert.equal(textInPanel('git-error'), '');
  assert.equal(message.value, 'One\n\nTwo');
  assert.ok(!submit.disabled);

  form.requestSubmit();
  receive({ kind: 'committed', message: 'One\n\nTwo' }, 77);
  assert.equal(seen.dialog, null);
  assert.equal(message.value, '');
  assert.equal(sessionStorage.getItem('git.draft:/repo'), '');
  assert.equal(seen.saved.position, 77);
});

test('a draft comes back, and closing the panel closes the dialog', async (t) => {
  const { seen, view, openDialog } = await openPanel(t, { draft: 'Half a mess' });
  assert.equal(openDialog().message.value, 'Half a mess');
  view.close();
  assert.equal(seen.dialog, null);
});

test('a message that cannot be sent leaves the draft and frees the button', async (t) => {
  const { seen, openDialog } = await openPanel(t, { draft: 'Keep' });
  const { form, message, submit, textOf } = openDialog();
  seen.sendError = new Error('not running');
  form.requestSubmit();
  await settle();
  assert.equal(message.value, 'Keep');
  assert.ok(!submit.disabled);
  assert.equal(textOf('git-error'), 'not running');
});

test('a helper that ended can be started again', async (t) => {
  const { seen, button, textOf } = await openPanel(t);
  seen.listeners.onExit();
  assert.match(textOf('git-problem'), /stopped/);
  button('Try again').onclick();
  await settle();
  assert.equal(seen.starts, 2);
});

test('another folder forgets the choice', async (t) => {
  const { seen, view, receive, fileButton } = await openPanel(t);
  receive(status(file('a', 'unstaged')));
  fileButton('a').onclick();
  view.update({ folder: '/other' });
  await settle();
  assert.equal(seen.saved.chosen, null);
  assert.equal(seen.sent.at(-1).folder, '/other');
});

test('it says that nothing changed, and how much is not listed', async (t) => {
  const { receive, textOf } = await openPanel(t);
  receive(status());
  assert.equal(textOf('git-hint'), 'Nothing changed.');
  receive({ ...status(file('a', 'untracked', '?')), counts: { untracked: 1200 } });
  assert.equal(textOf('git-hint'), '1199 more are not listed.');
});

test('a first request that fails is shown, and can be tried again', async (t) => {
  const { seen, find, button, textOf } = await openPanel(t, { sendError: new Error('herdr is away') });
  assert.match(textOf('git-problem'), /herdr is away/);
  assert.ok(find(({ className }) => className === 'git-skeleton').hidden);
  seen.sendError = null;
  button('Try again').onclick();
  await settle();
  assert.equal(seen.sent.at(-1).do, 'look');
});

test('a helper that ends during a commit says that the commit may go on', async (t) => {
  const { seen, receive, openDialog, textOf: textInPanel } = await openPanel(t, { draft: 'Slow' });
  receive(status(file('a', 'staged')));
  const { form, textOf } = openDialog();
  form.requestSubmit();
  seen.listeners.onExit();
  assert.match(textOf('git-error'), /may still finish/);
  assert.match(textInPanel('git-problem'), /may still finish/);
});

test('without a folder any more it asks nothing, and each folder has its own draft', async (t) => {
  const { seen, view, receive, openDialog, tick } = await openPanel(t, { draft: 'Here' });
  receive(status());
  view.update({ folder: null });
  const { length } = seen.sent;
  tick();
  assert.equal(seen.sent.length, length);
  assert.equal(openDialog().message.value, '');
  view.update({ folder: '/repo' });
  assert.equal(openDialog().message.value, 'Here');
});

test('the list is not replaced while a button in it is pressed', async (t) => {
  const { receive, find, fileButton } = await openPanel(t);
  receive(status(file('a', 'unstaged'), file('b', 'unstaged')));
  const pressed = fileButton('b');
  find(({ className }) => className === 'git-files').onpointerdown({ button: 0 });
  receive(status(file('a', 'unstaged'), file('b', 'unstaged'), file('c', 'unstaged')));
  assert.equal(fileButton('b'), pressed);
  release();
  pressed.onclick();
  await new Promise((resolve) => { setTimeout(resolve, 5); });
  assert.ok(fileButton('c'));
  assert.equal(fileButton('b').ariaPressed, 'true');
});
