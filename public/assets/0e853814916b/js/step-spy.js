// Lights the pill of the step being read while a tutorial scrolls, so the
// learner always sees where they are in the sticky bar. The page works without
// it: the pills are still links to each step.

import { currentStep } from './learn-flow.js';

const bar = document.querySelector('.tutorial .path-bar');
const nav = document.querySelector('.tutorial-nav');
const pills = bar ? [...bar.querySelectorAll('li')] : [];
const headings = pills.map((pill) => document.getElementById(pill.querySelector('a').getAttribute('href').slice(1)));
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// A heading's place in the document from its layout, not from where it is drawn:
// the scroll-reveal animation draws a heading not yet on screen a few pixels
// lower, so its bounding box would be off until it animates in.
const documentTop = (element) => {
  let top = 0;
  for (let node = element; node; node = node.offsetParent) top += node.offsetTop;
  return top;
};

if (pills.length && headings.every(Boolean)) {
  let shown = -2;
  let queued = false;
  // A clicked pill stays lit until the reader scrolls on their own: near the end
  // of the page the jump cannot bring its heading up to the line, and the
  // scroll position alone would light a later step.
  let pinned = null;

  // Where a jumped-to heading must land: just under the bar, however tall it is
  // (three rows of pills on a long path, one row on a phone).
  const fitOffset = () => document.documentElement.style.setProperty('--tutorial-nav', `${nav.offsetHeight}px`);

  const update = () => {
    queued = false;
    fitOffset();
    const threshold = nav.getBoundingClientRect().bottom + 48;
    const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
    const index = pinned ?? currentStep(headings.map((heading) => documentTop(heading) - window.scrollY), threshold, atBottom);
    if (index === shown) return;
    shown = index;
    pills.forEach((pill, i) => (i === index ? pill.setAttribute('aria-current', 'step') : pill.removeAttribute('aria-current')));
    // On a phone the pills scroll sideways inside the bar: keep the lit one in view.
    if (index >= 0 && bar.scrollWidth > bar.clientWidth) {
      bar.scrollTo({ left: Math.max(0, pills[index].offsetLeft - 20), behavior: reduced ? 'auto' : 'smooth' });
    }
  };

  const queue = () => {
    if (!queued) {
      queued = true;
      requestAnimationFrame(update);
    }
  };
  // A pill jumps to its step itself, landing the heading a fixed gap under the
  // bar. The browser's own anchor jump is not exact next to a sticky bar. The
  // link still works as a link without this script.
  pills.forEach((pill, i) => pill.querySelector('a').addEventListener('click', (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    pinned = i;
    const stuckBottom = parseFloat(getComputedStyle(nav).top) + nav.offsetHeight;
    const top = documentTop(headings[i]) - stuckBottom - 16;
    window.scrollTo({ top, behavior: reduced ? 'auto' : 'smooth' });
    history.replaceState(null, '', pill.querySelector('a').getAttribute('href'));
    queue();
  }));
  const release = () => {
    if (pinned === null) return;
    pinned = null;
    queue();
  };
  for (const gesture of ['wheel', 'touchmove', 'keydown']) window.addEventListener(gesture, release, { passive: true });
  window.addEventListener('scroll', queue, { passive: true });
  window.addEventListener('resize', queue);
  fitOffset();
  update();
}
