import { remapShortcuts } from '../commands/table.js';
import { $ } from '../lib/dom.js';
import { invoke } from '../lib/tauri.js';
import { setValue } from './jsonc.js';
import { applyLook, isFont, usualTokens } from './look.js';
import { parseSettings, readConfig } from './read.js';
import { template } from './template.js';

const CHECK_MS = 1000;
const LAST_GOOD = 'modulo.config';

let applied = null;
let onChange = () => {};
let saving = Promise.resolve();
let checking = Promise.resolve();

function apply(text) {
  const config = readConfig(text, { usualTokens: usualTokens(), isFont });
  applyLook(config);
  remapShortcuts(config.shortcuts);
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

async function saveTheme(theme) {
  const text = await invoke('config_read') ?? template(usualTokens());
  parseSettings(text);
  await invoke('config_write', { text: setValue(text, 'theme', theme) });
  await checkConfig();
}

// One at a time, or a theme picked earlier could be saved last.
export function chooseTheme(theme) {
  const saved = saving.then(() => saveTheme(theme));
  saving = saved.catch(() => {});
  return saved;
}

export async function editConfig() {
  // A file the app cannot read is one to open and fix.
  const text = await invoke('config_read').catch(() => undefined);
  if (text === null) await invoke('config_write', { text: template(usualTokens()) });
  await invoke('config_open');
}
