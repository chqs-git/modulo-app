import { check } from '../lib/check.js';
import { explainMissing } from '../stage/paneTypes.js';
import { pluginApi } from './api.js';

// `load` checks the manifest and imports the script. Until it is done, the run `before` this one goes on.
export async function startPlugin(run, load, before) {
  if (before) run.whenOver(before.end);
  // Also the types of the run before, or their panes would go on showing its error.
  before?.paneTypes.forEach((type) => run.paneTypes.add(type));
  run.whenOver((reason) => run.paneTypes.forEach((type) => explainMissing(type, reason)));
  try {
    const { activate } = await load();
    if (run.isOver()) return;
    check(typeof activate === 'function', 'its script must export a function “activate”');
    before?.end(`Waiting for the plugin “${run.name}” to add this pane`);
    const deactivate = await activate(pluginApi(run));
    if (typeof deactivate === 'function') run.whenOver(() => deactivate());
  } catch (error) {
    run.fail(error);
  }
}
