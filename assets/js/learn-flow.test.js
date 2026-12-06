import { describe, expect, it } from 'vitest';
import { currentStep, pagesOf, stageStates } from './learn-flow.js';

const PAGES = [
  { title: 'Install', outcome: 'A shell.', href: '/learn/qemu/install/' },
  { title: 'Development', outcome: 'A node.', href: '/learn/qemu/develop/' },
];

describe('pagesOf', () => {
  it('reads the pages a platform lists, in order', () => {
    expect(pagesOf(JSON.stringify(PAGES)).map((page) => page.title)).toEqual(['Install', 'Development']);
  });

  it.each([
    ['no pages', '[]'],
    ['not a list', '{}'],
    ['a link outside the learning section', JSON.stringify([{ ...PAGES[0], href: 'https://example.com/learn/a/b/' }])],
    ['a link that climbs out', JSON.stringify([{ ...PAGES[0], href: '/learn/../x/y/' }])],
    ['a page with no title', JSON.stringify([{ outcome: 'O', href: '/learn/qemu/install/' }])],
  ])('refuses %s', (_name, json) => {
    expect(() => pagesOf(json)).toThrow();
  });
});

describe('stageStates', () => {
  it('marks the stages before the one in view as done and the ones after as ahead', () => {
    expect(stageStates(2, 0)).toEqual(['current', 'upcoming']);
    expect(stageStates(3, 1)).toEqual(['done', 'current', 'upcoming']);
    expect(stageStates(2, 1)).toEqual(['done', 'current']);
  });
});

describe('currentStep', () => {
  const tops = [-400, -120, 60, 380];

  it('is the last heading that has reached the line under the bar', () => {
    expect(currentStep(tops, 100, false)).toBe(2);
    expect(currentStep(tops, 400, false)).toBe(3);
  });

  it('is nothing before the first heading reaches the line', () => {
    expect(currentStep([300, 700], 100, false)).toBe(-1);
  });

  it('is the last step at the bottom of the page, even if it never reaches the line', () => {
    expect(currentStep([-400, -100, 500], 100, true)).toBe(2);
  });
});
