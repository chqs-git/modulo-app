import { showAlert } from '../lib/alert.js';
import { invoke } from '../lib/tauri.js';
import { panesOfSpace, spaceName } from '../spaces/layout.js';
import { layout } from '../spaces/store.js';
import { paneStatus, paneTitle, paneTypeOf } from '../stage/paneTypes.js';
import { terminalAt } from '../terminals/model.js';
import { newsBetween, snapshotOf, snapshotOfStatus } from './change.js';

let known = new Map();
let isChecking = false;
let isAskedAgain = false;

function snapshotOfPane(pane, before) {
  if (pane.type !== 'terminal') return paneTypeOf(pane) && snapshotOfStatus(paneStatus(pane));
  const terminal = terminalAt(pane.options.terminal);
  return terminal && snapshotOf(terminal, before);
}

function check() {
  const seen = new Map();
  for (const space of layout.spaces) {
    for (const pane of panesOfSpace(space)) {
      const before = known.get(pane.id);
      const now = snapshotOfPane(pane, before);
      const news = newsBetween(before, now);
      seen.set(pane.id, now);
      if (news) {
        const body = now.message || spaceName(space);
        invoke('notify_in_background', { title: `${paneTitle(pane)} ${news}`, body }).catch(showAlert);
      }
    }
  }
  known = seen;
}

// A plugin that fails while asked for its status asks for a check too. Inside this one it would tell the same
// news twice, so it comes after, and only once.
export function notifyChanges() {
  isAskedAgain = isChecking;
  if (isChecking) return;
  isChecking = true;
  try {
    check();
    if (isAskedAgain) check();
  } finally {
    isChecking = false;
  }
}
