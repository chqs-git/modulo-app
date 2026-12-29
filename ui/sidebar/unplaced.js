import { el } from '../lib/dom.js';
import { placeUnplaced } from '../spaces/actions.js';
import { terminalIcon } from '../spaces/icons.js';
import { current } from '../spaces/selection.js';
import { layout } from '../spaces/store.js';
import { baseName, terminalFolder, terminalTitle } from '../terminals/model.js';
import { entry, heading, list } from './entry.js';

function unplacedItem(address) {
  const name = terminalTitle(address);
  const folder = baseName(terminalFolder(address));
  const shown = { iconName: terminalIcon, name, detail: name.endsWith(folder) ? '' : folder };
  const button = entry(`unplaced:${address}`, shown, {
    title: 'Open in this space',
    onclick: () => placeUnplaced(current().space, address),
  });
  return el('li', { className: 'item' }, button);
}

export function unplacedSection() {
  if (!layout.unplaced.length) return [];
  return [el('hr'), heading('Unplaced'), list(layout.unplaced.map(unplacedItem))];
}
