import { closeDialog, openDialog } from '../lib/dialog.js';
import { el } from '../lib/dom.js';
import { findEntries } from './match.js';

const STEPS = { ArrowUp: -1, ArrowDown: 1 };

function optionRow({ label, detail }) {
  const row = el('div', { className: 'option' },
    el('span', { className: 'name', textContent: label }),
    detail && el('span', { className: 'detail', textContent: detail }));
  row.role = 'option';
  return row;
}

export function openPalette(entries, placeholder) {
  const input = el('input', { className: 'palette-input', placeholder, ariaLabel: placeholder, spellcheck: false });
  const list = el('div', { id: 'palette-list', className: 'palette-list', ariaLabel: 'Results' });
  input.role = 'combobox';
  input.ariaExpanded = true;
  input.setAttribute('aria-controls', list.id);
  list.role = 'listbox';
  let found = [];
  let selected = 0;

  const choose = (entry) => {
    closeDialog();
    entry.act();
  };
  const select = (index) => {
    selected = index;
    [...list.children].forEach((row, at) => { row.ariaSelected = at === index; });
    input.ariaActiveDescendantElement = list.children[index] ?? null;
  };
  const search = () => {
    found = findEntries(entries, input.value);
    list.replaceChildren(...found.map((entry, index) => Object.assign(optionRow(entry), {
      onclick: () => choose(entry),
      onpointermove: () => select(index),
    })));
    select(0);
    list.scrollTop = 0;
  };

  input.oninput = search;
  input.onkeydown = (event) => {
    if (event.isComposing || !found.length) return;
    const step = STEPS[event.key];
    if (step) {
      select((selected + step + found.length) % found.length);
      list.children[selected].scrollIntoView({ block: 'nearest' });
    } else if (event.key !== 'Enter') return;
    else if (!event.repeat) choose(found[selected]);
    event.preventDefault();
  };
  search();
  openDialog(placeholder, input, list);
}
