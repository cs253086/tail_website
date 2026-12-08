// HTML for every generated page. Two layouts: the home page (search hero, no
// sidebar) and the documentation shell (persistent section nav) used by /ask/
// and every /docs/ page.

import { buildNavTree } from './nav.mjs';
import { CATEGORIES } from './robots.mjs';
import { DEVELOP_PATHS } from './tutorials.mjs';

export function esc(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const MARK = `<svg class="mark" viewBox="0 0 32 32" width="22" height="22" fill="none" aria-hidden="true"><path d="M4 8h24M4 16h16M4 24h8" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>`;

const SEARCH_GLYPH = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>`;

function head({ site, title, description, canonical, extraHead = '' }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(canonical)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:type" content="website">
<meta property="og:url" content="${esc(canonical)}">
<meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#0b1220" media="(prefers-color-scheme: dark)">
<link rel="icon" type="image/svg+xml" href="${esc(site.assets)}/img/favicon.svg">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500&display=swap">
<link rel="stylesheet" href="${esc(site.assets)}/css/style.css">
<script type="module" src="${esc(site.assets)}/js/copy.js"></script>
<script type="module" src="${esc(site.assets)}/js/reveal.js"></script>
<script type="module" src="${esc(site.assets)}/js/loops.js"></script>
${extraHead}</head>`;
}

function header({ site, search = true }) {
  const searchBox = search
    ? `<form class="hdr-search" action="/ask/" method="get" role="search">
      ${SEARCH_GLYPH}
      <input type="search" name="q" placeholder="Search or ask a question" aria-label="Search or ask a question" autocomplete="off">
    </form>`
    : '';
  return `<header class="hdr">
  <div class="hdr-in">
    <a class="brand" href="/">${MARK}<span>TAIL OS</span><span class="ver">${esc(site.version)}</span></a>
    ${searchBox}
    <nav class="hdr-nav" aria-label="Primary">
      <a href="/docs/">Docs</a>
      <details class="hdr-menu">
        <summary class="hdr-menu-btn" aria-haspopup="true">
          <span>Support</span>
          <svg class="hdr-menu-chevron" viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg>
        </summary>
        <div class="hdr-menu-panel">
          <div class="hdr-menu-desc">Questions, hardware bring-up, or general inquiries:</div>
          <a class="hdr-menu-action" href="mailto:support@tailrobotics.com">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>
            <span>Email us</span>
          </a>
          <span class="hdr-menu-sub mono">support@tailrobotics.com</span>
        </div>
      </details>
    </nav>
  </div>
</header>`;
}

function navNodes(nodes, activeSlug) {
  return nodes.map((node) => {
    if (node.type === 'group') {
      // A group names a part of the documentation. It is not a page, so it is
      // not a link.
      return `<li class="nav-group">
      <span class="nav-label">${esc(node.label)}</span>
      <ul class="nav-list">
        ${navNodes(node.children, activeSlug)}
      </ul>
    </li>`;
    }

    const { doc } = node;
    const isActive = doc.slug === activeSlug;
    // Only the page being read lists its sections. Every document's sections at
    // once was already a long sidebar at four documents; grouped, it would bury
    // the groups under headings from pages nobody has opened.
    const sections = isActive && doc.sections.length
      ? `
      <ul class="nav-sections">
        ${doc.sections.map((section) => `<li><a href="/docs/${esc(doc.slug)}/#${esc(section.anchor)}">${esc(section.title)}</a></li>`).join('\n        ')}
      </ul>`
      : '';
    return `<li class="nav-page">
      <a class="nav-link" href="/docs/${esc(doc.slug)}/"${isActive ? ' aria-current="page"' : ''}>${esc(doc.navTitle ?? doc.title)}</a>${sections}
    </li>`;
  }).join('\n    ');
}

function sidebar({ docs, activeSlug }) {
  return `<aside class="side">
  <nav aria-label="Documentation">
    <ul class="nav-docs">
    ${navNodes(buildNavTree(docs), activeSlug)}
    </ul>
  </nav>
</aside>`;
}

// Cloudflare Pages `_redirects`: each document's alias, then each page that
// moved, as [old address, new address]. An old address is listed with and
// without its trailing slash, because a citation copied from a source file can
// lose it.
export function renderRedirects(docs, moved = []) {
  return [...docs.filter((doc) => doc.alias).map((doc) => [doc.alias, `/docs/${doc.slug}/`]), ...moved]
    .flatMap(([from, to]) => [from, from.slice(0, -1)].map((old) => `${old} ${to} 301`))
    .map((line) => `${line}\n`)
    .join('');
}

function footer({ site }) {
  return `<footer class="ftr">
  <span>TAIL OS &mdash; real-time OS in Rust</span>
  <span class="ftr-sep" aria-hidden="true">/</span>
  <span class="mono">${esc(site.version)}</span>
</footer>`;
}

export function renderHome({ site, docs, questions, home = {} }) {
  // Links, not submit buttons: a button named `q` inside a form whose input is
  // also named `q` submits both, and URLSearchParams.get() takes the first.
  const chips = questions.length
    ? `      <div class="chips">
        ${questions.map((q) => `<a class="chip" href="/ask/?q=${encodeURIComponent(q)}">${esc(q)}</a>`).join('\n        ')}
      </div>`
    : '';

  // Every front-page claim is uncited by nature, so it comes from config the
  // maintainer owns rather than from a literal in this file.
  const highlights = (home.highlights ?? []).length
    ? `  <section class="strip" aria-label="At a glance">
${(home.highlights ?? []).map((item) => `    <div class="stat"><span class="stat-n mono">${esc(item.value)}</span><span class="stat-l">${esc(item.label)}</span></div>`).join('\n')}
  </section>
`
    : '';

  const quickstart = home.quickstart
    ? `
  <section class="quick">
    <div class="quick-head">
      <h2>${esc(home.quickstart.title)}</h2>
      <a href="/docs/${esc(home.quickstart.doc)}/">Read the full guide</a>
    </div>
    <pre class="term" data-copy="${esc(home.quickstart.commands.join('\n'))}"><code>${home.quickstart.commands.map((line) => `<span class="pr">$</span> ${esc(line)}`).join('\n')}</code></pre>
    <p class="quick-note">${esc(home.quickstart.note)}</p>
  </section>
`
    : '';

  const cards = docs
    .map((doc) => `<a class="card" href="/docs/${esc(doc.slug)}/">
        <span class="card-t">${esc(doc.title)}</span>
        <span class="card-d">${esc(doc.summary)}</span>
      </a>`)
    .join('\n      ');

  return `${head({
    site,
    title: 'TAIL OS — real-time microkernel RTOS in Rust',
    description: 'Microkernel Real-Time RUST Robot Safety. Ask anything about TAIL OS.',
    canonical: `${site.origin}/`,
  })}
<body class="page-home">
${header({ site, search: false })}
<main>
  <section class="hero">
    <h1>TAIL OS</h1>
    <p class="lede"><strong class="kw-kernel">Microkernel</strong> <strong class="kw-realtime">Real-Time</strong> <strong class="kw-rust">RUST</strong> <strong class="kw-robot">Robot</strong> <strong class="kw-safety">Safety</strong></p>

    <form class="ask" action="/ask/" method="get" role="search">
      <label class="ask-field">
        ${SEARCH_GLYPH}
        <input type="search" name="q" placeholder="Ask anything about TAIL OS" aria-label="Ask a question about TAIL OS" autocomplete="off" autofocus>
      </label>
      <button class="ask-go" type="submit" aria-label="Ask">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>
      </button>
${chips}
    </form>
  </section>

${highlights}${quickstart}
  <section class="docs-cards" aria-label="Documentation">
      ${cards}
  </section>
</main>
${footer({ site })}
</body>
</html>`;
}

function shell({ site, docs, title, description, canonical, activeSlug, main, extraHead = '', scripts = '' }) {
  return `${head({ site, title, description, canonical, extraHead })}
<body class="page-shell">
${header({ site })}
<div class="shell">
${sidebar({ docs, activeSlug })}
<main class="content">
${main}
</main>
</div>
${footer({ site })}
${scripts}
</body>
</html>`;
}

export function renderAsk({ site, docs, questions }) {
  const chips = questions.length
    ? `    <div class="chips">
      ${questions.map((q) => `<a class="chip" href="/ask/?q=${encodeURIComponent(q)}">${esc(q)}</a>`).join('\n      ')}
    </div>`
    : '';

  return shell({
    site,
    docs,
    title: 'Ask — TAIL OS',
    description: 'Ask a question about TAIL OS and get an answer cited from the documentation.',
    canonical: `${site.origin}/ask/`,
    activeSlug: null,
    // Answers are generated per request, so this route is deliberately excluded
    // from indexing; the documents it cites are what search engines should see.
    extraHead: '<meta name="robots" content="noindex">\n',
    main: `<div id="ask-root" class="ask-root" data-build="${esc(site.buildId)}">
  <noscript><p class="notice">Answering needs JavaScript. <a href="/docs/">Browse the documentation</a> instead.</p></noscript>
  <div class="ask-empty">
    <h1>What do you want to know?</h1>
    <p class="lede">Ask in your own words. Every answer cites the documentation it came from.</p>
${chips}
  </div>
</div>`,
    scripts: `<script type="module" src="${esc(site.assets)}/js/ask.js"></script>`,
  });
}

export function renderNotFound({ site, docs }) {
  return shell({
    site,
    docs,
    title: 'Not found — TAIL OS',
    description: 'That page does not exist.',
    canonical: `${site.origin}/404.html`,
    activeSlug: null,
    extraHead: '<meta name="robots" content="noindex">\n',
    main: `<article class="doc">
  <h1>That page does not exist.</h1>
  <p class="lede">The address may be out of date. Search from the bar above, or pick a document from the sidebar.</p>
  <ul class="idx">
    ${docs.map((doc) => `<li>
      <a class="idx-t" href="/docs/${esc(doc.slug)}/">${esc(doc.title)}</a>
      <p class="idx-d">${esc(doc.summary)}</p>
    </li>`).join('\n    ')}
  </ul>
</article>`,
  });
}

function indexNodes(nodes, depth) {
  return nodes.map((node) => {
    if (node.type === 'group') {
      const tag = depth === 0 ? 'h2' : 'h3';
      return `<li class="idx-group">
      <${tag} class="idx-g">${esc(node.label)}</${tag}>
      <ul class="idx">
        ${indexNodes(node.children, depth + 1)}
      </ul>
    </li>`;
    }
    return `<li>
      <a class="idx-t" href="/docs/${esc(node.doc.slug)}/">${esc(node.doc.title)}</a>
      <p class="idx-d">${esc(node.doc.summary)}</p>
    </li>`;
  }).join('\n    ');
}

export function renderDocsIndex({ site, docs }) {
  const tree = buildNavTree(docs);
  const items = indexNodes(tree, 0);
  // Derived from the hierarchy, so it cannot go stale when a document is added.
  const parts = tree.map((node) => (node.type === 'group' ? node.label : node.doc.title));

  return shell({
    site,
    docs,
    title: 'Documentation — TAIL OS',
    description: `TAIL OS documentation: ${parts.join(', ')}.`,
    canonical: `${site.origin}/docs/`,
    activeSlug: null,
    main: `<article class="doc">
  <h1>Documentation</h1>
  <p class="lede">Everything published here is generated from the TAIL OS repository.</p>
  <ul class="idx">
    ${items}
  </ul>
</article>`,
  });
}

// Robot store pages. Text comes from reviewed JSON and is escaped like everything
// else here. The store is the home page when it is on: a featured robot, one
// scrolling row per category, one main action per robot, and hazards shown
// before the steps.
const LEVEL_LABEL = { low: 'Low risk', caution: 'Caution', hazard: 'Hazard' };
const INCLUDE_LABELS = { print: '3D-printing files', manual: 'Manual', parts: 'Parts list', software: 'Software' };
const ICON_CLASSES = ['icon-blue', 'icon-brown', 'icon-green', 'icon-violet'];

// A fixed colour per robot, from its slug, so it never changes between builds.
function iconClass(robot) {
  if (robot.color) return `icon-${robot.color}`;
  const sum = [...robot.slug].reduce((total, ch) => total + ch.charCodeAt(0), 0);
  return ICON_CLASSES[sum % ICON_CLASSES.length];
}

function initials(name) {
  return name.split(/\s+/).slice(0, 2).map((word) => word[0].toUpperCase()).join('');
}

// A robot's picture, from content/robots/images, or its initials on a colour
// when no picture is listed.
function thumbnail(robot, size = '') {
  // A loop of the running robot, with the picture as its poster: the picture
  // shows until assets/js/loops.js plays the video, and always when scripts or
  // motion are off.
  if (robot.loop && robot.image) {
    return `<video class="robot-picture ${size}" src="${esc(robot.loop)}" poster="/robots/images/${esc(robot.image)}" width="200" height="200" muted loop playsinline preload="none" aria-hidden="true" data-loop></video>`;
  }
  if (robot.image) {
    return `<img class="robot-picture ${size}" src="/robots/images/${esc(robot.image)}" alt="" width="200" height="200" loading="lazy">`;
  }
  return `<span class="robot-icon ${size} ${iconClass(robot)}" aria-hidden="true">${esc(initials(robot.name))}</span>`;
}

const PUBLISH_MAIL = 'mailto:support@tailrobotics.com?subject=List%20a%20robot';

// The store has two sides, picked on the front page: building a robot from the
// store (/robots/) and developing one to sell (/develop/). Each side has its own
// header, with one link across to the other. The documentation header and its
// question box belong to /docs/.
const SIDE_NAV = {
  build: [
    ['/robots/#robots', 'Robots', true],
    ['/robots/#how', 'How it works', true],
    ['/develop/', 'Sell a robot', false],
  ],
  sell: [
    ['/robots/', 'Robot Store', false],
  ],
};

function storeHeader(side) {
  const links = (SIDE_NAV[side] ?? [])
    .map(([href, label, anchor]) => `      <a${anchor ? ' class="hdr-anchor"' : ''} href="${href}">${label}</a>`)
    .join('\n');
  const cta = side === 'sell' ? `\n      <a class="hdr-cta" href="${PUBLISH_MAIL}">Publish a robot</a>` : '';
  return `<header class="hdr">
  <div class="hdr-in">
    <a class="brand" href="/"><span>TAIL</span><span class="brand-sub">Robots</span></a>${links ? `
    <nav class="hdr-nav" aria-label="Primary">
${links}${cta}
    </nav>` : ''}
  </div>
</header>`;
}

function storeNav(active) {
  const links = [
    ['/robots/', 'Robots', 'home'],
    ['/develop/', 'Sell', 'sell'],
    ['/ask/', 'Ask', 'ask'],
  ];
  return links
    .map(([href, label, key]) => `<a href="${href}"${key === active ? ' aria-current="page"' : ''}>${label}</a>`)
    .join('');
}

// The store's page frame: the side's header, the page, and a bottom bar on a
// phone. No documentation sidebar, so the store reads as its own app-style
// space. The front page (side "choose") has a header with only the brand and
// nothing under the two choices.
function storeShell({ site, title, description, canonical, active, main, side = 'build', extraHead = '' }) {
  const chosen = side !== 'choose';
  return `${head({ site, title, description, canonical, extraHead })}
<body class="page-store">
${storeHeader(side)}
<main class="store">
${main}
</main>${chosen ? `
${storeFooter()}
<nav class="store-tabs" aria-label="Sections">${storeNav(active)}</nav>` : ''}
</body>
</html>`;
}

function storeFooter() {
  return `<footer class="store-foot">
  <a href="/robots/">Robots</a>
  <a href="/develop/">Sell a robot</a>
  <a href="mailto:support@tailrobotics.com">Support</a>
</footer>`;
}

const SOLDERING_LABEL = { none: 'No soldering', some: 'Soldering needed' };

// "13 parts · No soldering · About $175", from whichever of the three a listing states.
function robotMeta(robot) {
  return [
    robot.partCount ? `${robot.partCount} parts` : null,
    robot.soldering ? SOLDERING_LABEL[robot.soldering] : null,
    robot.costUsd ? `About $${robot.costUsd}` : null,
  ].filter(Boolean).join(' · ');
}

function robotCard(robot) {
  const meta = robotMeta(robot);
  return `      <a class="robot-card" href="/robots/${esc(robot.slug)}/">
        ${thumbnail(robot)}
        <span class="robot-tag">${esc(robot.category)}</span>
        <strong>${esc(robot.name)}</strong>
        <span class="robot-note">${esc(robot.summary)}</span>${meta ? `\n        <span class="robot-meta">${esc(meta)}</span>` : ''}
      </a>`;
}

const categorySlug = (category) => category.toLowerCase();

// "Your robot here" ends every grid, as the invitation to list one.
const LIST_TILE = `      <a class="robot-card robot-invite" href="/develop/">
        <strong>Your robot here</strong>
        <span class="robot-note">Built something that works? Send it to us and we will review it for listing.</span>
      </a>`;

function robotGrid(robots) {
  return `    <div class="robot-grid">
${robots.map(robotCard).join('\n')}
${LIST_TILE}
    </div>`;
}

// Filter chips are links to pages built per category, because the page
// carries no script of its own. Only categories with a robot get a chip.
function categoryChips(robots, active) {
  const present = CATEGORIES.filter((category) => robots.some((robot) => robot.category === category));
  const chips = [['All', '/robots/#robots', active === null], ...present.map((category) => [category, `/category/${categorySlug(category)}/`, active === category])];
  return `    <nav class="chips-row" aria-label="Filter by category">
${chips.map(([label, href, current]) => `      <a class="chip-link" href="${esc(href)}"${current ? ' aria-current="page"' : ''}>${esc(label)}</a>`).join('\n')}
    </nav>`;
}

// What every robot includes. The four listed kinds are required of every
// listing (see INCLUDE_KINDS), and the steps and safety block of a listed one.
const EVERYTHING = [
  ['3D-printing files', 'Print the frame and mounts at home.'],
  ['Manual', 'Assembly and wiring, step by step.'],
  ['Parts list', 'Every part named, with its spec.'],
  ['Software', 'TAIL OS and the robot’s own program.'],
  ['Build steps', 'Safety notes first, then the build.'],
];

const STEPS = [
  ['Choose it', 'Pick a robot and read what is in its box before you buy a single part.', 'What\u2019s in the box'],
  ['Build it', 'Follow the checklist: parts list, print files, wiring, and a first run.', 'Build steps'],
  ['Share yours', 'Publish your own robot with one command. It’s checked, then listed.', 'Publish a robot'],
];

export function renderStoreHome({ site, robots }) {
  const featured = robots.find((robot) => robot.featured) ?? robots[0];
  const art = featured
    ? `    <a class="store-feature" href="/robots/${esc(featured.slug)}/">
      ${thumbnail(featured, 'store-feature-art')}
      <span class="kicker">Featured robot</span>
      <strong>${esc(featured.name)}</strong>
      <span>${esc(featured.summary)}</span>
    </a>`
    : '';
  const grid = robots.length
    ? robotGrid(robots)
    : `    <p class="store-empty">No robots are listed yet. The first ones are coming soon.</p>
    <div class="robot-grid">
${LIST_TILE}
    </div>`;
  return storeShell({
    site,
    title: 'TAIL — robots you can build on TAIL OS',
    description: 'Robots built on TAIL OS, each with print files, a manual, a parts list, software and build steps.',
    canonical: `${site.origin}/robots/`,
    active: 'home',
    main: `  <section class="store-hero" aria-labelledby="hero-title">
    <div class="store-hero-text">
      <h1 id="hero-title">Build a real robot this weekend.</h1>
      <p>Every robot here comes with its print files, a manual, a parts list, software and build steps.</p>
      <div class="store-cta">
        <a class="robot-get" href="#robots">Browse robots</a>
        <a class="robot-get robot-get-alt" href="#how">See how it works</a>
      </div>
    </div>
${art}
  </section>
  <section class="store-how" id="how" aria-labelledby="how-title">
    <h2 id="how-title">How it works</h2>
    <p class="store-sub">Three steps, in this order.</p>
    <ol>
${STEPS.map(([title, body, chip], i) => `      <li class="store-step"><span class="store-n">${i + 1}</span><strong>${esc(title)}</strong><span>${esc(body)}</span><span class="store-chip">${esc(chip)}</span></li>`).join('\n')}
    </ol>
  </section>
  <section class="store-robots" id="robots" aria-labelledby="robots-title">
    <h2 id="robots-title">Robots</h2>
${categoryChips(robots, null)}
${grid}
  </section>
  <section class="store-includes" aria-labelledby="includes">
    <h2 id="includes">Every robot includes</h2>
    <ul>
${EVERYTHING.map(([label, note]) => `      <li><strong>${esc(label)}</strong><span>${esc(note)}</span></li>`).join('\n')}
    </ul>
  </section>
  <section class="store-share" aria-labelledby="share-title">
    <div>
      <h2 id="share-title">Built a robot? Share it.</h2>
      <p>Send the print files, manual, parts list, software and safety notes. We review them and list the robot.</p>
    </div>
    <a class="robot-get" href="/develop/">Sell a robot</a>
  </section>
  <p class="store-dev">Developing for TAIL Robots? <a href="/develop/">Start here</a>, read <a href="/docs/">the documentation</a> or <a href="/ask/">ask a question</a>.</p>`,
  });
}

// The front page: two doors and nothing else. Each is a plain link to its own
// side of the store, so the choice is a URL that can be shared and read
// without a script.
export function renderChooseHome({ site }) {
  return storeShell({
    site,
    side: 'choose',
    title: 'TAIL — robots you can build on TAIL OS',
    description: 'Get a robot from the store and build it, or develop a robot and publish it, on TAIL OS.',
    canonical: `${site.origin}/`,
    main: `  <section class="choose" aria-labelledby="choose-title">
    <h1 id="choose-title">What would you like to do?</h1>
    <div class="choose-grid">
      <a class="choose-card" href="/robots/">
        <svg class="choose-art" viewBox="0 0 240 110" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="62" y="14" width="116" height="52" rx="16"/><circle cx="104" cy="40" r="6" fill="currentColor"/><circle cx="136" cy="40" r="6" fill="currentColor"/><circle cx="84" cy="84" r="14"/><circle cx="156" cy="84" r="14"/><path d="M30 100h180"/></svg>
        <strong>Get a robot and build it</strong>
        <span>Pick a robot from the store. It comes with print files, a manual, a parts list, software and build steps.</span>
        <span class="choose-go">Browse robots</span>
      </a>
      <a class="choose-card" href="/develop/">
        <svg class="choose-art" viewBox="0 0 240 110" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="40" cy="55" r="18"/><circle cx="120" cy="55" r="18"/><circle cx="200" cy="55" r="18" stroke-dasharray="3 9"/><path d="M60 55h40M140 55h40" /><path d="M34 55l5 5 9-10" stroke-width="4"/><path d="M114 55l5 5 9-10" stroke-width="4"/></svg>
        <strong>Develop a robot and Publish it</strong>
        <span>Learn TAIL, package your robot, and have it reviewed and listed in the store.</span>
        <span class="choose-go">Start developing</span>
      </a>
    </div>
  </section>`,
  });
}

const pagePath = (platform, page) => `/learn/${platform.slug}/${page.slug}/`;

// The learning path: a platform, then each stage of its path (Install,
// Development). Nothing is highlighted until a platform is picked;
// assets/js/learn.js then marks it done, lights the first stage and links the
// stage boxes to that platform's pages. Each choice is a real link to that
// platform's first page, so without the script it still leads somewhere. A
// platform with no tutorial yet is marked "Coming" and is no link.
export function renderLearnHome({ site, platforms }) {
  const stages = (platforms.find((platform) => platform.status === 'ready')?.pages ?? []).map((page) => page.title);
  const choices = platforms.map((platform) => {
    if (platform.status !== 'ready') {
      return `<span class="top-choice is-soon"><strong>${esc(platform.name)}</strong><span>Coming</span></span>`;
    }
    const pages = JSON.stringify(platform.pages.map((page) => ({ title: page.title, outcome: page.outcome, href: pagePath(platform, page) })));
    return `<a class="top-choice" href="${pagePath(platform, platform.pages[0])}" data-pages="${esc(pages)}"><strong>${esc(platform.name)}</strong><span>Needs: ${esc(platform.needs)}</span></a>`;
  }).join('');
  const boxes = stages.map((title) => `<li class="top-box is-upcoming"><span class="top-label">${esc(title)}</span></li>`).join('');
  return storeShell({
    site,
    side: 'sell',
    title: 'Learn TAIL — tutorials',
    description: 'Pick your platform, then install and develop on TAIL OS. Every step shows what to type and what you should see.',
    canonical: `${site.origin}/learn/`,
    active: 'sell',
    extraHead: `<script type="module" src="${esc(site.assets)}/js/learn.js"></script>\n`,
    main: `  <section class="store-hero store-hero-solo" aria-labelledby="learn-title">
    <div class="store-hero-text">
      <h1 id="learn-title">Learn TAIL by doing.</h1>
      <p>TAIL OS is the software every TAIL robot runs on. Pick where it will run, install it, then write your first nodes, the programs that become a robot. Every step shows what to type and what you should see.</p>
    </div>
  </section>
  <section class="store-how learn-flow" aria-label="Learning path">
    <ol class="top-row">
      <li class="top-box is-start"><span class="top-choices" role="group" aria-label="Platform">${choices}</span></li>
      ${boxes}
    </ol>
  </section>
  <p class="store-dev">Looking for the full reference? <a href="/docs/">Read the documentation</a> or <a href="/ask/">ask a question</a>.</p>`,
  });
}

// Development is a whole category of its own, so its page offers two paths:
// the lessons in order, and learning from a robot example. The lessons keep
// their addresses under the hub (/develop/first-node/); the two paths are pages
// beside them.
const card = (href, title, note) => `      <li class="top-box is-stage"><a class="top-label" href="${esc(href)}">${esc(title)}</a><span class="top-note">${esc(note)}</span></li>`;

// `view` is the hub itself ('paths') or one of its two paths.
export function renderStageHub({ site, platform, hub, view = 'paths' }) {
  const base = pagePath(platform, hub);
  const path = DEVELOP_PATHS.find((entry) => entry.slug === view);
  const heading = path ? path.title : hub.title;
  const lead = path ? path.outcome : hub.outcome;
  const cards = view === 'in-order'
    ? hub.stages.map((stage) => card(`${base}${stage.slug}/`, stage.title, stage.outcome)).join('\n')
    : view === 'examples'
      ? '      <li class="top-box is-upcoming"><span class="top-label">Coming soon</span><span class="top-note">Robot examples are being written. Until then, learn in order.</span></li>'
      : DEVELOP_PATHS.map((entry) => card(`${base}${entry.slug}/`, entry.title, entry.outcome)).join('\n');
  const back = path ? ` · <a href="${esc(base)}">${esc(hub.title)}</a>` : '';
  return storeShell({
    site,
    side: 'sell',
    title: `${heading}, ${platform.name} — Learn TAIL`,
    description: lead,
    canonical: `${site.origin}${base}${path ? `${path.slug}/` : ''}`,
    active: 'sell',
    main: `  <section class="store-hero store-hero-solo" aria-labelledby="hub-title">
    <div class="store-hero-text">
      <p class="tutorial-back"><a href="/learn/">Change platform</a> · ${esc(platform.name)}${back}</p>
      <h1 id="hub-title">${esc(heading)}</h1>
      <p>${esc(lead)}</p>
    </div>
  </section>
  <section class="store-how learn-flow" aria-label="${esc(heading)}">
    <ol class="top-row${path ? '' : ' top-row-paths'}">
${cards}
    </ol>
  </section>
  <p class="store-dev">Looking for the full reference? <a href="/docs/">Read the documentation</a> or <a href="/ask/">ask a question</a>.</p>`,
  });
}

// The steps of a tutorial as a row of numbered pills, each linking to its step.
// Read from the rendered headings, so it can never list a step the page lacks.
function stepBar(html) {
  const items = [...html.matchAll(/<h2 id="([^"]+)">([^<]*)<\/h2>/g)]
    .map(([, id, title]) => `<li><a href="#${id}">${title}</a></li>`).join('');
  return items ? `<ol class="path-bar" aria-label="Steps">${items}</ol>` : '';
}

// One page of a platform's path. The bar names every page, so the learner
// sees where they are and what comes after; the steps are the rendered
// markdown, numbered by the stylesheet.
export function renderTutorialPage({ site, platform, page, html, previous, next }) {
  const back = previous ? `<a href="${esc(previous.path)}">Back: ${esc(previous.title)}</a>` : '';
  const forward = next
    ? `<a class="robot-get" href="${esc(next.path)}">Next: ${esc(next.title)}</a>`
    : '<span class="flow-who">You finished the path</span>';
  return storeShell({
    site,
    side: 'sell',
    title: `${page.hub ? `${page.hub.title}: ` : ''}${page.title}, ${platform.name} — Learn TAIL`,
    description: page.outcome,
    canonical: `${site.origin}${page.path}`,
    active: 'sell',
    extraHead: `<script type="module" src="${esc(site.assets)}/js/step-spy.js"></script>\n`,
    main: `  <article class="doc tutorial">
    <div class="tutorial-nav">
      <p class="tutorial-back"><a href="/learn/">Change platform</a> · ${esc(platform.name)}${page.hub ? ` · <a href="${pagePath(platform, page.hub)}">${esc(page.hub.title)}</a> · <a href="${pagePath(platform, page.hub)}in-order/">Learn in order</a>` : ''} · Needs: ${esc(platform.needs)}</p>
      ${stepBar(html)}
    </div>
${html}
    <div class="tutorial-next">${forward}${back}<a href="/docs/${esc(page.docs[0])}/">Read the reference</a></div>
  </article>`,
  });
}

// What a developer does here, in the order they do it, and who acts at each
// step. Payments and payouts do not exist yet, so the last step, SELL_LATER, is
// drawn dashed and marked "Coming", and the page says what happens today and no
// more.
export const SELL_FLOW = [
  ['Learn TAIL', 'You', 'Work through the tutorials.'],
  ['Build Robot', 'You', 'Write the nodes and wire the parts.'],
  ['Package it', 'You', 'Add print files, a manual, a parts list and software.'],
  ['Publish it', 'You', 'Send it to us to be listed.'],
  ['We review it', 'TAIL', 'We build it and check it works.'],
  ['We list it in the store', 'TAIL', 'Buyers can find it.'],
];

export const SELL_LATER = ['Buyers pay and download', 'Coming', 'Payments are not open yet. Today we review and list.'];

export function renderSellHome({ site }) {
  return storeShell({
    site,
    side: 'sell',
    title: 'Develop a robot and Publish it — TAIL',
    description: 'Build a robot on TAIL OS, package it with print files, a manual, a parts list and software, and have it reviewed and listed.',
    canonical: `${site.origin}/develop/`,
    active: 'sell',
    main: `  <section class="store-hero store-hero-solo" aria-labelledby="sell-title">
    <div class="store-hero-text">
      <h1 id="sell-title">Develop a robot and Publish it.</h1>
      <p>Build it on TAIL Robot Platform, package it so anyone can build it again, and we review and list it in the store. Payments and payouts are not open yet: write to us and we will tell you when they are.</p>
      <div class="store-cta">
        <a class="robot-get" href="/learn/">Get Started</a>
        <a class="robot-get robot-get-alt" href="/overview/">Overview</a>
      </div>
    </div>
  </section>
  <section class="store-how" id="how" aria-labelledby="how-title">
    <h2 id="how-title">How it works</h2>
    <p class="store-sub">From your idea to a listed robot, in this order.</p>
    <ol class="flow">
${SELL_FLOW.map(([title, who, description], i) => `      <li class="flow-step"><span class="store-n">${i + 1}</span><strong>${esc(title)}</strong><span class="flow-who">${esc(who)}</span><span class="flow-desc">${esc(description)}</span></li>`).join('\n')}
      <li class="flow-step flow-later"><span class="store-n">${SELL_FLOW.length + 1}</span><strong>${esc(SELL_LATER[0])}</strong><span class="flow-who">${esc(SELL_LATER[1])}</span><span class="flow-desc">${esc(SELL_LATER[2])}</span></li>
    </ol>
  </section>
  <p class="store-dev">Questions? <a href="/ask/">Ask here</a> or <a href="mailto:support@tailrobotics.com">email support</a>.</p>`,
  });
}

// The platform drawn as nested boxes. TAIL Robot Platform contains TAIL OS
// (kernel, drivers, BSP) and, above it, the framework and the robot's nodes; the
// hardware platform sits under both. The example nodes are the ones the
// tutorials build.
export const OVERVIEW_PLATFORM = {
  nodes: ['Your robot’s nodes', 'lidar → brake → drive'],
  framework: ['Framework', 'nodes · topics · periodic'],
  os: ['TAIL OS', [['Kernel', 'runs and schedules the nodes'], ['Drivers', 'talk to sensors and motors'], ['BSP', 'knows your board']]],
  hardware: ['Hardware platform', 'e.g. Raspberry Pi 3 (or QEMU)'],
};

export function renderOverviewPage({ site }) {
  const box = (kind, [title, text]) => `<div class="ov-box ov-${kind}"><strong>${esc(title)}</strong><span>${esc(text)}</span></div>`;
  const { nodes, framework, os, hardware } = OVERVIEW_PLATFORM;
  return storeShell({
    site,
    side: 'sell',
    title: 'Overview — TAIL Robot Platform',
    description: 'TAIL Robot Platform in one page: your nodes run on TAIL OS, which runs on your board.',
    canonical: `${site.origin}/overview/`,
    active: 'sell',
    main: `  <section class="store-hero store-hero-solo" aria-labelledby="overview-title">
    <div class="store-hero-text">
      <h1 id="overview-title">TAIL Robot Platform.</h1>
      <p>Your robot is a few small programs. TAIL OS runs them on a board and lets them talk to each other.</p>
      <div class="store-cta">
        <a class="robot-get" href="/learn/">Get Started</a>
      </div>
    </div>
  </section>
  <section class="store-how" aria-labelledby="stack-title">
    <h2 id="stack-title">Software Hierarchy</h2>
    <div class="ov-diagram">
      ${box('nodes', nodes)}
      <span class="ov-arrow" aria-hidden="true">▼</span>
      <div class="ov-platform" role="group" aria-label="TAIL Robot Platform">
        <p class="ov-label">TAIL Robot Platform</p>
        ${box('framework', framework)}
        <div class="ov-os" role="group" aria-label="${esc(os[0])}">
          <p class="ov-label">${esc(os[0])}</p>
          <div class="ov-os-row">
            ${os[1].map((layer) => box('layer', layer)).join('\n            ')}
          </div>
        </div>
      </div>
      <span class="ov-arrow" aria-hidden="true">▼</span>
      ${box('hardware', hardware)}
    </div>
  </section>`,
  });
}

// One page per category that has a robot: the chip's target.
export function renderCategoryPage({ site, category, robots }) {
  const inCategory = robots.filter((robot) => robot.category === category);
  return storeShell({
    site,
    title: `${category} robots — TAIL`,
    description: `${category} robots built on TAIL OS. Each comes with print files, a manual, a parts list, software and build steps.`,
    canonical: `${site.origin}/category/${categorySlug(category)}/`,
    active: 'home',
    main: `  <section class="store-robots" aria-labelledby="robots-title">
    <h1 id="robots-title">${esc(category)} robots</h1>
${categoryChips(robots, category)}
${robotGrid(inCategory)}
  </section>`,
  });
}

export function renderRobotPage({ site, robot }) {
  const safety = robot.safety.length
    ? `  <section class="robot-safety" aria-labelledby="safety">
    <h2 id="safety">Safety</h2>
    <ul>
${robot.safety.map((item) => `      <li data-level="${esc(item.level)}"><strong>${esc(LEVEL_LABEL[item.level])}</strong> ${esc(item.text)}</li>`).join('\n')}
    </ul>
  </section>`
    : '';
  const photos = (robot.photos ?? [])
    .map((src) => `    <img src="${esc(src)}" alt="${esc(robot.name)}" loading="lazy">`)
    .join('\n');
  const facts = [
    `Category: ${robot.category}`,
    `Tested on: ${robot.board}`,
    `TAIL OS ${robot.tailosVersion} or later`,
    robot.buildMinutes ? `About ${robot.buildMinutes} minutes` : null,
    robot.costUsd ? `About $${robot.costUsd}` : null,
  ].filter(Boolean).map((fact) => `<li>${esc(fact)}</li>`).join('');
  const box = Object.entries(INCLUDE_LABELS)
    .map(([kind, label]) => `      <li><span>${esc(label)}</span><b>${esc(robot.includes[kind])}</b></li>`)
    .join('\n')
    + `\n      <li><span>Build steps</span><b>${robot.steps.length} ${robot.steps.length === 1 ? 'step' : 'steps'}, safety notes first</b></li>`;
  const needs = robot.needs
    .map((need) => `      <li><span>${esc(need.item)}</span><b>${esc(need.spec)}</b></li>`)
    .join('\n');
  const steps = robot.steps
    .map((step) => `      <li><h3>${esc(step.title)}</h3><p>${esc(step.body)}</p></li>`)
    .join('\n');
  return storeShell({
    site,
    title: `${robot.name} — Robots — TAIL OS`,
    description: robot.summary,
    canonical: `${site.origin}/robots/${robot.slug}/`,
    active: 'robots',
    main: `<article class="robot-page">
  <header class="robot-hero">
    ${thumbnail(robot, 'robot-icon-lg')}
    <div>
      <h1>${esc(robot.name)}</h1>
      <p class="robot-dev">${esc(robot.developer)}</p>${robot.illustration ? '\n      <p class="robot-note-illustration">Animated illustration, not a photo or video of a built robot.</p>' : ''}
      <ul class="robot-facts">${facts}</ul>
      <div class="robot-actions"><a class="robot-get" href="#box">Get this robot</a></div>
    </div>
  </header>
${photos ? `  <div class="robot-photos">\n${photos}\n  </div>` : ''}
  <section class="robot-block" aria-labelledby="about">
    <h2 id="about">About</h2>
    <p>${esc(robot.summary)}</p>
  </section>
${safety}
  <section class="robot-block robot-needs robot-box" id="box" aria-labelledby="box-title">
    <h2 id="box-title">What&rsquo;s in the box</h2>
    <ul>
${box}
    </ul>
  </section>
  <section class="robot-block robot-needs" aria-labelledby="needs">
    <h2 id="needs">What you need</h2>
    <ul>
${needs}
    </ul>
  </section>
  <section class="robot-block robot-steps" id="steps" aria-labelledby="steps-title">
    <h2 id="steps-title">Build steps</h2>
    <ol>
${steps}
    </ol>
  </section>
  <p class="robot-reviewed">Safety notes reviewed on ${esc(robot.reviewed)}. Example listing where marked.</p>
</article>`,
  });
}

export function renderDoc({ site, docs, doc, html }) {
  const onThisPage = doc.sections.length
    ? `<nav class="toc" aria-label="On this page">
  <span class="toc-h">On this page</span>
  <ul>
    ${doc.sections.map((s) => `<li><a href="#${esc(s.anchor)}">${esc(s.title)}</a></li>`).join('\n    ')}
  </ul>
</nav>`
    : '';

  return shell({
    site,
    docs,
    title: `${doc.title} — TAIL OS`,
    description: doc.summary,
    canonical: `${site.origin}/docs/${doc.slug}/`,
    activeSlug: doc.slug,
    main: `<div class="doc-wrap">
<article class="doc">
${html}
<footer class="doc-src">
  <span>Generated from <span class="mono">${esc(doc.path)}</span> in the TAIL OS repository.</span>
</footer>
</article>
${onThisPage}
</div>`,
  });
}
