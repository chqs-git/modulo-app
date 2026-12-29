import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { timeSince } from '../ui/lib/time.js';
import { spaceDetail } from '../ui/spaces/detail.js';
import { agentIcon, spaceIcon, spaceIcons, terminalIcon } from '../ui/spaces/icons.js';
import { mostUrgent } from '../ui/spaces/status.js';

test('the label leaves out what says nothing new', () => {
  assert.equal(spaceDetail({ name: 'work', folder: 'app', branch: 'fix' }), 'app · fix');
  assert.equal(spaceDetail({ name: 'app', folder: 'app', branch: 'fix' }), 'fix');
  assert.equal(spaceDetail({ name: 'work', folder: 'app', branch: 'main' }), 'app');
  assert.equal(spaceDetail({ name: 'app', folder: 'app', branch: undefined }), '');
});

test('a space shows its most urgent status', () => {
  assert.equal(mostUrgent([]), 'idle');
  assert.equal(mostUrgent(['done', 'blocked', 'working']), 'blocked');
  assert.equal(mostUrgent(['idle', 'made-up']), 'idle');
});

test('time since a change is short', () => {
  const minute = 60_000;
  assert.equal(timeSince(0, minute - 1), 'now');
  assert.equal(timeSince(0, 59 * minute), '59m');
  assert.equal(timeSince(0, 60 * minute), '1h');
  assert.equal(timeSince(0, 49 * 60 * minute), '2d');
  assert.equal(timeSince(minute, 0), 'now');
});

test('every space icon has its file', () => {
  const files = [terminalIcon, ...spaceIcons.map(({ file }) => file)];
  const missing = files.filter((file) => !existsSync(new URL(`../ui/icons/${file}.svg`, import.meta.url)));
  assert.deepEqual(missing, []);
  assert.match(spaceIcon({ icon: 'made-up' }), /folder$/);
});

test('an agent is a robot until it is given an icon', () => {
  assert.match(agentIcon(''), /bot$/);
  assert.match(agentIcon('rocket'), /rocket$/);
});
