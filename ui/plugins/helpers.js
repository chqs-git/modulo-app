import { check } from '../lib/check.js';
import { Channel, invoke } from '../lib/tauri.js';

const RETRY_MS = 1000;

const ignore = () => {};
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

export function connectHelper(run, pane, { after = 0, onMessage, onCaughtUp, onExit }) {
  check(run.helper, `the plugin “${run.name}” has no “helper” in its plugin.json`);
  let isConnected = true;

  function tell(callback, ...given) {
    if (isConnected && callback) run.guard(callback)(...given);
  }

  function readLine({ text, position }) {
    let message;
    try {
      message = JSON.parse(text);
    } catch {
      run.log(`the helper wrote a line that is not JSON: ${text}`);
      return;
    }
    tell(onMessage, message, position);
  }

  const heard = new Channel();
  heard.onmessage = ({ type, lines, isRunning, message }) => {
    if (type === 'lines') lines.forEach(readLine);
    if (type === 'caughtUp') tell(onCaughtUp, isRunning);
    if (type === 'exited') tell(onExit);
    if (type === 'failed' && isConnected) run.fail(new Error(message));
  };

  // An error from the app has no trace that leads to the plugin, so it is logged here.
  const ask = (command, fields) => invoke(command, { pane, ...fields }).catch((error) => {
    run.log(`helper: ${error.message}`);
    throw new Error(error.message);
  });

  // herdr-core may be restarting, and a pane that missed its helper would stay blank.
  async function connect() {
    let logged;
    for (;;) {
      try {
        return await invoke('helper_connect', { pane, after, heard });
      } catch ({ kind, message }) {
        if (message !== logged) run.log(`helper: ${message}`);
        logged = message;
        if (kind === 'closed') throw new Error(message);
      }
      await wait(RETRY_MS);
      check(isConnected, 'no longer connected to the helper');
    }
  }
  const connecting = connect();
  connecting.catch(ignore);

  // One at a time, since the app can finish them in another order.
  let last = connecting;
  function inTurn(act) {
    const done = last.catch(ignore).then(act);
    last = done;
    return done;
  }

  let stops = 0;
  let starting = Promise.resolve();
  let stopping = Promise.resolve();

  function start({ args = [], folder = null } = {}) {
    const stopsBefore = stops;
    return inTurn(async () => {
      await stopping.catch(ignore);
      if (stops !== stopsBefore) return;
      starting = ask('helper_start', { plugin: run.name, program: run.helper, args, folder });
      await starting;
    });
  }

  // Takes back the starts still waiting, but does not wait for its turn: a helper that no longer reads
  // holds up every message after it.
  function stop() {
    stops += 1;
    stopping = Promise.allSettled([starting, stopping]).then(() => ask('helper_stop'));
    return stopping;
  }

  function disconnect() {
    if (!isConnected) return;
    isConnected = false;
    connecting.then((connection) => invoke('helper_disconnect', { connection })).catch(ignore);
  }
  run.whenOver(disconnect);

  return {
    start,
    send: (message) => {
      const line = JSON.stringify(message);
      return inTurn(() => ask('helper_send', { line }));
    },
    stop,
    disconnect,
  };
}
