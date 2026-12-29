const BY_URGENCY = ['idle', 'done', 'working', 'error', 'blocked'];

const NAMES = { error: 'failed' };

export const statusName = (state) => NAMES[state] ?? state;

export const mostUrgent = (states) => states.reduce(
  (most, state) => (BY_URGENCY.indexOf(state) > BY_URGENCY.indexOf(most) ? state : most),
  'idle',
);
