import { chooseTheme } from '../config/follow.js';
import { currentTheme } from '../config/look.js';
import { themes } from '../config/themes.js';
import { showAlert } from '../lib/alert.js';
import { closeDialog, openDialog } from '../lib/dialog.js';
import { el } from '../lib/dom.js';

const SHOWN_STATES = ['working', 'blocked', 'done', 'error'];

function sample(id) {
  const colors = el('span', { className: 'theme-sample', ariaHidden: true },
    'Aa', ...SHOWN_STATES.map((state) => el('span', { className: `dot ${state}` })));
  colors.dataset.theme = id;
  return colors;
}

function choose(id) {
  chooseTheme(id).catch((error) => {
    closeDialog();
    showAlert(`Could not save the theme: ${error.message}`);
  });
}

function themeRow({ id, title }) {
  const checked = id === currentTheme();
  const radio = el('input', { type: 'radio', name: 'theme', checked, autofocus: checked, onchange: () => choose(id) });
  return el('label', { className: 'option theme' }, radio, el('span', { className: 'name', textContent: title }), sample(id));
}

export function openAppearance() {
  const list = el('div', { ariaLabel: 'Theme' }, ...themes.map(themeRow));
  list.role = 'radiogroup';
  openDialog('Appearance',
    el('h2', { className: 'heading', textContent: 'Appearance' }),
    list,
    el('p', { className: 'note', textContent: 'Change colours, fonts, sizes and shortcuts in ~/.modulo/config.json' }));
}
