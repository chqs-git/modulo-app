import { showAlert } from '../lib/alert.js';
import { invoke } from '../lib/tauri.js';
import { WebLinksAddon } from '../vendor/xterm/addon-web-links.mjs';
import { joiningFullLines } from './wrappedLines.js';

function openLink({ metaKey }, url) {
  if (metaKey) invoke('open_in_browser', { url }).catch(showAlert);
}

// Links that programs mark themselves can hide where they go, so hovering tells.
export function markedLinks(target) {
  return {
    activate: openLink,
    hover(_, url) {
      target.textContent = url;
      target.hidden = false;
    },
    leave() { target.hidden = true; },
  };
}

export function findLinks(term) {
  new WebLinksAddon(openLink).activate(joiningFullLines(term));
}
