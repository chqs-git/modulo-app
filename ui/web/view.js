import { showAlert } from '../lib/alert.js';
import { el, iconButton } from '../lib/dom.js';
import { invoke } from '../lib/tauri.js';
import { readAddress } from './address.js';
import { createStandIn } from './picture.js';
import { syncWebPanes } from './sync.js';

// The page itself is a native view, which `syncWebPanes` keeps over the `page` element.
export function createWebView(id, url) {
  const address = el('input', {
    className: 'address', value: url, spellcheck: false, placeholder: 'Search or type an address', ariaLabel: 'Address',
  });
  const page = el('div', { className: 'web-page', textContent: url ? '' : 'Search or type an address, then press Enter' });
  const bar = el('progress', { max: 1, hidden: true, ariaLabel: 'Loading the page' });
  const go = (to, fields = {}) => {
    // Its last page is still loaded, and is not the one to try again.
    if (to === 'reload' && view.failed) return go('address', { url: view.url });
    return invoke('web_go', { pane: id, going: { to, ...fields } }).catch(showAlert);
  };
  const button = (label, title, to) => iconButton(label, title, () => view.url && go(to));

  async function focus() {
    if (!view.url || view.failed) return address.focus();
    // Focus left on an element here would come back to it, and away from the web page.
    document.activeElement?.blur();
    await syncWebPanes();
    if (document.activeElement === document.body) await go('focus');
  }

  function open() {
    const typed = readAddress(address.value);
    if (!typed) return address.value.trim() && showAlert(`“${address.value}” is not a web address`);
    view.open(typed);
    return focus();
  }

  address.onfocus = () => address.select();
  address.onkeydown = (event) => {
    if (event.isComposing) return;
    if (event.key === 'Enter') open();
    if (event.key === 'Escape') {
      address.value = view.url;
      focus();
    }
  };

  const element = el('div', { className: 'web-view' },
    el('div', { className: 'web-bar' },
      button('‹', 'Back', 'back'), button('›', 'Forward', 'forward'), button('↻', 'Reload', 'reload'), address, bar),
    page);
  const resized = new ResizeObserver(syncWebPanes);
  resized.observe(page);

  const view = {
    element,
    page,
    standIn: createStandIn(id, page),
    url,
    title: '',
    saved: url,
    failed: false,
    go,
    focus,
    focusAddress: () => address.focus(),
    open(next) {
      const wasOpen = Boolean(view.url);
      view.moveTo(next);
      if (wasOpen) go('address', { url: next });
    },
    moveTo(next) {
      // Only a message goes: a page can move on behind its picture.
      if (view.failed || !view.url) page.textContent = '';
      view.url = next;
      view.failed = false;
      if (document.activeElement !== address) address.value = next;
    },
    fail(next, message) {
      view.moveTo(next);
      view.failed = true;
      // A picture still on its way would wipe the message.
      view.standIn.drop();
      page.textContent = message;
    },
    // `null` once the page has loaded.
    showProgress(progress) {
      bar.hidden = progress === null;
      bar.value = progress ?? 0;
    },
    close: () => resized.disconnect(),
  };
  return view;
}
