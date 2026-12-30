import assert from 'node:assert/strict';
import { test } from 'node:test';

globalThis.HTMLElement = class {
  removeAttribute() {}
  showPopover() { throw new Error('cannot be shown'); }
};
const nothing = { open: false, contains: () => false, matches: () => false };
globalThis.document = { body: { contains: () => true }, activeElement: null, querySelector: () => nothing };

const { isStageCovered } = await import('../ui/lib/cover.js');
const { closeOverlay, isBehindOverlay, openOverlay } = await import('../ui/lib/overlay.js');

const callbacks = { focusPane() {}, whenClosed: () => assert.fail('it was never open') };

test('an overlay that cannot be shown leaves the panes uncovered', () => {
  assert.throws(() => openOverlay(new HTMLElement(), callbacks), /cannot be shown/);
  assert.equal(isStageCovered(), false);
  assert.equal(isBehindOverlay({}), false);
  closeOverlay();
});

test('a drawing that is no HTML element is refused', () => {
  assert.throws(() => openOverlay({ isConnected: true }, callbacks), /needs an HTML/);
});
