import { endingWith } from '../terminals/model.js';

export function closeItem(label, panes, act) {
  const terminals = panes.filter(({ type }) => type === 'terminal').map(({ options }) => options.terminal);
  const { size } = endingWith(terminals);
  if (size < 2) return { label, act, tone: 'danger' };
  return { label: `${label}…`, tone: 'danger', items: [{ label: `End ${size} terminals`, act, tone: 'danger' }] };
}
