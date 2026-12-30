import { createWebView } from './view.js';
import { webTitle } from './views.js';

function open({ id, options, element }) {
  const view = createWebView(id, options.url ?? '', element);
  let sentAt = options.sent?.at;
  // Only `modulo pane update` changes `sent`. A new `url` alone is an address the page moved to.
  const update = ({ url, sent }) => {
    if (sent?.at === sentAt) return;
    sentAt = sent.at;
    view.saved = url;
    view.open(sent.url);
  };
  return Object.assign(view, { update });
}

export const webPaneType = { type: 'web', title: webTitle, open };
