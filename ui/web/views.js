import { siteOf } from './address.js';
import { createWebView } from './view.js';

const views = new Map();

export const openWebView = (id) => views.get(id);

export function webView({ id, options }) {
  if (!views.has(id)) views.set(id, Object.assign(createWebView(id, options?.url ?? ''), { sentAt: options?.sent?.at }));
  return views.get(id);
}

// Only `modulo pane update` changes `sent`. A new `url` alone is an address the page moved to.
export function openSentAddress({ id, options }) {
  const view = views.get(id);
  if (!view || view.sentAt === options?.sent?.at) return;
  Object.assign(view, { sentAt: options.sent.at, saved: options.url });
  view.open(options.sent.url);
}

export function webTitle({ id, options }) {
  const view = views.get(id);
  return view?.title || siteOf(view?.url ?? options?.url) || 'Web page';
}

export function closeWebViewsExcept(paneIds) {
  for (const [id, view] of views) {
    if (paneIds.has(id)) continue;
    view.close();
    views.delete(id);
  }
}
