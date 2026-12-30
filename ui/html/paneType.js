import { createHtmlView } from './view.js';
import { htmlTitle } from './views.js';

export const htmlPaneType = {
  type: 'html',
  title: htmlTitle,
  open: ({ id, element }) => createHtmlView(id, element),
};
