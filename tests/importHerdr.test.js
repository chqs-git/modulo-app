import assert from 'node:assert/strict';
import { test } from 'node:test';

test('an import speaks up only when something did not come along', async () => {
  globalThis.window = { __TAURI__: { core: {}, path: {} } };
  globalThis.localStorage = { getItem: () => null };
  const { importNews } = await import('../ui/spaces/importHerdr.js');
  assert.equal(importNews({ spaces: ['sp1'], left_out: 0 }), '');
  assert.match(importNews({ spaces: [], left_out: 0 }), /no new spaces/);
  assert.match(importNews({ spaces: ['sp1'], left_out: 1 }), /^1 Herdr pane was left out/);
  assert.match(importNews({ spaces: [], left_out: 2 }), /no new spaces.* 2 Herdr panes were/);
});
