import { siteOf } from './address.js';
import { createWebView } from './view.js';

const views = new Map();

export const openWebView = (id) => views.get(id);

export function webView({ id, options }) {
  if (!views.has(id)) views.set(id, createWebView(id, options?.url ?? ''));
  return views.get(id);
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
