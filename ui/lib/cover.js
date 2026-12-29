import { holdRedraw } from './redraw.js';

const covers = new Set();
let react = () => {};

export const isStageCovered = () => covers.size > 0;

export function whenCoverChanges(callback) {
  react = callback;
}

export const coverMoved = () => react();

function overlaps(cover, box) {
  if (!cover.element) return true;
  const { left, top, right, bottom } = cover.element.getBoundingClientRect();
  return left < box.right && right > box.left && top < box.bottom && bottom > box.top;
}

export const isCovered = (box) => [...covers].some((cover) => overlaps(cover, box));

// For anything drawn over the panes: web pages are native views, so they would show on top of it.
// Without an element it covers them all.
export function coverStage(element = null) {
  const release = holdRedraw();
  const cover = { element };
  covers.add(cover);
  react();
  return () => {
    covers.delete(cover);
    release();
    react();
  };
}
