import { pluginApi } from './api.js';
import { checkManifest } from './manifest.js';

// `load` imports the script, so a plugin that is refused never runs.
export async function startPlugin(manifest, load) {
  checkManifest(manifest);
  const { activate } = await load(manifest.script);
  await activate(pluginApi);
}
