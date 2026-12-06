// The platform choice on /learn/. Picking a platform marks it done and lights
// the first stage of its path (Install); the stage boxes become links to that
// platform's pages. The pick is remembered for the tab, so coming back from a
// tutorial shows it again. Each choice is also a real link to its first page, so
// without this script a click simply goes there.

import { pagesOf, stageStates } from './learn-flow.js';

const row = document.querySelector('.top-row');
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const plain = (event) => !(event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0);

// Draws the stage boxes for the stage in view; the platform box stays as it was.
function showStages(pages, current) {
  const [platformBox, ...boxes] = row.querySelectorAll('.top-box');
  platformBox.className = 'top-box is-start';
  platformBox.removeAttribute('aria-current');
  stageStates(pages.length, current).forEach((state, index) => {
    const box = boxes[index];
    box.className = `top-box is-${state}`;
    if (state === 'current') box.setAttribute('aria-current', 'step');
    else box.removeAttribute('aria-current');
    const link = document.createElement('a');
    link.className = 'top-label';
    link.href = pages[index].href;
    link.textContent = pages[index].title;
    const note = document.createElement('span');
    note.className = 'top-note';
    note.textContent = pages[index].outcome;
    box.replaceChildren(link, note);
  });
}

const KEY = 'learn-platform';
const STAGE_KEY = 'learn-stage';
const keep = (key, value) => { try { sessionStorage.setItem(key, value); } catch { /* private window: the pick is simply not kept */ } };
const recall = (key) => { try { return sessionStorage.getItem(key); } catch { return null; } };

// Marks a choice as picked and draws its stages, the given one highlighted.
function pick(choice, stage, scroll) {
  let pages;
  try {
    pages = pagesOf(choice.dataset.pages);
  } catch {
    return false;
  }
  row.querySelectorAll('.top-choice').forEach((other) => other.classList.toggle('is-picked', other === choice));
  showStages(pages, Math.min(stage, pages.length - 1));
  if (scroll) row.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  return true;
}

// One listener for the row, so it survives the row being redrawn.
row.addEventListener('click', (event) => {
  if (!plain(event)) return;
  const choice = event.target.closest('.top-choice[data-pages]');
  if (choice) {
    event.preventDefault();
    if (pick(choice, 0, true)) {
      keep(KEY, choice.getAttribute('href'));
      keep(STAGE_KEY, '0');
    } else window.location.href = choice.href;
    return;
  }
  // A stage box is a link to its page; it lights up as the page opens and
  // stays lit when you come back.
  const box = event.target.closest('.top-box:not(.is-start)');
  if (!box || !box.querySelector('a.top-label')) return;
  const index = [...row.querySelectorAll('.top-box:not(.is-start)')].indexOf(box);
  const picked = row.querySelector('.top-choice.is-picked');
  if (picked) {
    keep(STAGE_KEY, String(index));
    pick(picked, index, false);
  }
});

// Coming back from a tutorial, whether the browser restored the page or loaded
// it fresh, shows the platform and stage picked before.
const before = recall(KEY);
const earlier = before && [...row.querySelectorAll('.top-choice[data-pages]')].find((choice) => choice.getAttribute('href') === before);
if (earlier) pick(earlier, Number(recall(STAGE_KEY)) || 0, false);
