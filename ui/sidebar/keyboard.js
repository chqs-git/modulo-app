import { $ } from '../lib/dom.js';
import { redraw } from '../lib/redraw.js';
import { renameSpace, shiftSpace } from '../menus/spaceMenu.js';
import { current } from '../spaces/selection.js';
import { layout } from '../spaces/store.js';

const STEPS = { ArrowUp: -1, ArrowDown: 1 };

const spaceOf = (row) => layout.spaces.find(({ id }) => row.dataset.key === `space:${id}`);

function moveFocus(row, step) {
  const rows = [...$('#spaces').querySelectorAll('.entry')];
  rows[rows.indexOf(row) + step]?.focus();
}

function onRowKey(event) {
  const row = event.target.closest('.entry');
  if (!row) return;
  const step = STEPS[event.key];
  const space = spaceOf(row);
  if (step && !event.altKey) moveFocus(row, step);
  else if (step && space) shiftSpace(space, step);
  else if (event.key === 'F2' && space) renameSpace(space);
  else if (event.key === 'Escape' && current().pane) redraw(`pane:${current().pane.id}`);
  else return;
  event.preventDefault();
}

export function focusSidebar() {
  document.documentElement.toggleAttribute('data-keyboard', true);
  if (current().space) redraw(`space:${current().space.id}`);
}

export function listenToSidebarKeys() {
  $('#spaces').addEventListener('keydown', onRowKey);
}
