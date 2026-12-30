const OUTCOMES = { blocked: 'needs you', done: 'finished', error: 'failed' };
const ALREADY_TOLD = new Set(['idle', 'done', 'error']);

export function snapshotOf(terminal, before) {
  const { status, finished_ms: finished, reason, exit_code: code } = terminal;
  return {
    live: finished === null,
    failed: reason === 'exited' ? code !== 0 : reason !== 'killed',
    state: status?.state,
    // herdr-core clears the status just before it reports an exit.
    lastState: status?.state ?? before?.lastState,
    message: status?.msg,
  };
}

export const snapshotOfStatus = (status) => ({ live: true, state: status?.state, message: status?.message });

export function newsBetween(before, after) {
  if (!before || !after) return null;
  if (before.live && !after.live) {
    if (ALREADY_TOLD.has(before.lastState)) return null;
    return after.failed ? OUTCOMES.error : OUTCOMES.done;
  }
  if (before.state === after.state) return null;
  if (before.state === 'working' && after.state === 'idle') return OUTCOMES.done;
  return OUTCOMES[after.state] ?? null;
}
