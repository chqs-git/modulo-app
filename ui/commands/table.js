// Written the way Tauri's menu reads them. The settings file can change every shortcut.
export const commands = [
  { id: 'palette.open', group: 'View', title: 'Command palette', shortcut: 'Cmd+K' },
  { id: 'sidebar.focus', group: 'View', title: 'Focus the sidebar', shortcut: 'Cmd+S' },
  { id: 'attention.go', group: 'View', title: 'Go to the pane that needs you', shortcut: 'Cmd+J' },
  { id: 'appearance.open', group: 'View', title: 'Edit appearance', shortcut: 'Shift+Cmd+A', keywords: 'theme' },
  { id: 'config.edit', group: 'View', title: 'Edit config.json', shortcut: 'Shift+Cmd+E' },
  { id: 'help.open', group: 'View', title: 'Keyboard shortcuts', shortcut: 'Shift+Cmd+K' },

  { id: 'space.new', group: 'Space', title: 'New space', shortcut: 'Cmd+N' },
  { id: 'space.next', group: 'Space', title: 'Next space', shortcut: 'Alt+Cmd+ArrowDown', repeats: true },
  { id: 'space.previous', group: 'Space', title: 'Previous space', shortcut: 'Alt+Cmd+ArrowUp', repeats: true },
  { id: 'space.rename', group: 'Space', title: 'Rename space', shortcut: 'Ctrl+Cmd+R' },
  { id: 'space.close', group: 'Space', title: 'Close space', shortcut: 'Ctrl+Cmd+W' },

  { id: 'tab.new', group: 'Tab', title: 'New tab', shortcut: 'Shift+Cmd+T' },
  { id: 'tab.cycle', group: 'Tab', title: 'Cycle through tabs', shortcut: 'Cmd+T', repeats: true },
  { id: 'tab.next', group: 'Tab', title: 'Next tab', shortcut: 'Alt+Cmd+ArrowRight', repeats: true },
  { id: 'tab.previous', group: 'Tab', title: 'Previous tab', shortcut: 'Alt+Cmd+ArrowLeft', repeats: true },
  { id: 'tab.rename', group: 'Tab', title: 'Rename tab', shortcut: 'Shift+Cmd+R' },
  { id: 'tab.close', group: 'Tab', title: 'Close tab', shortcut: 'Shift+Cmd+W' },

  { id: 'pane.split-right', group: 'Pane', title: 'Split right', shortcut: 'Cmd+D' },
  { id: 'pane.split-down', group: 'Pane', title: 'Split down', shortcut: 'Shift+Cmd+D' },
  { id: 'pane.cycle', group: 'Pane', title: 'Cycle through panes', shortcut: 'Cmd+P', repeats: true },
  { id: 'pane.next', group: 'Pane', title: 'Next pane', shortcut: 'Shift+Cmd+ArrowRight', repeats: true },
  { id: 'pane.previous', group: 'Pane', title: 'Previous pane', shortcut: 'Shift+Cmd+ArrowLeft', repeats: true },
  { id: 'pane.rename', group: 'Pane', title: 'Rename pane', shortcut: 'Cmd+R' },
  { id: 'pane.close', group: 'Pane', title: 'Close pane', shortcut: 'Cmd+W' },

  { id: 'web.open', group: 'Web', title: 'Open a web page', shortcut: 'Cmd+O' },
  { id: 'web.address', group: 'Web', title: 'Edit the address', shortcut: 'Cmd+L' },
  { id: 'web.back', group: 'Web', title: 'Go back a page', shortcut: 'Ctrl+Cmd+ArrowLeft' },
  { id: 'web.forward', group: 'Web', title: 'Go forward a page', shortcut: 'Ctrl+Cmd+ArrowRight' },
  { id: 'web.reload', group: 'Web', title: 'Reload the page', shortcut: 'Ctrl+Cmd+L' },
];

export const commandGroups = [...new Set(commands.map(({ group }) => group))]
  .map((title) => ({ title, commands: commands.filter(({ group }) => group === title) }));

export const usualShortcuts = Object.fromEntries(commands.map(({ id, shortcut }) => [id, shortcut]));

export function remapShortcuts(shortcuts) {
  for (const command of commands) command.shortcut = shortcuts[command.id];
}
