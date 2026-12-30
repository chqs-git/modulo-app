import { attempt } from '../lib/attempt.js';
import { splitIcon } from '../spaces/icons.js';
import { openPane, splitPane } from '../spaces/actions.js';
import { splittableTypes } from '../stage/paneTypes.js';

function pluginChoice(space, pane, side, definition) {
  const { type, split } = definition;
  const act = () => {
    const options = attempt(definition, () => split.options?.() ?? {}, () => null);
    return options && openPane({ type, options }, side, { space, pane });
  };
  return { label: split.label, icon: splitIcon(split.icon), act };
}

export const splitBar = (space, pane, side) => ({
  bar: [
    { label: 'Terminal', icon: splitIcon('terminal'), act: () => splitPane(space, pane.id, side) },
    { label: 'Web', icon: splitIcon('globe'), act: () => openPane({ type: 'web', options: { url: '' } }, side, { space, pane }) },
    ...splittableTypes().map((definition) => pluginChoice(space, pane, side, definition)),
  ],
});
