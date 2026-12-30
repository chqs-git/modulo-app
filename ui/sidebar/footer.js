import { runCommand } from '../commands/run.js';
import { $, el } from '../lib/dom.js';
import { listPlugins } from '../plugins/loader.js';
import { entry } from './entry.js';

const item = (id, icon, shown, ...marks) => el('div', { className: 'item' },
  entry(`footer:${id}`, { iconName: `../vendor/lucide/${icon}`, ...shown }, { onclick: () => runCommand(`${id}.open`) }, ...marks));

export function drawFooter() {
  const failed = listPlugins().filter(({ problem }) => problem).length;
  $('#footer').replaceChildren(
    item('plugins', 'puzzle', { name: 'Plugins', detail: failed && `${failed} failed` }, failed && el('span', { className: 'dot error' })),
    item('appearance', 'palette', { name: 'Appearance' }),
  );
}
