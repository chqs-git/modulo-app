import { el } from '../lib/dom.js';

const ADDRESS = /\/plugin-files\/[\w-]+\/(\d+)\//;

const runs = new Map();
let loads = 0;

function addStyle(href, run) {
  return new Promise((resolve, reject) => {
    const link = el('link', { rel: 'stylesheet', href, onload: resolve, onerror: () => reject(new Error(`could not load ${href}`)) });
    document.head.append(link);
    run.whenOver(() => link.remove());
  });
}

export async function loadFiles({ name, script, css }, run) {
  loads += 1;
  const load = loads;
  const folder = `/plugin-files/${name}/${load}/`;
  runs.set(load, run);
  run.whenOver(() => runs.delete(load));
  const [module] = await Promise.all([import(folder + script), css && addStyle(folder + css, run)]);
  return module;
}

const runNamedIn = (trace) => runs.get(Number(ADDRESS.exec(trace)?.[1]));

// For what a plugin does on its own, as in a timer or an event listener.
export function catchStrayErrors() {
  addEventListener('error', ({ error, message, filename }) => {
    runNamedIn(`${filename}\n${error?.stack}`)?.fail(error ?? message);
  });
  addEventListener('unhandledrejection', ({ reason }) => runNamedIn(reason?.stack)?.fail(reason));
}
