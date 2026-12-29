import { openDialog } from '../lib/dialog.js';
import { el } from '../lib/dom.js';
import { symbols } from './shortcuts.js';
import { commandGroups } from './table.js';

const row = ({ title, shortcut }) => el('div', { className: 'option' },
  el('dt', { textContent: title }), el('dd', { className: 'detail', textContent: symbols(shortcut) }));

export function openHelp() {
  openDialog('Keyboard shortcuts', ...commandGroups.flatMap(({ title, commands }) => [
    el('h2', { className: 'heading', textContent: title }),
    el('dl', {}, ...commands.map(row)),
  ]));
}
