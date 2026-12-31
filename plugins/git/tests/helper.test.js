import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, renameSync, rmSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { makeFolder, makeRepository, startHelper } from './repository.js';

const ODD_NAMES = ['sp ace', 'quo"te\'s', 'new\nline', 'é ñ 日本', '-A', '--all', ':(glob)*', ':!x', '*', 'tab\t', '\\back', '%41'];
const sides = ({ files }) => files.map(({ name, side, letter }) => `${side} ${letter} ${name}`).sort();

function setUp(t, files = {}) {
  const repository = makeRepository(t);
  for (const [name, text] of Object.entries(files)) repository.write(name, text);
  if (Object.keys(files).length) {
    repository.git('add', '-A');
    repository.git('commit', '-qm', 'first');
  }
  return { ...repository, helper: startHelper(t, repository.folder) };
}

test('changes are listed by side', async (t) => {
  const { folder, git, write, helper } = setUp(t, { both: '1\n', gone: 'x\n', old: 'a long enough text\n' });
  write('both', '2\n');
  git('add', 'both');
  write('both', '3\n');
  git('mv', 'old', 'moved');
  rmSync(join(folder, 'gone'));
  write('new', 'n');
  const status = await helper.look();
  assert.deepEqual(sides(status), ['staged M both', 'staged R moved', 'unstaged D gone', 'unstaged M both', 'untracked ? new']);
  assert.equal(status.files.find(({ name }) => name === 'moved').origin, 'old');
  assert.equal(status.branch, 'main');
  assert.equal(status.root, folder);
});

test('odd names are staged and unstaged one by one, also before the first commit', async (t) => {
  const { write, helper } = setUp(t);
  ODD_NAMES.forEach((name) => write(name, `in ${name}`));
  const { files, head } = await helper.look();
  assert.equal(head, null);
  assert.deepEqual(files.map(({ name }) => name).sort(), [...ODD_NAMES].sort());
  for (const { id, name } of files) {
    assert.match((await helper.diff(id, 'untracked')).text, /^@@ -0,0/);
    helper.send({ do: 'stage', id });
    const staged = (await helper.look()).files.filter(({ side }) => side === 'staged');
    assert.deepEqual(staged.map((file) => file.name), [name]);
    assert.match((await helper.diff(id, 'staged')).text, /new file mode/);
    helper.send({ do: 'unstage', id });
    assert.equal((await helper.look()).counts.staged, undefined);
  }
  assert.deepEqual(helper.unread.filter(({ kind }) => kind === 'failed'), []);
});

test('a leading dash and patterns work for tracked files too', async (t) => {
  const { write, helper } = setUp(t, { '--cached': '1\n', '*': '1\n', other: '1\n' });
  ['--cached', '*', 'other'].forEach((name) => write(name, '2\n'));
  for (const { id, name } of (await helper.look()).files) {
    const { text } = await helper.diff(id, 'unstaged');
    assert.equal(text.match(/^diff --git/gm).length, 1, name);
  }
});

test('all is staged and unstaged, with deletions and renames', async (t) => {
  const { folder, write, helper } = setUp(t, { gone: 'x\n', old: 'a long enough text\n' });
  rmSync(join(folder, 'gone'));
  renameSync(join(folder, 'old'), join(folder, 'moved'));
  write('new', 'n');
  helper.send({ do: 'stage', id: null });
  assert.deepEqual(sides(await helper.look()), ['staged A new', 'staged D gone', 'staged R moved']);
  assert.match((await helper.diff('moved', 'staged')).text, /rename from old\nrename to moved/);
  helper.send({ do: 'unstage', id: 'moved' });
  assert.deepEqual(sides(await helper.look()),
    ['staged A new', 'staged D gone', 'unstaged D old', 'untracked ? moved']);
  helper.send({ do: 'unstage', id: null });
  assert.equal((await helper.look()).counts.staged, undefined);
});

test('a subfolder shows the whole repository', async (t) => {
  const { folder, write } = setUp(t, { top: '1\n' });
  mkdirSync(join(folder, 'sub'));
  write('top', '2\n');
  write('sub/in', 'n');
  const helper = startHelper(t, join(folder, 'sub'));
  helper.send({ do: 'stage', id: 'top' });
  assert.deepEqual(sides(await helper.look()), ['staged M top', 'untracked ? sub/in']);
});

test('a conflict is shown, kept by stage all, resolved by hand, and committed as a merge', async (t) => {
  const { git, write, helper } = setUp(t, { file: 'base\n', other: '1\n' });
  git('checkout', '-qb', 'side');
  write('file', 'theirs\n');
  git('commit', '-qam', 'theirs');
  git('checkout', '-q', 'main');
  write('file', 'ours\n');
  write('other', '2\n');
  git('commit', '-qam', 'ours');
  assert.throws(() => git('merge', 'side'));
  write('other', '3\n');

  helper.send({ do: 'stage', id: null });
  assert.deepEqual(sides(await helper.look()), ['conflict U file', 'staged M other']);
  assert.match((await helper.diff('file', 'conflict')).text, /^@@@ [^]*\+\+<<<<<<< HEAD/m);
  helper.send({ do: 'unstage', id: null });
  assert.equal((await helper.look()).counts.conflict, 1);

  helper.send({ do: 'commit', message: 'too early' });
  assert.match((await helper.next('failed')).error, /unmerged/);
  write('file', 'both\n');
  helper.send({ do: 'stage', id: 'file' }, { do: 'commit', message: 'Merge' });
  await helper.next('committed');
  assert.equal(git('log', '-1', '--format=%P').trim().split(' ').length, 2);
});

test('a commit keeps its lines, takes only what is staged, and works as the first', async (t) => {
  const { git, write, helper } = setUp(t);
  write('in', '1');
  write('out', '1');
  const message = '-m "one"\n\n# not a comment\né $(true)';
  helper.send({ do: 'stage', id: 'in' }, { do: 'commit', message });
  assert.equal((await helper.next('committed')).message, message);
  assert.equal(git('log', '-1', '--format=%B').trim(), message);
  assert.equal(git('ls-files').trim(), 'in');
  const { head } = await helper.look();
  assert.deepEqual(head, { hash: git('log', '-1', '--format=%h').trim(), subject: '-m "one"' });
});

test('it gives the reason when a commit is refused', async (t) => {
  const { folder, write, helper } = setUp(t, { file: '1\n' });
  helper.send({ do: 'commit', message: 'nothing' });
  assert.match((await helper.next('failed')).error, /nothing to commit/);
  write('.git/hooks/pre-commit', '#!/bin/sh\nprintf "\\033[31mhook says no\\033[0m\\n" >&2\nexit 1\n');
  chmodSync(join(folder, '.git/hooks/pre-commit'), 0o755);
  write('file', '2\n');
  helper.send({ do: 'stage', id: 'file' }, { do: 'commit', message: 'x' });
  assert.deepEqual(await helper.next('failed'), { kind: 'failed', action: 'commit', error: 'hook says no' });
  assert.deepEqual(sides(await helper.look()), ['staged M file']);
});

test('a refused stage says why', async (t) => {
  const { write, helper } = setUp(t, { file: '1\n' });
  write('file', '2\n');
  write('.git/index.lock', '');
  helper.send({ do: 'stage', id: 'file' });
  assert.match((await helper.next('failed')).error, /index\.lock/);
});

test('binary, big, empty and linked files', async (t) => {
  const { folder, write, helper } = setUp(t, { bin: Buffer.from([0, 1]), big: '1\n' });
  write('bin', Buffer.from([0, 2]));
  write('big', 'x'.repeat(3_000_000));
  write('many', 'y\n'.repeat(50_000));
  write('newbin', Buffer.from([0, 2]));
  write('empty', '');
  symlinkSync('/etc', join(folder, 'link'));
  await helper.look();
  assert.match((await helper.diff('bin', 'unstaged')).text, /Binary files/);
  const big = await helper.diff('big', 'unstaged');
  assert.ok(big.isCut && big.text.length <= 200_000);
  const many = await helper.diff('many', 'untracked');
  assert.ok(many.isCut && many.text.split('\n').length <= 4_000);
  assert.equal((await helper.diff('newbin', 'untracked')).text, 'New binary file');
  assert.equal((await helper.diff('empty', 'untracked')).text, 'Empty file');
  assert.match((await helper.diff('link', 'untracked')).text, /^@@[^]*\+\/etc/);
});

test('a repository inside the repository does not break it', async (t) => {
  const { folder, git, helper } = setUp(t, { file: '1\n' });
  git('init', '-q', join(folder, 'inner'));
  const { files } = await helper.look();
  assert.deepEqual(files.map(({ name }) => name), ['inner/']);
  assert.match((await helper.diff('inner/', 'untracked')).text, /repository of its own/);
});

test('it is silent until something changes', async (t) => {
  const { folder, write, helper } = setUp(t, { file: '1\n' });
  write('file', '2\n');
  const chosen = { id: 'file', side: 'unstaged' };
  await helper.look(chosen);
  await helper.next('diff');
  const quiet = { do: 'look', chosen, forget: [] };
  for (let count = 0; count < 20; count += 1) helper.send(quiet);
  helper.send({ do: 'commit', message: '' });
  await helper.next('failed');
  assert.deepEqual(helper.unread, []);
  // In one step, since the helper may still be looking and could find the file empty.
  write('.git/next', '3\n');
  renameSync(join(folder, '.git/next'), join(folder, 'file'));
  helper.send(quiet);
  assert.match((await helper.next('diff')).text, /\+3/);
  assert.deepEqual(helper.unread, []);
});

test('no repository and no folder are told apart, and it recovers', async (t) => {
  const folder = makeFolder(t);
  const helper = startHelper(t, folder);
  const look = { do: 'look', chosen: null, forget: [] };
  helper.send(look);
  assert.equal((await helper.next('problem')).problem, 'not-repository');
  helper.send({ ...look, folder: join(folder, 'none') });
  assert.equal((await helper.next('problem')).problem, 'missing');
  const { folder: repository } = makeRepository(t);
  helper.send({ ...look, folder: repository });
  assert.deepEqual((await helper.next('status')).files, []);
});

test('a long list is cut, and staged as a whole', async (t) => {
  const { write, helper } = setUp(t);
  for (let count = 0; count < 1_100; count += 1) write(`file ${count}`, '');
  const status = await helper.look();
  assert.equal(status.files.length, 1_000);
  assert.equal(status.counts.untracked, 1_100);
  helper.send({ do: 'stage', id: null });
  assert.equal((await helper.look()).counts.staged, 1_100);
});

test('a file that became a folder is staged and unstaged without what is in it', async (t) => {
  const { folder, write, helper } = setUp(t, { a: '1\n' });
  rmSync(join(folder, 'a'));
  mkdirSync(join(folder, 'a'));
  write('a/b', 'inside\n');
  helper.send({ do: 'stage', id: 'a' });
  assert.deepEqual(sides(await helper.look()), ['staged D a', 'untracked ? a/b']);
  helper.send({ do: 'stage', id: 'a/b' });
  await helper.look();
  assert.doesNotMatch((await helper.diff('a', 'staged')).text, /inside/);
  helper.send({ do: 'unstage', id: 'a/b' });
  assert.deepEqual(sides(await helper.look()), ['staged D a', 'untracked ? a/b']);
  helper.send({ do: 'unstage', id: 'a' });
  assert.deepEqual(sides(await helper.look()), ['unstaged D a', 'untracked ? a/b']);
});

test('a repository inside the repository is staged, shown and unstaged', async (t) => {
  const { folder, git, helper } = setUp(t, { file: '1\n' });
  git('init', '-q', join(folder, 'inner'));
  git('-C', join(folder, 'inner'), 'commit', '-q', '--allow-empty', '-m', 'inside');
  helper.send({ do: 'stage', id: 'inner/' });
  assert.deepEqual(sides(await helper.look()), ['staged A inner']);
  assert.match((await helper.diff('inner', 'staged')).text, /Subproject commit/);
  helper.send({ do: 'unstage', id: 'inner' });
  assert.deepEqual(sides(await helper.look()), ['untracked ? inner/']);
});

test('a commit goes on when the helper is ended', async (t) => {
  const { folder, git, write, helper } = setUp(t, { file: '1\n' });
  write('.git/hooks/pre-commit', '#!/bin/sh\ntouch .git/started\nsleep 1\necho still here\n');
  chmodSync(join(folder, '.git/hooks/pre-commit'), 0o755);
  write('file', '2\n');
  helper.send({ do: 'stage', id: 'file' }, { do: 'commit', message: 'Slow' });
  const until = async (isDone) => { while (!isDone()) await new Promise((resolve) => { setTimeout(resolve, 20); }); };
  await until(() => existsSync(join(folder, '.git/started')));
  helper.end();
  await until(() => git('log', '-1', '--format=%s').trim() === 'Slow');
});

test('the first answer has the diff of the first file in the list', async (t) => {
  const { git, write, helper } = setUp(t, { b: '1\n' });
  write('b', '2\n');
  git('add', 'b');
  write('a', 'new\n');
  await helper.look();
  const diff = await helper.next('diff');
  assert.deepEqual([diff.id, diff.side], ['b', 'staged']);
  await helper.look({ id: 'b', side: 'unstaged' });
  assert.equal((await helper.next('diff')).side, 'staged');
});

test('without a folder it says that it is missing and goes on', async (t) => {
  const { helper } = setUp(t, { file: '1\n' });
  helper.send({ do: 'stage', id: null, folder: null }, { do: 'look', folder: null, chosen: null, forget: [] });
  assert.equal((await helper.next('failed')).action, 'stage');
  assert.equal((await helper.next('problem')).problem, 'missing');
  await helper.look();
});
