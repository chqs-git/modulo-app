// Runs inside an HTML pane, before the page's own scripts. Messages are all it shares with the app.
{
  const REPORT_MS = 1000;
  const TEXT_LIMIT = 100_000;
  const NOT_FILLED = new Set(['file', 'submit', 'button', 'reset', 'image']);
  const host = window.parent;
  const tell = (type, fields) => host.postMessage({ type, ...fields }, '*');

  function group(entries) {
    const values = new Map();
    for (const [name, given] of entries) {
      const value = given instanceof File ? given.name : given;
      values.set(name, values.has(name) ? [values.get(name), value].flat() : value);
    }
    return Object.fromEntries(values);
  }

  const typedValues = () => group([...document.forms].flatMap((form) => [...new FormData(form)]));

  // Puts back what was typed before the page was loaded again.
  function fill(values) {
    const used = new Map();
    for (const control of [...document.forms].flatMap(({ elements }) => [...elements])) {
      const { name, type, options } = control;
      if (!name || NOT_FILLED.has(type)) continue;
      const given = [values[name] ?? []].flat();
      if (type === 'checkbox' || type === 'radio') control.checked = given.includes(control.value);
      else if (options) for (const option of options) option.selected = given.includes(option.value);
      else {
        const index = used.get(name) ?? 0;
        used.set(name, index + 1);
        if (index < given.length) control.value = given[index];
      }
    }
  }

  const asksForPassword = () => document.querySelector('input[type=password i]');

  let last = '';
  let scheduled = false;

  // False when the page may not be used.
  function report() {
    scheduled = false;
    if (asksForPassword()) {
      tell('refused');
      return false;
    }
    const state = { title: document.title, text: document.body.innerText.slice(0, TEXT_LIMIT), values: typedValues() };
    const written = JSON.stringify(state);
    if (written !== last) tell('state', state);
    last = written;
    return true;
  }

  function changed() {
    if (!scheduled) setTimeout(report, REPORT_MS);
    scheduled = true;
  }

  // At once, since a plugin's frame can start over before the next report.
  function typed() {
    if (!asksForPassword()) tell('values', { values: typedValues() });
    changed();
  }

  function begin(values) {
    if (values) fill(values);
    report();
    for (const type of ['input', 'change']) addEventListener(type, typed);
    addEventListener('reset', changed);
    const options = { subtree: true, childList: true, characterData: true, attributeFilter: ['type'] };
    new MutationObserver(changed).observe(document, options);
    const root = document.documentElement;
    new ResizeObserver(() => tell('height', { height: root.offsetHeight })).observe(root);
  }

  const methodOf = ({ target, submitter }) => submitter?.getAttribute('formmethod') ?? target.getAttribute('method');

  function submitted(event) {
    if (event.defaultPrevented || methodOf(event)?.toLowerCase() === 'dialog') return;
    event.preventDefault();
    if (report()) tell('submit', { values: group(new FormData(event.target, event.submitter)) });
  }

  // Added anew for each event, so it comes after the page's own listeners, which may prevent it.
  function addLast(type, listener) {
    addEventListener(type, () => {
      removeEventListener(type, listener);
      addEventListener(type, listener);
    }, true);
  }

  addLast('submit', submitted);

  addEventListener('pointerdown', () => tell('pressed'), true);
  addEventListener('keydown', () => tell('typed'), true);
  addEventListener('keydown', ({ key, keyCode, isComposing, defaultPrevented }) => {
    // WebKit gives the Escape that ends a composition the key code 229.
    if (key === 'Escape' && !isComposing && keyCode !== 229 && !defaultPrevented) tell('escaped');
  });
  let hasPaneMenu = false;
  // A text field keeps the system's own menu, for pasting and spelling.
  function menuAsked(event) {
    if (!hasPaneMenu || event.defaultPrevented || event.target.closest(':read-write')) return;
    event.preventDefault();
    tell('menu', { left: event.clientX, top: event.clientY });
  }
  addLast('contextmenu', menuAsked);
  addEventListener('blur', () => tell('left'));

  function dress({ tokens, scheme }) {
    const { style } = document.documentElement;
    for (const [name, value] of Object.entries(tokens)) style.setProperty(name, value);
    style.colorScheme = scheme;
  }

  const parsed = new Promise((resolve) => { document.addEventListener('DOMContentLoaded', resolve, { once: true }); });

  addEventListener('message', ({ source, data }) => {
    if (source !== host) return;
    if (data.type === 'look') dress(data.look);
    if (data.type !== 'start') return;
    hasPaneMenu = Boolean(data.hasPaneMenu);
    parsed.then(() => begin(data.values));
  });
  tell('ready');
}
