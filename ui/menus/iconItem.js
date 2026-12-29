import { spaceIcons } from '../spaces/icons.js';

export const iconItem = (keep) => ({
  label: 'Change icon…',
  items: [{
    wide: true,
    grid: spaceIcons.map(({ name, file }) => ({ label: name, icon: file, act: () => keep(name) })),
  }],
});
