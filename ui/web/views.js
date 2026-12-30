import { openViewOf } from '../stage/paneViews.js';
import { siteOf } from './address.js';

export const openWebView = (id) => openViewOf('web', id);

export function webTitle({ id, options }) {
  const view = openWebView(id);
  return view?.title || siteOf(view?.url ?? options?.url) || 'Web page';
}
