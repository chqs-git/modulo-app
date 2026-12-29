import assert from 'node:assert/strict';
import { test } from 'node:test';
import { joiningFullLines } from '../ui/terminals/wrappedLines.js';
import { WebLinksAddon } from '../ui/vendor/xterm/addon-web-links.mjs';

const COLS = 20;

function lineOf({ text, isWrapped = false }) {
  const cell = (x) => ({ getChars: () => text[x] ?? '', getWidth: () => 1 });
  return {
    isWrapped,
    length: COLS,
    getCell: (x, into) => Object.assign(into ?? {}, cell(x)),
    translateToString: () => text,
  };
}

function linksAt(row, rows) {
  const lines = rows.map(lineOf);
  let found = null;
  const term = {
    cols: COLS,
    buffer: { active: { getLine: (y) => lines[y], getNullCell: () => ({}) } },
    registerLinkProvider: (provider) => provider.provideLinks(row, (links) => { found = links; }),
  };
  new WebLinksAddon(() => {}).activate(joiningFullLines(term));
  return found.map(({ text }) => text);
}

const FIRST = 'https://example.com/';

test('a link is whole from either of its lines, marked as wrapped or not', () => {
  for (const isWrapped of [true, false]) {
    const rows = [{ text: FIRST }, { text: 'long/path and more', isWrapped }];
    assert.deepEqual(linksAt(1, rows), [`${FIRST}long/path`]);
    assert.deepEqual(linksAt(2, rows), [`${FIRST}long/path`]);
  }
});

test('a link that ends before the edge stays apart from the next line', () => {
  assert.deepEqual(linksAt(1, [{ text: 'http://a.test/b' }, { text: 'after' }]), ['http://a.test/b']);
});

test('full lines keep separate links and box borders apart', () => {
  const links = [{ text: 'https://a.test/12345' }, { text: 'https://b.test/12345' }];
  assert.deepEqual(linksAt(1, links), ['https://a.test/12345']);
  assert.deepEqual(linksAt(2, links), ['https://b.test/12345']);
  const [boxed] = linksAt(1, [{ text: 'http://a.test/xyzab│' }, { text: '│ foo' }]);
  assert.equal(boxed.replace('│', ''), 'http://a.test/xyzab');
});
