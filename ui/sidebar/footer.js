import { runCommand } from '../commands/run.js';
import { $, el } from '../lib/dom.js';
import { entry } from './entry.js';

export function drawFooter() {
  const appearance = entry('footer:appearance', { iconName: '../vendor/lucide/palette', name: 'Appearance' }, {
    onclick: () => runCommand('appearance.open'),
  });
  $('#footer').replaceChildren(el('div', { className: 'item' }, appearance));
}
