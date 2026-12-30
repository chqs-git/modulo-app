import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const plugins = new URL('../plugins/', import.meta.url);
const TYPES = new URL('api.d.ts', plugins).href;

const SCRIPT_IMPORTS = [
  /\bfrom\s*(['"])(?<path>.*?)\1/g,
  /\bimport\s*(['"])(?<path>.*?)\1/g,
  // Without a `path` when it is worked out while running, which cannot be checked.
  /\bimport\s*\((?:\s*(['"])(?<path>[^'"]*)\1\s*\))?/g,
];
const STYLE_IMPORTS = [/@import\s+['"](?<path>[^'"]+)/g, /\burl\(\s*['"]?(?<path>[^'")]+)/g];
const APP_GLOBAL = /__TAURI\w*/g;

function importsOf(address, text) {
  const patterns = address.endsWith('.css') ? STYLE_IMPORTS : SCRIPT_IMPORTS;
  return patterns.flatMap((pattern) => [...text.matchAll(pattern)]).map(({ groups }) => groups.path ?? 'import(…)');
}

function isAllowed(path, folder, address) {
  if (path.startsWith('node:')) return address.startsWith(`${folder}tests/`);
  if (!address.endsWith('.css') && !/^\.\.?\//.test(path)) return false;
  const { href } = new URL(path, address);
  return href.startsWith(folder) || href === TYPES;
}

const usedFromOutside = (folder, address, text) => [
  ...importsOf(address, text).filter((path) => !isAllowed(path, folder, address)),
  ...(text.match(APP_GLOBAL) ?? []),
];

test('plugins import nothing but their own files and the types of the API', () => {
  const problems = readdirSync(plugins, { withFileTypes: true }).filter((entry) => entry.isDirectory()).flatMap(({ name }) => {
    const folder = new URL(`${name}/`, plugins);
    const files = readdirSync(fileURLToPath(folder), { recursive: true }).filter((file) => /\.(m?js|ts|css)$/.test(file));
    return files.flatMap((file) => {
      const address = new URL(file, folder);
      return usedFromOutside(folder.href, address.href, readFileSync(address, 'utf8')).map((use) => `${name}/${file}: ${use}`);
    });
  });
  assert.deepEqual(problems, []);
});

test('an import of anything else is found', () => {
  const folder = new URL('git/', plugins).href;
  const types = "/** @type {import('../../../api.d.ts').Activate} */";
  const used = (file, text) => usedFromOutside(folder, folder + file, text);
  for (const text of [
    "import { el } from '../../ui/lib/dom.js'", "import '/lib/dom.js'", "export * from '../template/main.js'",
    "import {\n  a,\n} from 'marked'", "await import('../../ui/lib/dom.js')", 'await import(path)', 'await import(`/lib/dom.js`)',
    "import fs from 'node:fs'", "import 'https://example.test/x.js'", 'window.__TAURI__.core',
  ]) assert.equal(used('main.js', text).length, 1, text);
  assert.equal(used('main.css', "@import '../../ui/styles/base.css';").length, 1);
  assert.equal(used('main.css', '.git-a { background: url(/icons/x.svg) }').length, 1);

  const own = "import { a } from './src/a.js';\nconst b = await import('./src/b.js');";
  assert.deepEqual(used('main.js', own), []);
  assert.deepEqual(used('src/more/types.js', types), []);
  assert.deepEqual(used('tests/main.test.js', "import { test } from 'node:test';\nimport { activate } from '../main.js';"), []);
  assert.deepEqual(used('main.css', '.git-a { background: url(logo.svg) }'), []);
});
