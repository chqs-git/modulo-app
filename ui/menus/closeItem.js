import { endingWith } from '../terminals/model.js';

export function closeItem(label, panes, act) {
  const terminals = panes.filter(({ type }) => type === 'terminal').map(({ options }) => options.terminal);
  const { size } = endingWith(terminals);
  if (size < 2) return { label, act, danger: true };
  return { label: `${label}…`, danger: true, items: [{ label: `End ${size} terminals and close`, act, danger: true }] };
}
