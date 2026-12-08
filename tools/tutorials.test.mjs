import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TutorialError, fences, lessons, loadPlatforms, steps, verifyPage, verifyPlatform } from './tutorials.mjs';
import { renderLearnHome, renderStageHub, renderTutorialPage } from './render.mjs';

const site = { origin: 'https://tailrobotics.com', version: 'v0.9.0', assets: '/assets/abc', buildId: 'abc' };

const SOURCE = 'Run it:\n\n```bash\nls /\n```\n\n```text\n/$ ls /\netc       hello.py  usr\n```\n';
const platform = { slug: 'p' };
const page = (markdown, overrides = {}) => ({ slug: 'g', title: 'G', docs: ['doc'], markdown, ...overrides });
const GOOD = '# T\n\n## One\n\n```bash\nls /\n```\n\n## Two\n\n```text\n/$ ls /\netc       hello.py  usr\n```\n\n## Three\n\n```mermaid\nflowchart TB\n    a --> b\n```\n';

describe('reading a page', () => {
  it('finds fences and the steps between "## " headings', () => {
    expect(fences(GOOD).map((block) => block.info)).toEqual(['bash', 'text', 'mermaid']);
    expect(steps(GOOD).map((step) => step.title)).toEqual(['One', 'Two', 'Three']);
  });
});

describe('verifyPage', () => {
  it('accepts steps whose examples come from a cited document', () => {
    expect(() => verifyPage(platform, page(GOOD), { doc: SOURCE })).not.toThrow();
  });

  it.each([
    ['a command that is in no cited document', GOOD.replace('ls /\n```\n\n## Two', 'rm -rf /\n```\n\n## Two'), /p\/g: "rm -rf \/" is in no cited document/],
    ['an output line that was changed', GOOD.replace('hello.py', 'hello.rs'), /is in no cited document/],
    ['a step with no example or diagram', GOOD.replace('## Three', '## Four\n\nJust words.\n\n## Three'), /shows no example or diagram/],
    ['fewer than two steps', '# T\n\n## One\n\n```bash\nls /\n```\n', /at least two steps/],
  ])('refuses %s', (_name, markdown, message) => {
    expect(() => verifyPage(platform, page(markdown), { doc: SOURCE })).toThrow(message);
  });

  it('refuses a citation of a document that is not published', () => {
    expect(() => verifyPage(platform, page(GOOD, { docs: ['missing'] }), { doc: SOURCE })).toThrow(/not a published document/);
  });
});

describe('verifyPlatform', () => {
  const NO_DIAGRAM = GOOD.replace(/```mermaid[\s\S]*$/, '```text\n/$ ls /\n```\n');

  it('wants a diagram somewhere on the path, not on every page', () => {
    expect(() => verifyPlatform({ slug: 'p', pages: [page(NO_DIAGRAM), page(GOOD)] }, { doc: SOURCE })).not.toThrow();
    expect(() => verifyPlatform({ slug: 'p', pages: [page(NO_DIAGRAM)] }, { doc: SOURCE })).toThrow(/path needs a diagram/);
  });
});

describe('loadPlatforms', () => {
  let dir;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'tutorials-'));
    mkdirSync(join(dir, 'qemu'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));
  const index = (platforms) => writeFileSync(join(dir, 'index.json'), JSON.stringify({ platforms }));
  const pageEntry = (overrides = {}) => ({ slug: 'install', title: 'Install', outcome: 'O', docs: ['doc'], ...overrides });
  const entry = (overrides = {}) => ({ slug: 'qemu', name: 'QEMU', blurb: 'B', needs: 'N', status: 'ready', pages: [pageEntry()], ...overrides });

  it('reads a ready platform with its pages in order, and leaves a coming one without', () => {
    writeFileSync(join(dir, 'qemu', 'install.md'), GOOD);
    writeFileSync(join(dir, 'qemu', 'develop.md'), GOOD);
    index([entry({ pages: [pageEntry(), pageEntry({ slug: 'develop', title: 'Develop' })] }), entry({ slug: 'later', status: 'soon', pages: undefined })]);
    const [ready, soon] = loadPlatforms(dir);
    expect(ready.pages.map((entry) => entry.slug)).toEqual(['install', 'develop']);
    expect(ready.pages[0].markdown).toBe(GOOD);
    expect(soon.pages).toBeUndefined();
  });

  it.each([
    ['a page with no file', () => index([entry()]), /qemu\/install.md is missing/],
    ['a page that cites nothing', () => index([entry({ pages: [pageEntry({ docs: [] })] })]), /must cite the documents/],
    ['a ready platform with no pages', () => index([entry({ pages: [] })]), /must list its pages/],
    ['a repeated platform slug', () => index([entry({ status: 'soon' }), entry({ status: 'soon' })]), /listed twice/],
    ['a stage named after a path of Development', () => index([entry({ pages: [pageEntry({ stages: [{ slug: 'examples', title: 'T', outcome: 'O', docs: ['d'] }] })] })]), /path of the Development page/],
    ['a repeated page slug', () => index([entry({ pages: [pageEntry(), pageEntry()] })]), /listed twice/],
  ])('refuses %s', (_name, arrange, message) => {
    writeFileSync(join(dir, 'qemu', 'install.md'), GOOD);
    if (_name === 'a page with no file') rmSync(join(dir, 'qemu', 'install.md'));
    arrange();
    expect(() => loadPlatforms(dir)).toThrow(message);
    expect(() => loadPlatforms(dir)).toThrow(TutorialError);
  });
});

describe('learn pages', () => {
  const pages = [
    { slug: 'install', title: 'Install', outcome: 'A shell.', docs: ['qemu'], path: '/learn/qemu/install/' },
    { slug: 'develop', title: 'Development', outcome: 'A node.', docs: ['periodic'], path: '/learn/qemu/develop/' },
  ];
  const platforms = [
    { slug: 'qemu', name: 'QEMU', blurb: 'On your computer.', needs: 'A Linux computer', status: 'ready', pages },
    { slug: 'later', name: 'Later board', blurb: 'Soon.', needs: 'A board', status: 'soon' },
  ];
  const hub = renderLearnHome({ site, platforms });
  const render = (index) => renderTutorialPage({ site, platform: platforms[0], page: pages[index], html: '<h1>T</h1>', previous: pages[index - 1], next: pages[index + 1] });

  it('draws one row with nothing highlighted: a platform to pick, then a gray box for each stage', () => {
    const row = hub.slice(hub.indexOf('<ol class="top-row">'), hub.indexOf('</ol>', hub.indexOf('<ol class="top-row">')));
    expect(row).toContain('<li class="top-box is-start"><span class="top-choices" role="group" aria-label="Platform">');
    expect(row).not.toContain('is-current');
    expect(row).not.toContain('aria-current');
    expect(row.match(/class="top-box is-upcoming"/g)).toHaveLength(2);
    expect(row).toContain('<span class="top-label">Install</span>');
    expect(row).toContain('<span class="top-label">Development</span>');
    expect(row).not.toMatch(/is-upcoming"><a /);
    expect(hub).not.toContain('learn-live');
    expect(hub).toContain('/js/learn.js"></script>');
  });

  it('links a ready platform to its first page and carries its pages for the script; a coming one is no link', () => {
    const choice = /<a class="top-choice" href="([^"]*)" data-pages="([^"]*)"><strong>QEMU<\/strong>/.exec(hub);
    expect(choice[1]).toBe('/learn/qemu/install/');
    expect(JSON.parse(choice[2].replace(/&quot;/g, '"')).map((page) => page.href)).toEqual(['/learn/qemu/install/', '/learn/qemu/develop/']);
    expect(hub).toContain('<span class="top-choice is-soon"><strong>Later board</strong><span>Coming</span></span>');
    expect(hub.match(/data-pages=/g)).toHaveLength(1);
  });

  it('opens a tutorial page with its steps as numbered pills linking to each step, above the title', () => {
    const html = '<h1>T</h1><h2 id="one">One</h2><p>a</p><h2 id="two">Two</h2>';
    const page = renderTutorialPage({ site, platform: platforms[0], page: pages[0], html, previous: undefined, next: pages[1] });
    expect(page).toContain('<ol class="path-bar" aria-label="Steps"><li><a href="#one">One</a></li><li><a href="#two">Two</a></li></ol>\n    </div>\n<h1>T</h1>');
    expect(page).toMatch(/<div class="tutorial-nav">\s*<p class="tutorial-back">.*<\/p>\s*<ol class="path-bar"/);
    expect(page).not.toContain('step-flow');
    expect(page).toContain('href="/learn/">Change platform</a>');
  });

  it('loads the script that lights the step being read, on tutorial pages only', () => {
    expect(render(0)).toContain('/js/step-spy.js"></script>');
    expect(hub).not.toContain('step-spy');
  });

  it('opens a Development hub of two big path cards, and the lessons in order on a page of their own', () => {
    const developing = { slug: 'develop', title: 'Development', outcome: 'Nodes.', stages: [
      { slug: 'first-node', title: 'Your first node', outcome: 'A counter.', docs: ['periodic'] },
      { slug: 'build', title: 'Build the robot', outcome: 'Three nodes.', docs: ['periodic'] },
    ] };
    const top = renderStageHub({ site, platform: platforms[0], hub: developing });
    expect(top).toContain('<h1 id="hub-title">Development</h1>');
    expect(top).toContain('<a class="top-label" href="/learn/qemu/develop/in-order/">Learn in order</a>');
    expect(top).toContain('<a class="top-label" href="/learn/qemu/develop/examples/">Learn from a robot example</a>');
    expect(top).not.toContain('Your first node');
    expect(top).toContain('<ol class="top-row top-row-paths">');

    const ordered = renderStageHub({ site, platform: platforms[0], hub: developing, view: 'in-order' });
    expect(ordered).toContain('<h1 id="hub-title">Learn in order</h1>');
    expect(ordered).not.toContain('top-row-paths');
    expect(ordered).toContain('<li class="top-box is-stage"><a class="top-label" href="/learn/qemu/develop/first-node/">Your first node</a><span class="top-note">A counter.</span></li>');
    expect(ordered).toContain('href="/learn/qemu/develop/build/">Build the robot</a>');
    expect(ordered).toContain('<link rel="canonical" href="https://tailrobotics.com/learn/qemu/develop/in-order/">');

    const examples = renderStageHub({ site, platform: platforms[0], hub: developing, view: 'examples' });
    expect(examples).toContain('<h1 id="hub-title">Learn from a robot example</h1>');
    expect(examples).toContain('Coming soon');
    for (const out of [top, ordered, examples]) expect(out).not.toMatch(/\sstyle="/);
    const lesson = lessons({ slug: 'qemu', pages: [pages[0], developing] }).map((entry) => entry.path);
    expect(lesson).toEqual(['/learn/qemu/install/', '/learn/qemu/develop/first-node/', '/learn/qemu/develop/build/']);
  });

  it('has back, next and the reference at the end of a page', () => {
    const first = render(0);
    expect(first).toContain('Next: Development');
    expect(first).not.toContain('Back:');
    const last = render(1);
    expect(last).toContain('Back: Install');
    expect(last).toContain('You finished the path');
    expect(last).toContain('href="/docs/periodic/">Read the reference</a>');
  });

  it('keeps the CSP, and promises no command that does not exist', () => {
    for (const out of [hub, render(0), render(1)]) {
      expect(out).not.toMatch(/\sstyle="/);
      expect(out).not.toMatch(/<script(?![^>]*\bsrc=)/);
      expect(out).not.toMatch(/tail (new|flash|publish)/);
    }
  });
});
