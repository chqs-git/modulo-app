import { $ } from '../lib/dom.js';
import { holdRedraw, redraw } from '../lib/redraw.js';
import { current } from '../spaces/selection.js';
import { focusPaneBody, paneBody } from '../stage/paneViews.js';
import { shownTool } from './shown.js';

const WIDTH = 'modulo.tool-width';

export const isToolFocused = () => $('#tool').contains(document.activeElement);

export const focusTool = () => redraw($('#tool').dataset.key);

export function drawTool() {
  const open = shownTool(current().space);
  const panel = $('#tool');
  panel.hidden = !open;
  $('#tool-divider').hidden = !open;
  const key = open && `tool:${open.pane.id}`;
  if (panel.dataset.key === key) return;
  if (!open) {
    delete panel.dataset.key;
    panel.replaceChildren();
    return;
  }
  panel.dataset.key = key;
  panel.ariaLabel = open.tool.title;
  panel.onfocus = () => focusPaneBody(open.pane);
  panel.replaceChildren(paneBody(open.pane));
}

function setWidth(width) {
  $('#tool').style.width = `${width}px`;
}

function drag(event) {
  if (event.button !== 0 || event.ctrlKey) return;
  event.preventDefault();
  const divider = event.currentTarget;
  const panel = $('#tool');
  const release = holdRedraw();
  const { right } = panel.getBoundingClientRect();
  divider.setPointerCapture(event.pointerId);
  divider.classList.add('dragging');
  divider.onpointermove = ({ clientX }) => setWidth(right - clientX);
  divider.onlostpointercapture = () => {
    divider.onpointermove = null;
    divider.onlostpointercapture = null;
    divider.classList.remove('dragging');
    localStorage.setItem(WIDTH, panel.offsetWidth);
    release();
  };
}

export function prepareToolPanel() {
  const width = localStorage.getItem(WIDTH);
  if (width) setWidth(width);
  $('#tool-divider').onpointerdown = drag;
}
