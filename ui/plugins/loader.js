import { isPluginOn, turnPlugin } from '../config/follow.js';
import { dropAlert, showAlert } from '../lib/alert.js';
import { tellOnce } from '../lib/attempt.js';
import { redraw } from '../lib/redraw.js';
import { invoke } from '../lib/tauri.js';
import { endToolsOf } from '../tools/ending.js';
import { catchStrayErrors, loadFiles } from './files.js';
import { readManifest } from './manifest.js';
import { createRun } from './run.js';
import { startPlugin } from './start.js';

const CHECK_MS = 1000;

const started = new Map();
let found = [];
let shown = '';
let onChange = () => {};
let checking = Promise.resolve();

export const listPlugins = () => found.map(({ name, folder, isShipped }) => (
  { name, folder, isShipped, isOn: isPluginOn(name), problem: started.get(name)?.problem ?? '' }));

export function whenPluginsChange(callback) {
  onChange = callback;
}

function tellChanges() {
  const now = JSON.stringify(listPlugins());
  if (now === shown) return;
  shown = now;
  onChange();
  redraw();
}

const failureOf = (name, problem) => `The plugin “${name}” was turned off: ${problem}`;

// Only an updated plugin has an old version, and only until the new one has started once.
async function goBack(name, stamp, problem) {
  try {
    const wentBack = await invoke('plugins_go_back', { plugin: name, stamp });
    if (wentBack) showAlert(`The update of the plugin “${name}” did not load, so its old version is back: ${problem}`);
  } catch ({ message }) {
    tellOnce(message);
  }
}

function start({ name, stamp, manifest: text }, before) {
  const log = (entry) => invoke('plugins_log', { plugin: name, text: `${new Date().toISOString()} ${entry}` })
    .catch(({ message }) => tellOnce(message));
  const state = { stamp, problem: '', hasStarted: false };
  state.run = createRun(name, {
    log,
    whenFailed(problem) {
      state.problem = problem;
      showAlert(failureOf(name, problem));
      tellChanges();
      if (!state.hasStarted) goBack(name, stamp, problem);
    },
  });
  started.set(name, state);
  let version;
  const load = () => {
    const manifest = readManifest(name, text);
    version = manifest.version;
    state.run.helper = manifest.helper;
    return loadFiles(manifest, state.run);
  };
  startPlugin(state.run, load, before?.run).then(() => {
    if (state.run.isOver()) return;
    state.hasStarted = true;
    log(`started ${version}`);
    invoke('plugins_confirm', { plugin: name, stamp }).catch(({ message }) => tellOnce(message));
    if (before?.problem) dropAlert(failureOf(name, before.problem));
  });
}

// Kept, so that the next run knows which panes it left behind.
function stop(name, state) {
  state.run.end(`The plugin “${name}” is turned off`);
  if (state.problem) dropAlert(failureOf(name, state.problem));
  Object.assign(state, { stamp: null, problem: '' });
}

async function sync() {
  try {
    found = await invoke('plugins_list');
  } catch ({ message }) {
    tellOnce(message);
    return;
  }
  const wanted = new Map(found.filter(({ name }) => isPluginOn(name)).map((plugin) => [plugin.name, plugin]));
  for (const [name, state] of started) if (!wanted.has(name)) stop(name, state);
  await endToolsOf((name) => !isPluginOn(name) || (started.has(name) && !wanted.has(name)));
  for (const [name, plugin] of wanted) {
    const before = started.get(name);
    if (before?.stamp !== plugin.stamp) start(plugin, before);
  }
  tellChanges();
}

function checkPlugins() {
  checking = checking.then(sync);
  return checking;
}

export async function setPluginOn(name, isOn) {
  await turnPlugin(name, isOn);
  await checkPlugins();
}

async function keepChecking() {
  await checkPlugins();
  setTimeout(keepChecking, CHECK_MS);
}

export function followPlugins() {
  catchStrayErrors();
  return keepChecking();
}
