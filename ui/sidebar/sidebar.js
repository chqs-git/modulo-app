import { $ } from '../lib/dom.js';
import { current } from '../spaces/selection.js';
import { agentsSection } from './agents.js';
import { spacesSection } from './spaces.js';
import { unplacedSection } from './unplaced.js';

export function drawSidebar() {
  const sections = $('#spaces');
  const scrolled = sections.scrollTop;
  sections.replaceChildren(...spacesSection(current().space), ...agentsSection(), ...unplacedSection());
  sections.scrollTop = scrolled;
}
