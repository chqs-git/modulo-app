// One run of a plugin. Everything it adds is taken back when the run ends, and a reload is a new run.
export function createRun(name, { log, whenFailed }) {
  const endings = new Set();
  let isOver = false;

  function takeBack(act, reason) {
    try {
      act(reason);
    } catch (error) {
      log(describe(error));
    }
  }

  const run = {
    name,
    log,
    paneTypes: new Set(),
    isOver: () => isOver,
    // Gives a function that takes `act` off the list again.
    whenOver(act) {
      if (isOver) takeBack(act);
      else endings.add(act);
      return () => endings.delete(act);
    },
    // `reason` is shown in the panes it leaves behind.
    end(reason) {
      if (isOver) return;
      isOver = true;
      for (const act of [...endings].reverse()) takeBack(act, reason);
    },
    fail(error) {
      if (isOver) return;
      log(describe(error));
      const problem = String(error?.message || error) || 'unknown error';
      run.end(`The plugin “${name}” was turned off: ${problem}`);
      whenFailed(problem);
    },
    guard: (act) => async (...given) => {
      try {
        await act(...given);
      } catch (error) {
        run.fail(error);
      }
    },
  };
  return run;
}

// WebKit leaves the message out of the stack, and keeps the place of a syntax error to itself.
function describe(error) {
  const place = error?.sourceURL && `at ${error.sourceURL}:${error.line}`;
  return [error?.message ?? error, place, error?.stack].filter(Boolean).join('\n');
}
