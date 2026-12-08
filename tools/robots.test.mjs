import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RobotError, loadRobots, validateRobot } from './robots.mjs';
import { renderCategoryPage, renderChooseHome, renderOverviewPage, OVERVIEW_STEPS, renderRobotPage, renderSellHome, renderStoreHome } from './render.mjs';

const site = { origin: 'https://tailrobotics.com', version: 'v0.9.0', assets: '/assets/abc', buildId: 'abc' };

const listing = (overrides = {}) => ({
  slug: 'line-follower',
  name: 'Line follower',
  developer: 'Example developer',
  summary: 'Follows a black line.',
  category: 'Mobile',
  board: 'Raspberry Pi 3B',
  tailosVersion: '0.9',
  safety: [{ level: 'hazard', text: 'The motors start at power-on.' }],
  needs: [{ item: 'Raspberry Pi', spec: '3B' }],
  steps: [{ title: 'Mount', body: 'Fix the sensors.' }],
  includes: {
    print: 'Printable chassis.',
    manual: 'Assembly manual.',
    parts: 'Parts list.',
    software: 'Line-following program.',
  },
  status: 'listed',
  reviewed: '2026-10-17',
  ...overrides,
});

describe('validateRobot', () => {
  it('accepts a complete listing', () => {
    expect(validateRobot(listing(), 'line-follower.json').slug).toBe('line-follower');
  });

  it.each([
    ['a missing name', { name: '' }, /name is required/],
    ['a slug with capitals', { slug: 'Line' }, /lowercase letters/],
    ['an unknown category', { category: 'Robots' }, /category must be one of/],
    ['an unknown status', { status: 'published' }, /status must be/],
    ['an unknown safety level', { safety: [{ level: 'severe', text: 'x' }] }, /safety level/],
    ['no parts list', { needs: [] }, /at least one part/],
    ['no steps', { steps: [] }, /at least one step/],
    ['a step without a body', { steps: [{ title: 'Mount', body: '' }] }, /title and a body/],
    ['an unknown colour', { color: 'pink' }, /color must be one of/],
    ['a picture that is not a file name', { image: '../secret.svg' }, /image must be a file name/],
    ['a picture of an unknown type', { image: 'robot.gif' }, /image must be a file name/],
    ['a photo that is not a path', { photos: ['photo.jpg'] }, /paths starting with/],
    ['no statement of what is included', { includes: undefined }, /includes must state/],
    ['an include left blank', { includes: { print: 'x', manual: '', parts: 'x', software: 'x' } }, /includes\.manual is required/],
    ['a loop that is not a video file', { loop: '/robots/loops/x.gif' }, /loop must be a path/],
    ['a loop on plain http', { loop: 'http://example.com/x.mp4' }, /loop must be a path/],
    ['an illustration flag that is text', { illustration: 'yes' }, /illustration must be true or false/],
    ['a part count of zero', { partCount: 0 }, /partCount must be a positive/],
    ['a cost that is text', { costUsd: 'cheap' }, /costUsd must be a positive/],
    ['an unknown soldering level', { soldering: 'lots' }, /soldering must be/],
    ['a listed robot with no review date', { reviewed: undefined }, /reviewed/],
    ['a listed robot with no safety stated', { safety: [] }, /must state its safety/],
  ])('refuses %s', (_name, overrides, message) => {
    expect(() => validateRobot(listing(overrides), 'x.json')).toThrow(message);
  });

  it('lets a draft omit its review date, since nothing is published from it', () => {
    expect(() => validateRobot(listing({ status: 'draft', reviewed: undefined }), 'x.json')).not.toThrow();
  });

  it('accepts a picture, a colour and the featured flag', () => {
    expect(() => validateRobot(listing({ image: 'line-follower.svg', color: 'blue', featured: true }), 'x.json')).not.toThrow();
  });
});

describe('loadRobots', () => {
  let dir;
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'robots-')); });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));
  const write = (name, data) => writeFileSync(join(dir, name), JSON.stringify(data));

  it('returns listed robots and never a draft', () => {
    write('line-follower.json', listing());
    write('arm.json', listing({ slug: 'arm', name: 'Arm', status: 'draft' }));
    expect(loadRobots(dir).map((robot) => robot.slug)).toEqual(['line-follower']);
  });

  it('checks drafts too, so a broken draft fails the build before it is listed', () => {
    write('arm.json', listing({ slug: 'arm', status: 'draft', steps: [] }));
    expect(() => loadRobots(dir)).toThrow(RobotError);
  });

  it('refuses a file whose name does not match its slug', () => {
    write('other.json', listing());
    expect(() => loadRobots(dir)).toThrow(/file name must match slug/);
  });
});

describe('robot pages', () => {
  it('shows a hazard before the build steps', () => {
    const html = renderRobotPage({ site, robot: listing() });
    expect(html.indexOf('data-level="hazard"')).toBeLessThan(html.indexOf('Build steps'));
  });

  it('escapes listing text, so it cannot become markup', () => {
    const html = renderRobotPage({ site, robot: listing({ summary: '<img src=x onerror=alert(1)>' }) });
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;img src=x');
  });

  it('states the review date and the board it was tested on', () => {
    const html = renderRobotPage({ site, robot: listing() });
    expect(html).toContain('Safety notes reviewed on 2026-10-17.');
    expect(html).toContain('Tested on: Raspberry Pi 3B');
  });

  it('shows the listing picture when there is one, and the initials when there is not', () => {
    expect(renderRobotPage({ site, robot: listing({ image: 'line-follower.svg' }) }))
      .toContain('src="/robots/images/line-follower.svg"');
    expect(renderRobotPage({ site, robot: listing() })).toContain('class="robot-icon');
  });

  it('plays a loop over its picture, and says when the picture is only an illustration', () => {
    const looped = listing({ image: 'line-follower.svg', loop: 'https://downloads.tailrobotics.com/loops/line-follower.mp4' });
    const card = renderStoreHome({ site, robots: [looped] });
    expect(card).toContain('poster="/robots/images/line-follower.svg"');
    expect(card).toMatch(/<video[^>]* muted loop playsinline preload="none"[^>]* data-loop>/);
    expect(renderRobotPage({ site, robot: listing({ image: 'line-follower.svg' }) })).not.toContain('<video');
    expect(renderRobotPage({ site, robot: listing({ illustration: true }) })).toContain('Animated illustration, not a photo or video of a built robot.');
    expect(renderRobotPage({ site, robot: listing() })).not.toContain('Animated illustration');
  });

  it('never links to the private repository', () => {
    const html = renderRobotPage({ site, robot: listing() }) + renderStoreHome({ site, robots: [listing()] });
    expect(html).not.toMatch(/github\.com\/cs253086/);
  });

  it('lists what is in the box, with the build steps counted', () => {
    const html = renderRobotPage({ site, robot: listing() });
    expect(html).toContain('<span>3D-printing files</span><b>Printable chassis.</b>');
    expect(html).toContain('<span>Build steps</span><b>1 step, safety notes first</b>');
    expect(html).toContain('href="#box">Get this robot</a>');
  });

  it('shows the cost only when the listing states one', () => {
    expect(renderRobotPage({ site, robot: listing() })).not.toContain('About $');
    expect(renderRobotPage({ site, robot: listing({ costUsd: 175 }) })).toContain('About $175');
  });
});

describe('store home', () => {
  const robots = [
    listing({ partCount: 13, soldering: 'none', costUsd: 175 }),
    listing({ slug: 'arm', name: 'Desk arm', category: 'Arms', featured: true }),
  ];
  const html = renderStoreHome({ site, robots });

  it('uses the builder header: brand, Robots, How it works and a link across to selling, with no search box', () => {
    expect(html).toContain('<span>TAIL</span><span class="brand-sub">Robots</span>');
    expect(html).toContain('href="/robots/#how">How it works</a>');
    expect(html).toContain('href="/develop/">Sell a robot</a>');
    expect(html).not.toContain('hdr-cta');
    expect(html).not.toContain('hdr-search');
  });

  it('leads with the headline and the two ways in', () => {
    expect(html).toContain('<h1 id="hero-title">Build a real robot this weekend.</h1>');
    expect(html).toContain('href="#robots">Browse robots</a>');
    expect(html).toContain('href="#how">See how it works</a>');
  });

  it('features the featured robot, or the first listed one when none is', () => {
    expect(html).toMatch(/store-feature" href="\/robots\/arm\/"/);
    expect(renderStoreHome({ site, robots: [listing()] })).toMatch(/store-feature" href="\/robots\/line-follower\/"/);
  });

  it('explains how it works in three numbered steps, with no claim about a simulator or a command that does not exist', () => {
    expect(html).toContain('Three steps, in this order.');
    expect(html.match(/class="store-step"/g)).toHaveLength(3);
    expect(html).not.toMatch(/tail (new|flash|publish)/);
    expect(html).not.toMatch(/simulat/i);
  });

  it('shows parts, soldering and cost on a card, and only what the listing states', () => {
    expect(html).toContain('13 parts \u00b7 No soldering \u00b7 About $175');
    expect(html.match(/robot-meta/g)).toHaveLength(1);
  });

  it('ends the grid with the invitation to list a robot', () => {
    expect(html).toContain('Your robot here');
  });

  it('offers a chip only for a category that has a robot, each linking to its own page', () => {
    const chips = [...html.matchAll(/class="chip-link" href="([^"]+)"/g)].map((m) => m[1]);
    expect(chips).toEqual(['/robots/#robots', '/category/mobile/', '/category/arms/']);
  });

  it('builds a category page that lists only its own robots and marks its chip', () => {
    const page = renderCategoryPage({ site, category: 'Arms', robots });
    expect(page).toContain('<h1 id="robots-title">Arms robots</h1>');
    expect(page).toContain('Desk arm');
    expect(page).not.toContain('Line follower');
    expect(page).toContain('href="/category/arms/" aria-current="page"');
  });

  it('is still a complete page with no robot listed', () => {
    const empty = renderStoreHome({ site, robots: [] });
    expect(empty).toContain('No robots are listed yet.');
    expect(empty).toContain('Your robot here');
    expect(empty).not.toContain('store-feature"');
  });

  it('promises the five things every listing carries', () => {
    for (const label of ['3D-printing files', 'Manual', 'Parts list', 'Software', 'Build steps']) {
      expect(html).toContain(`<strong>${label}</strong>`);
    }
  });

  it('keeps the CSP: no inline style, no script of its own', () => {
    expect(html).not.toMatch(/\sstyle="/);
    expect(html).not.toMatch(/<script(?![^>]*\bsrc=)/);
  });
});

describe('the two sides of the store', () => {
  const choose = renderChooseHome({ site });
  const sell = renderSellHome({ site });

  it('offers exactly two choices on the front page, each in the visitor\'s words', () => {
    expect(choose.match(/class="choose-card"/g)).toHaveLength(2);
    expect(choose).toContain('href="/robots/"');
    expect(choose).toContain('Get a robot and build it');
    expect(choose).toContain('href="/develop/"');
    expect(choose).toContain('Develop a robot and Publish it');
  });

  it('keeps the front page to the two choices: no navigation, no footer, no tab bar', () => {
    expect(choose).not.toContain('<nav');
    expect(choose).not.toContain('store-foot');
    expect(choose).not.toContain('store-tabs');
  });

  it('gives the developer side its own header, with the way across and Publish', () => {
    const nav = sell.match(/<nav[\s\S]*?<\/nav>/)[0];
    expect(nav).not.toContain('How it works');
    expect(nav).not.toContain('Learn TAIL');
    expect(sell).toContain('href="/robots/">Robot Store</a>');
    expect(sell).toContain('<a class="robot-get" href="/learn/">Get Started</a>');
    expect(sell).toContain('<a class="robot-get robot-get-alt" href="/overview/">Overview</a>');
    expect(sell).toMatch(/class="hdr-cta" href="mailto:support@tailrobotics.com[^"]*">Publish a robot<\/a>/);
    expect(sell).toContain('<h1 id="sell-title">Develop a robot and Publish it.</h1>');
    expect(sell.match(/class="flow-step"/g)).toHaveLength(6);
    expect(sell).toContain('<strong>Learn TAIL</strong><span class="flow-who">You</span><span class="flow-desc">Work through the tutorials.</span></li>');
    expect(sell).toContain('<strong>Publish it</strong><span class="flow-who">You</span><span class="flow-desc">Send it to us to be listed.</span></li>');
    expect(sell).toContain('<strong>We list it in the store</strong><span class="flow-who">TAIL</span><span class="flow-desc">Buyers can find it.</span></li>');
    expect(sell.match(/flow-later/g)).toHaveLength(1);
    expect(sell).toContain('<li class="flow-step flow-later"><span class="store-n">7</span>');
    expect(sell).toContain('Payments are not open yet.');
  });

  it('promises no payment, payout or command that does not exist yet', () => {
    expect(sell).toContain('Payments and payouts are not open yet');
    expect(sell).not.toMatch(/tail (new|flash|publish)/);
    expect(sell).not.toMatch(/simulat/i);
    expect(sell).not.toMatch(/one command/);
  });

  it('keeps the CSP on both pages', () => {
    for (const page of [choose, sell]) {
      expect(page).not.toMatch(/\sstyle="/);
      expect(page).not.toMatch(/<script(?![^>]*\bsrc=)/);
    }
  });
});

describe('the overview page', () => {
  const html = renderOverviewPage({ site });

  it('draws TAIL OS inside TAIL Robot Platform, with the robot nodes above it and the hardware platform below', () => {
    const platform = html.indexOf('aria-label="TAIL Robot Platform"');
    const os = html.indexOf('aria-label="TAIL OS"');
    const hardware = html.indexOf('Hardware platform');
    const platformEnd = html.indexOf('<span class="ov-arrow"', os);
    expect(platform).toBeGreaterThan(0);
    expect(os).toBeGreaterThan(platform);
    expect(os).toBeLessThan(platformEnd);
    expect(hardware).toBeGreaterThan(platformEnd);
    for (const layer of ['Kernel', 'Drivers', 'BSP']) {
      const at = html.indexOf(`<strong>${layer}</strong>`);
      expect(at, layer).toBeGreaterThan(os);
      expect(at, layer).toBeLessThan(platformEnd);
    }
    expect(html.indexOf('<strong>Framework</strong>')).toBeGreaterThan(platform);
    expect(html.indexOf('lidar → brake → drive')).toBeLessThan(platform);
  });

  it('then lists the four steps and leads on to the tutorials', () => {
    expect(html.match(/class="flow-step"/g)).toHaveLength(OVERVIEW_STEPS.length);
    expect(html).toContain('<a class="robot-get" href="/learn/">Get Started</a>');
    expect(html).toContain('<link rel="canonical" href="https://tailrobotics.com/overview/">');
  });
});
