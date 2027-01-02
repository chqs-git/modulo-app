import { runCommand } from '../commands/run.js';
import { $, el } from '../lib/dom.js';
import { listPlugins } from '../plugins/loader.js';
import { shownUpdate } from '../update/update.js';
import { entry } from './entry.js';

const item = (id, icon, shown, onclick, ...marks) => el('div', { className: 'item' },
  entry(`footer:${id}`, { iconName: `../vendor/lucide/${icon}`, ...shown }, { onclick }, ...marks));

const commandItem = (id, icon, shown, ...marks) => item(id, icon, shown, () => runCommand(`${id}.open`), ...marks);

function updateItem() {
  const update = shownUpdate();
  return update && item('update', 'package', update, update.act, update.isNew && el('span', { className: 'dot done' }));
}

export function drawFooter() {
  const failed = listPlugins().filter(({ problem }) => problem).length;
  $('#footer').replaceChildren(...[
    updateItem(),
    commandItem('plugins', 'puzzle', { name: 'Plugins', detail: failed && `${failed} failed` }, failed && el('span', { className: 'dot error' })),
    commandItem('appearance', 'palette', { name: 'Appearance' }),
  ].filter(Boolean));
}
