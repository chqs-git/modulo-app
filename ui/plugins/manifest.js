import { check, checkObject } from '../lib/check.js';

export const API_VERSION = 1;
// Version 1 is version 0, frozen.
const OLDEST_API_VERSION = 0;

const NAME = /^[a-z][a-z\d-]*$/;
// No scheme, `%` or part that starts with a dot, which could all lead out of the folder.
const PATH = /^[\w-][\w.-]*(\/[\w-][\w.-]*)*$/;

const isText = (value) => typeof value === 'string' && value.trim() !== '';
const isInsideFolder = (path) => isText(path) && PATH.test(path);

function checkApi(name, api) {
  check(Number.isInteger(api) && api >= 0, `“${name}”: “api” must be the version of the plugin API it needs, like ${API_VERSION}`);
  const fix = api > API_VERSION ? 'Update modulo' : 'Update the plugin';
  check(api >= OLDEST_API_VERSION && api <= API_VERSION, `“${name}” needs version ${api} of the plugin API, and this modulo has version ${API_VERSION}. ${fix}.`);
}

export function readManifest(folder, text) {
  check(text !== null, 'there is no plugin.json in its folder');
  let manifest;
  try {
    manifest = JSON.parse(text);
  } catch (error) {
    throw new Error(`plugin.json: ${error.message}`);
  }
  checkManifest(manifest);
  check(manifest.name === folder, `its folder must be named “${manifest.name}”, like in its plugin.json`);
  return manifest;
}

export function checkManifest(manifest) {
  const { name, version, api, script, css, helper, ...others } = checkObject(manifest, 'a plugin manifest');
  check(isText(name) && NAME.test(name), 'the “name” of a plugin must be lowercase letters, digits and dashes');
  // Before the rest, which another version may write differently.
  checkApi(name, api);
  check(isText(version), `“${name}”: “version” must be text`);
  for (const [field, path] of Object.entries({ script, css, helper })) {
    const isLeftOut = path === undefined && field !== 'script';
    check(isLeftOut || isInsideFolder(path), `“${name}”: “${field}” must be a file in the plugin's folder, written like src/main.js`);
  }
  const [unknown] = Object.keys(others);
  check(!unknown, `“${name}”: there is no field “${unknown}”`);
}
