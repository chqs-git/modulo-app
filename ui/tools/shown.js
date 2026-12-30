import { attempt } from '../lib/attempt.js';
import { redraw } from '../lib/redraw.js';
import { isOnThisMachine, spaceFolder } from '../spaces/layout.js';
import { current, focusCurrentPane } from '../spaces/selection.js';
import { edit, layout } from '../spaces/store.js';
import { isPaneOf, toolOf } from './registry.js';

const SAVED = 'modulo.tools';

// The type that is shown everywhere, and the one of each space for when there is none.
const shown = { global: null, spaces: {}, ...JSON.parse(localStorage.getItem(SAVED) ?? '{}') };

const ownerOf = ({ scope }, space) => (scope === 'space' ? space.id : null);

function show(tool, space, type) {
  if (tool.scope === 'global') shown.global = type;
  else shown.spaces[space.id] = type;
  localStorage.setItem(SAVED, JSON.stringify(shown));
}

// A plugin that was changed can have given its tool another scope than the one it was shown in.
function find(type, scope, space) {
  const tool = toolOf(type);
  if (tool?.scope !== scope) return undefined;
  const held = layout.tools.find((each) => each.space === ownerOf(tool, space) && isPaneOf(each, type));
  return held && { tool, pane: held.pane };
}

export function shownTool(space) {
  return find(shown.global, 'global', space) || (space && find(shown.spaces[space.id], 'space', space));
}

async function hide({ tool, pane }, space) {
  show(tool, space, null);
  if (tool.keep) redraw();
  else await edit('close_pane', { pane: pane.id });
}

export async function closeShownTool() {
  const { space } = current();
  const open = shownTool(space);
  if (!open) return;
  await hide(open, space);
  focusCurrentPane();
}

async function openTool(tool, space) {
  const folder = (space && isOnThisMachine(space) && spaceFolder(space)) || null;
  const options = attempt(tool.paneType, () => tool.options?.({ folder }) ?? {}, () => null);
  if (!options) return;
  const id = await edit('open_tool', { space: ownerOf(tool, space), pane: { type: tool.paneType.type, options } });
  if (!id) return;
  show(tool, space, tool.type);
  redraw(`tool:${id}`);
}

export async function toggleTool(type) {
  const { space } = current();
  const tool = toolOf(type);
  if (tool.scope === 'space' && !space) return;
  const open = shownTool(space);
  if (open?.tool === tool) {
    await closeShownTool();
    return;
  }
  if (open) await hide(open, space);
  await openTool(tool, space);
}
