// The pure part of the live learning path (learn.js): what a click on a
// platform leads to. Kept free of the DOM so it can be tested.

// The pages of a platform, from the JSON on its choice. Only paths of this
// site's learning section are accepted, because each one is fetched.
export function pagesOf(json) {
  const pages = JSON.parse(json);
  if (!Array.isArray(pages) || pages.length === 0) throw new Error('a platform lists no pages');
  for (const page of pages) {
    if (typeof page.title !== 'string' || typeof page.outcome !== 'string' || !/^\/learn\/[a-z0-9-]+\/[a-z0-9-]+\/$/.test(page.href)) {
      throw new Error('a page is missing its title, outcome or link');
    }
  }
  return pages;
}

// The state of each stage box when the stage at `current` is the one in view:
// the ones before it are done, it is current, the ones after are still ahead.
export function stageStates(count, current) {
  return Array.from({ length: count }, (_, index) => (index < current ? 'done' : index === current ? 'current' : 'upcoming'));
}

// The step being read: the last heading that has reached `threshold` (the line
// just under the sticky bar). At the bottom of the page the last step wins,
// because short final steps can never scroll up to the line. Before the first
// heading reaches it, nothing is current (-1).
export function currentStep(tops, threshold, atBottom) {
  if (atBottom && tops.length) return tops.length - 1;
  let current = -1;
  tops.forEach((top, index) => {
    if (top <= threshold) current = index;
  });
  return current;
}
