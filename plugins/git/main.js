import { openGit } from './src/panel.js';

export function activate(modulo) {
  const stops = new Set();
  modulo.tools.register({
    type: 'git',
    title: 'Git',
    icon: 'git-branch',
    options: ({ folder }) => ({ folder }),
    open: (pane) => openGit({ modulo, pane, stops }),
  });
  return () => stops.forEach((stop) => stop());
}
