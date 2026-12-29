import { el } from '../lib/dom.js';
import { FitAddon } from '../vendor/xterm/addon-fit.mjs';
import { Terminal } from '../vendor/xterm/xterm.mjs';
import { findLinks, markedLinks } from './links.js';
import { canAttach, isLive, terminalAt } from './model.js';
import { openStream } from './stream.js';
import { displayColors, terminalTheme } from './theme.js';

const SCROLLBACK = 10_000;
const RETRY_MS = 1000;

// xterm measures its cells once, so a font that loads later would not fit them.
function loadFonts(element) {
  const { fontSize, fontFamily } = getComputedStyle(element);
  const load = (weight) => document.fonts.load(`${weight} ${fontSize} ${fontFamily}`);
  return Promise.all([load('normal'), load('bold')]).catch(() => {});
}

function lookOf(element) {
  const { fontSize, fontFamily } = getComputedStyle(element);
  return { fontFamily, fontSize: parseFloat(fontSize), theme: terminalTheme() };
}

function openXterm(element, linkTarget) {
  const term = new Terminal({
    ...lookOf(element),
    linkHandler: markedLinks(linkTarget),
    rightClickSelectsWord: false,
    scrollback: SCROLLBACK,
  });
  term.open(element);
  findLinks(term);
  return term;
}

// Lives as long as its pane, on screen or not, which is what keeps the scrollback.
export function createTerminalView(address) {
  const screen = el('div', { className: 'screen' });
  const message = el('span');
  const button = el('button', { type: 'button', textContent: 'Reattach', onclick: attach });
  const notice = el('div', { className: 'notice', hidden: true }, message, button);
  notice.role = 'status';
  const linkTarget = el('div', { className: 'link-target', hidden: true });
  const element = el('div', { className: 'terminal-view' }, screen, linkTarget, notice);
  const fit = new FitAddon();
  let term = null;
  let stream = null;
  let retry = null;
  let closed = false;
  let isStale = false;

  function attach() {
    if (stream) return;
    clearTimeout(retry);
    const request = {
      terminal: address,
      cols: term.cols,
      rows: term.rows,
      history: SCROLLBACK,
      display: displayColors(term.options.theme),
    };
    // The old screen stays until there is a new one to show.
    let repainted = false;
    const write = (bytes, done) => {
      if (!repainted) {
        repainted = true;
        notice.hidden = true;
        term.reset();
      }
      term.write(bytes, done);
    };
    stream = openStream(request, { write, ended: detached });
  }

  function detached(error) {
    stream = null;
    if (closed) return;
    const live = isLive(terminalAt(address));
    message.textContent = live ? error?.message ?? 'Detached' : 'This terminal has ended';
    button.hidden = !live;
    notice.hidden = false;
    retry = setTimeout(() => (canAttach(address) ? attach() : detached(error)), RETRY_MS);
  }

  function start() {
    term = openXterm(screen, linkTarget);
    term.loadAddon(fit);
    fit.fit();
    term.onData((data) => stream?.input(data));
    term.onBinary((data) => stream?.inputBytes(data));
    term.onResize(({ cols, rows }) => stream?.resize(cols, rows));
    if (element.parentElement === document.activeElement) term.focus();
    if (canAttach(address)) attach();
    else detached();
  }

  function applyLook() {
    isStale = false;
    Object.assign(term.options, lookOf(screen));
    fit.fit();
    stream?.recolor(displayColors(term.options.theme));
  }

  async function update() {
    if (!term || isStale) await loadFonts(screen);
    // Out of sight there is nothing to measure. Coming back resizes it.
    if (closed || !screen.clientWidth || !screen.clientHeight) return;
    if (!term) start();
    else if (isStale) applyLook();
    else fit.fit();
  }

  const resized = new ResizeObserver(() => requestAnimationFrame(update));
  resized.observe(screen);

  return {
    address,
    element,
    focus: () => term?.focus(),
    restyle() {
      isStale = true;
      update();
    },
    close() {
      closed = true;
      clearTimeout(retry);
      resized.disconnect();
      stream?.close();
      term?.dispose();
    },
  };
}
