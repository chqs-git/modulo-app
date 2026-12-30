import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseDiff } from '../src/diffLines.js';
import { followChoice, visibleName } from '../src/files.js';

const kinds = (text) => parseDiff(text).map(({ kind }) => kind);

test('what the list already says is left out', () => {
  const header = 'diff --git a/x b/x\nnew file mode 100644\nindex 0000000..6eded94\n--- /dev/null\n+++ b/x\n';
  assert.deepEqual(parseDiff(`${header}@@ -0,0 +1 @@\n+hi\n`), [{ kind: 'added', text: '+hi' }]);
  assert.deepEqual(parseDiff('diff --git a/x b/y\nsimilarity index 100%\nrename from x\nrename to y\n').map(({ text }) => text), ['No lines changed.']);
  const link = `${header.replace('+++ b/x', '+++ /dev/null')}@@ -1 +0,0 @@\n-hi\n${header}@@ -0,0 +1 @@\n+to\n`;
  assert.deepEqual(parseDiff(link).map(({ text }) => text), ['-hi', '+to']);
  assert.deepEqual(kinds('diff --git a/x b/x\nold mode 100644\nnew mode 100755\n'), ['note', 'note']);
});

test('signs only count inside a hunk', () => {
  assert.deepEqual(
    kinds('--- a/x\n+++ b/x\n@@ -1,3 +1,2 @@\n same\n--- gone\n+++ new\n\\ No newline at end of file\n'),
    ['hunk', 'same', 'removed', 'added', 'note'],
  );
});

test('a conflict has two columns of signs', () => {
  assert.deepEqual(kinds('@@@ -1,1 -1,1 +1,3 @@@\n++<<<<<<< HEAD\n +ours\n- gone\n  same'),
    ['hunk', 'added', 'added', 'removed', 'same']);
});

test('control characters in a name are shown', () => {
  assert.equal(visibleName('a\nb\u202ec é'), 'a\\nb\\u202ec é');
});

test('a choice stays on its side while it can', () => {
  const files = [{ id: 'a', side: 'staged' }, { id: 'a', side: 'unstaged' }];
  assert.deepEqual(followChoice(files, { id: 'a', side: 'unstaged' }), { id: 'a', side: 'unstaged' });
  assert.deepEqual(followChoice(files, { id: 'a', side: 'untracked' }), { id: 'a', side: 'staged' });
  assert.deepEqual(followChoice([files[1], files[0]], { id: 'b', side: 'staged' }), files[0]);
  assert.equal(followChoice([], { id: 'a', side: 'staged' }), null);
});
