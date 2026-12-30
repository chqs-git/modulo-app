import { remapShortcuts } from '../commands/table.js';
import { $ } from '../lib/dom.js';
import { invoke } from '../lib/tauri.js';
import { setInside, setValue } from './jsonc.js';
import { applyLook, isFont, usualTokens } from './look.js';
import { parseSettings, readConfig } from './read.js';
import { template } from './template.js';

const CHECK_MS = 1000;
const LAST_GOOD = 'modulo.config';

let applied = null;
let plugins = {};
let onChange = () => {};
let saving = Promise.resolve();
let checking = Promise.resolve();

const read = (text) => readConfig(text, { usualTokens: usualTokens(), isFont });

function apply(text) {
  const config = read(text);
  applyLook(config);
  remapShortcuts(config.shortcuts);
  plugins = config.plugins;
  applied = text;
}

// Before the first drawing, and still there when the file broke while the app was closed.
export function restoreConfig() {
  try {
    apply(localStorage.getItem(LAST_GOOD));
  } catch {
    apply(null);
  }
}

function keepAsLastGood(text) {
  if (text === null) localStorage.removeItem(LAST_GOOD);
  else localStorage.setItem(LAST_GOOD, text);
}

function showProblem(text) {
  const problem = $('#config-problem');
  problem.hidden = !text;
  // Writing the same text again would have a screen reader repeat it.
  if (problem.textContent !== text) problem.textContent = text;
}

async function readAndApply() {
  try {
    const text = await invoke('config_read');
    if (text === applied) return;
    apply(text);
    keepAsLastGood(text);
    showProblem('');
    onChange();
  } catch (error) {
    // Reads the file again next time, even when it goes back to what is applied.
    applied = undefined;
    showProblem(`~/.modulo/config.json: ${error.message}`);
  }
}

// One at a time, or an older read could land last and bring back what was just replaced.
function checkConfig() {
  checking = checking.then(readAndApply);
  return checking;
}

export async function followConfig(callback) {
  onChange = callback;
  await checkConfig();
  setTimeout(() => followConfig(callback), CHECK_MS);
}

async function saveChange(change) {
  const text = await invoke('config_read') ?? template(usualTokens());
  parseSettings(text);
  const changed = change(text);
  // Any other mistake in the file would keep the change from being applied.
  read(changed);
  await invoke('config_write', { text: changed });
  await checkConfig();
}

// One at a time, or a theme picked earlier could be saved last.
function save(change) {
  const saved = saving.then(() => saveChange(change));
  saving = saved.catch(() => {});
  return saved;
}

export const chooseTheme = (theme) => save((text) => setValue(text, 'theme', theme));

export const isPluginOn = (name) => plugins[name] !== false;

export const turnPlugin = (name, isOn) => save((text) => setInside(text, 'plugins', name, isOn));

export async function editConfig() {
  // A file the app cannot read is one to open and fix.
  const text = await invoke('config_read').catch(() => undefined);
  if (text === null) await invoke('config_write', { text: template(usualTokens()) });
  await invoke('config_open');
}
