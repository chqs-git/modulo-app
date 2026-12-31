import assert from 'node:assert/strict';
import { test } from 'node:test';
import { grantFocus, grantMenu, takeMenuGrant } from '../ui/html/focusGuard.js';

test('a right click opens the menu of its own frame, once', () => {
  const [frame, other] = [{}, {}];

  grantFocus(frame);
  assert.equal(takeMenuGrant(frame), false);

  grantMenu(frame);
  assert.equal(takeMenuGrant(other), false);
  assert.equal(takeMenuGrant(frame), true);
  assert.equal(takeMenuGrant(frame), false);

  grantMenu(frame);
  grantMenu(null);
  assert.equal(takeMenuGrant(frame), false);
});

test('a right click that is long ago opens nothing', (t) => {
  let now = 0;
  t.mock.method(performance, 'now', () => now);
  const frame = {};
  grantMenu(frame);
  now = 1000;
  assert.equal(takeMenuGrant(frame), false);
});
