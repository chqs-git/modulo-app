import { el } from '../lib/dom.js';
import { holdRedraw } from '../lib/redraw.js';
import { panesIn } from '../spaces/layout.js';
import { edit } from '../spaces/store.js';

const MIN_SHARE = 0.05;

export function divider(split, index) {
  const handle = el('div', { className: 'divider' });
  handle.onpointerdown = (event) => {
    if (event.button !== 0 || event.ctrlKey) return;
    event.preventDefault();
    drag(handle, event.pointerId, split.direction === 'row', split.children[index - 1], split.children[index]);
  };
  return handle;
}

function drag(handle, pointer, horizontal, first, second) {
  const release = holdRedraw();
  const before = handle.previousElementSibling;
  const after = handle.nextElementSibling;
  const from = before.getBoundingClientRect();
  const to = after.getBoundingClientRect();
  const start = horizontal ? from.left : from.top;
  const length = (horizontal ? to.right : to.bottom) - start;
  const sizes = [before.style.flexGrow, after.style.flexGrow];
  const total = first.size + second.size;
  let share = null;

  handle.setPointerCapture(pointer);
  handle.classList.add('dragging');
  handle.onpointermove = (move) => {
    const at = ((horizontal ? move.clientX : move.clientY) - start) / length;
    share = Math.min(Math.max(at, MIN_SHARE), 1 - MIN_SHARE);
    before.style.flexGrow = total * share;
    after.style.flexGrow = total * (1 - share);
  };
  handle.onlostpointercapture = async () => {
    handle.onpointermove = null;
    handle.onlostpointercapture = null;
    if (share !== null) {
      await edit('resize_panes', { before: panesIn(first.node)[0].id, after: panesIn(second.node)[0].id, share });
      // A saved size is redrawn from the layout. One that failed has to go back.
      [before.style.flexGrow, after.style.flexGrow] = sizes;
    }
    release();
  };
}
