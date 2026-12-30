import { SECTIONS, describeChange, visibleName } from './files.js';
import { make } from './make.js';
import { waitForRelease } from './press.js';

export function createFileList(on) {
  const element = make('div', { className: 'git-files' });
  let rows = [];
  let buttons = [];
  let status = null;
  let chosen = null;

  function fileRow(file, section) {
    const name = visibleName(file.name);
    const change = file.origin ? `${describeChange(file)} from ${visibleName(file.origin)}` : describeChange(file);
    const choose = make('button', {
      className: 'git-file',
      type: 'button',
      title: name,
      ariaLabel: `${name}, ${change}`,
      onclick: () => on.choose(file),
    },
    make('span', { className: 'git-name', textContent: name }),
    make('span', { className: 'git-change', textContent: change }));
    const act = make('button', {
      className: 'git-button',
      type: 'button',
      textContent: section.actionLabel,
      ariaLabel: `${section.actionLabel} ${name}`,
      onclick: () => on[section.action](file.id),
    });
    rows.push({ file, choose });
    buttons.push({ button: choose, key: `choose ${file.side}`, id: file.id }, { button: act, key: `act ${file.side}`, id: file.id });
    return make('li', { className: 'git-row' }, choose, act);
  }

  function sectionOf(section, files, count, hasAll) {
    const heading = make('h3', { className: 'git-heading', textContent: `${section.title} (${count})` });
    const header = make('div', { className: 'git-row' }, heading);
    if (hasAll) {
      const all = make('button', {
        className: 'git-button',
        type: 'button',
        textContent: section.allLabel,
        onclick: () => on[section.action](null),
      });
      buttons.push({ button: all, key: `all ${section.side}`, id: null });
      header.append(all);
    }
    const list = make('ul', { className: 'git-list', ariaLabel: section.title });
    list.append(...files.map((file) => fileRow(file, section)));
    return make('section', {}, header, list);
  }

  // Showing the list again takes its buttons away, also the one that has the keyboard.
  function restoreFocus(focused) {
    if (!focused) return;
    const next = buttons.find(({ key, id }) => key === focused.key && id === focused.id)
      ?? buttons.find(({ id }) => id && id === focused.id)
      ?? buttons[0];
    next?.button.focus({ preventScroll: true });
  }

  function mark(file) {
    chosen = file;
    for (const { file, choose } of rows) {
      choose.ariaPressed = String(file.id === chosen?.id && file.side === chosen.side);
    }
  }

  function draw() {
    const { files, counts } = status;
    const focused = buttons.find(({ button }) => button === document.activeElement);
    rows = [];
    buttons = [];
    const shown = SECTIONS.filter(({ side }) => counts[side]);
    const sections = shown.map((section) => {
      const isFirstOfAction = shown.find(({ allLabel }) => allLabel === section.allLabel) === section;
      const inSection = files.filter(({ side }) => side === section.side);
      return sectionOf(section, inSection, counts[section.side], section.allLabel && isFirstOfAction);
    });
    const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
    if (!total) sections.push(make('p', { className: 'git-hint', textContent: 'Nothing changed.' }));
    if (total > files.length) {
      sections.push(make('p', { className: 'git-hint', textContent: `${total - files.length} more are not listed.` }));
    }
    element.replaceChildren(...sections);
    mark(chosen);
    restoreFocus(focused);
  }

  const drawSoon = waitForRelease(element, draw);

  return {
    element,
    mark,
    show(next, file) {
      status = next;
      chosen = file;
      drawSoon();
    },
  };
}
