import { showAlert } from '../lib/alert.js';
import { closeDialog, openDialog } from '../lib/dialog.js';
import { el } from '../lib/dom.js';
import { listPlugins, setPluginOn, whenPluginsChange } from './loader.js';

const TRUST = 'Plugins are trusted code. Nothing holds them back: they can do anything modulo can, such as run '
  + 'programs and read or change your files. Only add the ones you trust.';
const PLACES = 'Install a plugin from GitHub with “modulo plugin install owner/repo” in a terminal, or put its folder, or a link '
  + 'to it, in ~/.modulo/plugins. Errors are written to ~/.modulo/logs.';

function turn(name, isOn) {
  setPluginOn(name, isOn).catch((error) => {
    closeDialog();
    showAlert(`Could not save the plugins: ${error.message}`);
  });
}

function pluginRow({ name, folder, isShipped, isOn, problem }) {
  const box = el('input', { type: 'checkbox', value: name, checked: isOn, onchange: () => turn(name, box.checked) });
  return el('label', { className: 'option plugin' }, box, el('span', { className: 'about' },
    el('span', { className: 'name', textContent: name }),
    el('span', { className: 'place', textContent: isShipped ? 'Comes with modulo' : folder }),
    problem && el('span', { className: 'problem', textContent: `Turned off because it failed: ${problem}` })));
}

export function openPlugins() {
  const list = el('div');
  const draw = () => {
    const focused = list.contains(document.activeElement) ? document.activeElement.value : null;
    const plugins = listPlugins();
    list.replaceChildren(...(plugins.length ? plugins.map(pluginRow) : [el('p', { className: 'note', textContent: 'No plugins yet' })]));
    [...list.querySelectorAll('input')].find(({ value }) => value === focused)?.focus();
  };
  draw();
  whenPluginsChange(draw);
  openDialog('Plugins',
    el('h2', { className: 'heading', textContent: 'Plugins' }),
    list,
    el('p', { className: 'note', textContent: TRUST }),
    el('p', { className: 'note', textContent: PLACES }));
}
