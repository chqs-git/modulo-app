import { el } from '../lib/dom.js';
import { icon } from '../lib/icon.js';
import { splitIcon } from '../spaces/icons.js';
import { toolsFor } from './registry.js';
import { shownTool, toggleTool } from './shown.js';

export function toolButtons(space) {
  const open = shownTool(space)?.tool;
  return toolsFor(space).map((tool) => {
    const { type, title } = tool;
    const button = el('button', {
      type: 'button',
      className: 'icon-button tool-button',
      title,
      ariaLabel: title,
      ariaPressed: String(tool === open),
      onclick: () => toggleTool(type),
    }, icon(splitIcon(tool.icon)));
    button.dataset.key = `tool-button:${type}`;
    return button;
  });
}
