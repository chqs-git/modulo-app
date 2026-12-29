import { redraw } from '../lib/redraw.js';
import { invoke } from '../lib/tauri.js';
import { isOnThisMachine, spaceFolder } from './layout.js';
import { layout } from './store.js';

const CHECK_MS = 2000;

let branches = {};

export const spaceBranch = (space) => (isOnThisMachine(space) ? branches[spaceFolder(space)] : undefined);

// herdr-core has no event for a branch change.
export async function followBranches() {
  const folders = [...new Set(layout.spaces.filter(isOnThisMachine).map(spaceFolder))];
  // A failed check keeps the last answer, and the next one is seconds away.
  const found = await invoke('git_branches', { folders }).catch(() => branches);
  const changed = folders.some((folder) => found[folder] !== branches[folder]);
  branches = found;
  if (changed) redraw();
  setTimeout(followBranches, CHECK_MS);
}
