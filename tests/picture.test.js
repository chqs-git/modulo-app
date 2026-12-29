import assert from 'node:assert/strict';
import { test } from 'node:test';

test('a picture that comes after the page failed is ignored', async () => {
  let answer;
  globalThis.window = { __TAURI__: { core: { invoke: () => new Promise((resolve) => { answer = resolve; }) }, path: {} } };
  globalThis.createImageBitmap = async () => ({ width: 1, height: 1 });
  globalThis.document = {
    createElement: () => ({ append() {}, getContext: () => ({ transferFromImageBitmap() {} }) }),
  };
  const { createStandIn } = await import('../ui/web/picture.js');
  const replaced = [];
  const standIn = createStandIn('p1', { replaceChildren: (picture) => replaced.push(picture) });

  const late = standIn.take(() => {});
  standIn.drop();
  answer(new ArrayBuffer(1));
  await late;
  assert.equal(replaced.length, 0);

  const inTime = standIn.take(() => {});
  answer(new ArrayBuffer(1));
  await inTime;
  assert.equal(replaced.length, 1);
});
