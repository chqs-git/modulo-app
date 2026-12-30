// Each one is a file in vendor/lucide. To add more, copy them from the lucide-static package.
const NAMES = [
  'folder', 'house', 'terminal', 'code', 'globe', 'box', 'book', 'message-square',
  'star', 'heart', 'zap', 'flask-conical', 'git-branch', 'bug', 'database', 'server',
  'cloud', 'cpu', 'monitor', 'smartphone', 'wrench', 'hammer', 'settings', 'key',
  'lock', 'shield', 'rocket', 'package', 'layers', 'puzzle', 'pencil', 'palette',
  'image', 'camera', 'music', 'gamepad-2', 'mail', 'calendar', 'clock', 'search',
  'chart-line', 'wallet', 'shopping-cart', 'briefcase', 'graduation-cap', 'coffee', 'leaf', 'bot',
];

const fileOf = (name) => `../vendor/lucide/${name}`;

export const spaceIcons = NAMES.map((name) => ({ name, file: fileOf(name) }));

const chosenOr = (name, usual) => fileOf(NAMES.includes(name) ? name : usual);

export const spaceIcon = (space) => chosenOr(space.icon, 'folder');

export const agentIcon = (name) => chosenOr(name, 'bot');

export const splitIcon = (name) => chosenOr(name, 'puzzle');

export const terminalIcon = fileOf('terminal');
