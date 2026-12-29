import { panesOfSpace, spaceName, tabName } from '../spaces/layout.js';
import { openSpace, openTab, selectPane } from '../spaces/selection.js';
import { layout } from '../spaces/store.js';
import { paneTitle } from '../stage/paneTypes.js';

export function places() {
  const { spaces } = layout;
  return [
    ...spaces.map((space) => ({ label: spaceName(space), detail: 'Space', act: () => openSpace(space.id) })),
    ...spaces.flatMap((space) => space.tabs.map((tab) => (
      { label: tabName(tab), detail: `Tab in ${spaceName(space)}`, act: () => openTab(space, tab) }))),
    ...spaces.flatMap((space) => panesOfSpace(space).map((pane) => (
      { label: paneTitle(pane), detail: `Pane in ${spaceName(space)}`, act: () => selectPane(pane.id) }))),
  ];
}
