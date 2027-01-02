import { openAppearance } from '../appearance/appearance.js';
import { goToWaitingPane } from '../attention/needsYou.js';
import { editConfig } from '../config/follow.js';
import { showAlert } from '../lib/alert.js';
import { check } from '../lib/check.js';
import { closeDialog } from '../lib/dialog.js';
import { $ } from '../lib/dom.js';
import { closeOverlay } from '../lib/overlay.js';
import { closeMenu, openMenuOver } from '../menus/menu.js';
import { finishEditing } from '../menus/rename.js';
import { closePaneItem, renamePane } from '../menus/paneMenu.js';
import { closeSpaceItem, renameSpace } from '../menus/spaceMenu.js';
import { splitBar } from '../menus/splitBar.js';
import { closeTabItem, renameTab } from '../menus/tabMenu.js';
import { openPalette } from '../palette/palette.js';
import { places } from '../palette/places.js';
import { openPlugins } from '../plugins/settings.js';
import { focusSidebar } from '../sidebar/keyboard.js';
import { newSpace, newTab, openWebPage } from '../spaces/actions.js';
import { panesIn } from '../spaces/layout.js';
import { importHerdrSpaces } from '../spaces/importHerdr.js';
import { current, openSpace, openTab, selectPane } from '../spaces/selection.js';
import { layout } from '../spaces/store.js';
import { isToolFocused } from '../tools/panel.js';
import { closeShownTool } from '../tools/shown.js';
import { openWebView } from '../web/views.js';
import { openHelp } from './help.js';
import { symbols } from './shortcuts.js';
import { commands } from './table.js';

function step(items, item, by, open) {
  if (item) open(items[(items.indexOf(item) + by + items.length) % items.length]);
}

const stepSpace = ({ space }, by) => step(layout.spaces, space, by, ({ id }) => openSpace(id));
const stepTab = ({ space, tab }, by) => step(space?.tabs, tab, by, (next) => openTab(space, next));
const stepPane = ({ tab, pane }, by) => step(tab && panesIn(tab.layout), pane, by, ({ id }) => selectPane(id));

// A pane that was just added may not be drawn yet.
const shownPane = ({ id }) => $(`[data-key="pane:${id}"]`) ?? $('#stage');
const split = ({ space, pane }, side) => pane && openMenuOver(shownPane(pane), [splitBar(space, pane, side)]);

const goInPage = ({ pane }, to) => {
  const view = openWebView(pane?.id);
  if (view?.url) view.go(to);
};

// Closing several terminals asks first, as it does in the menus.
const close = ({ act, items }) => (items ? openPalette(items, 'Are you sure?') : act());

export const actions = {
  'palette.open': () => openPalette([...commandEntries(), ...places()], 'Find a command, space, tab or pane'),
  'sidebar.focus': focusSidebar,
  'attention.go': goToWaitingPane,
  'appearance.open': openAppearance,
  'config.edit': () => editConfig().catch(showAlert),
  'help.open': openHelp,

  'space.new': newSpace,
  'space.next': (shown) => stepSpace(shown, 1),
  'space.previous': (shown) => stepSpace(shown, -1),
  'space.rename': ({ space }) => space && renameSpace(space),
  'space.close': ({ space }) => space && close(closeSpaceItem(space)),

  'tab.new': ({ space }) => (space ? newTab(space) : newSpace()),
  'tab.cycle': (shown) => stepTab(shown, 1),
  'tab.next': (shown) => stepTab(shown, 1),
  'tab.previous': (shown) => stepTab(shown, -1),
  // A lone tab has no strip to edit in, so the title stands in.
  'tab.rename': ({ space, tab }) => tab && renameTab(tab, space.tabs.length > 1 ? undefined : 'title'),
  'tab.close': ({ tab }) => tab && close(closeTabItem(tab)),

  'pane.split-right': (shown) => split(shown, 'right'),
  'pane.split-down': (shown) => split(shown, 'down'),
  'pane.cycle': (shown) => stepPane(shown, 1),
  'pane.next': (shown) => stepPane(shown, 1),
  'pane.previous': (shown) => stepPane(shown, -1),
  'pane.rename': ({ pane }) => pane?.type === 'terminal' && renamePane(pane, 'title'),
  'pane.close': ({ pane }) => (isToolFocused() ? closeShownTool() : pane && close(closePaneItem(pane))),

  'web.open': (shown) => openWebPage(shown),
  'web.address': ({ pane }) => openWebView(pane?.id)?.focusAddress(),
  'web.back': (shown) => goInPage(shown, 'back'),
  'web.forward': (shown) => goInPage(shown, 'forward'),
  'web.reload': (shown) => goInPage(shown, 'reload'),
};

// Found in the palette only: the menu and the settings file know the app's own commands.
export function addCommand({ id, title, keywords, run }) {
  check(!Object.hasOwn(actions, id), `there is already a command “${id}”`);
  check([id, title].every((text) => typeof text === 'string' && text), 'a command needs an “id” and a “title”');
  actions[id] = () => run();
  commands.push({ id, title, keywords });
}

// Without a shortcut: a new one could clash with a user's own, and then their whole settings file is refused.
addCommand({ id: 'plugins.open', title: 'Plugins', keywords: 'extensions settings', run: () => openPlugins() });
addCommand({ id: 'herdr.import', title: 'Import Herdr spaces', keywords: 'herdr.app move', run: importHerdrSpaces });

export function removeCommand(id) {
  delete actions[id];
  commands.splice(commands.findIndex((command) => command.id === id), 1);
}

export async function runCommand(id) {
  await finishEditing();
  closeMenu();
  closeDialog();
  closeOverlay();
  return actions[id](current());
}

const commandEntries = () => commands.filter(({ id }) => id !== 'palette.open').map(({ id, title, shortcut, keywords }) => ({
  label: title,
  detail: shortcut && symbols(shortcut),
  keywords,
  act: () => runCommand(id),
}));
