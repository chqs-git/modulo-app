import { panesOfSpace } from '../spaces/layout.js';
import { layout } from '../spaces/store.js';
import { openViewOf, openViewsOf, paneBody } from '../stage/paneViews.js';
import { givenFrameUnder } from './givenFrames.js';

export const openHtmlView = (id) => openViewOf('html', id);

export const htmlTitle = ({ id }) => openHtmlView(id)?.title || 'HTML page';

// Found by its pane, since `elementFromPoint` looks through an inert frame.
export function frameAt({ left, top }) {
  const under = document.elementsFromPoint(left, top);
  return openViewsOf('html').find(({ view }) => under.includes(view.slot))?.view.frame ?? givenFrameUnder(under);
}

export const findHtmlView = (source) => openViewsOf('html').find(({ view }) => view.frame.contentWindow === source);

// Every page runs from the start, also in a tab nobody looked at, so commands can read it.
export function syncHtmlPanes() {
  for (const pane of layout.spaces.flatMap(panesOfSpace).filter(({ type }) => type === 'html')) {
    paneBody(pane);
    openHtmlView(pane.id).place();
  }
}

export function reloadHtmlPanes() {
  for (const { view } of openViewsOf('html')) view.load();
}
