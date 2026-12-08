// Generates the entire public site from an explicit allowlist of tailos files.
//
// It runs wherever both repositories are checked out: in the publish workflow
// (.github/workflows/publish.yml), which checks out only the allowlisted tailos
// files, or on a maintainer's machine. Its output is committed, so every publish
// is a reviewable, revertible commit, and Cloudflare never sees a file that was
// not generated here.

import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, readdirSync, rmSync, cpSync, existsSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import MarkdownIt from 'markdown-it';

import { assertAllowlisted, assertNotLfsPointer, gzipDownload, rewriteLink, validateAllowlist, validateDownloads, validateOrigin } from './allowlist.mjs';
import { assertRedacted, compileRules, redact } from './redact.mjs';
import { buildIndex } from './bm25.mjs';
import { chunkMarkdown } from './chunk.mjs';
import { DEVELOP_PATHS, lessons, loadPlatforms, verifyPlatform } from './tutorials.mjs';
import { diagramFenceRule, diagramSources, renderDiagrams } from './diagram.mjs';
import { renderAsk, renderCategoryPage, renderChooseHome, renderDoc, renderDocsIndex, renderHome, renderNotFound, renderRedirects, renderLearnHome, renderOverviewPage, renderRobotPage, renderSellHome, renderStageHub, renderStoreHome, renderTutorialPage } from './render.mjs';
import { CATEGORIES, loadRobots } from './robots.mjs';
import { sectionsFrom } from './sections.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// Redirectable so a test can build somewhere disposable instead of overwriting
// the committed output that `git diff` is supposed to review.
const PUBLIC = process.env.SITE_OUT ? resolve(process.env.SITE_OUT) : join(ROOT, 'public');
const GENERATED = process.env.CORPUS_OUT ? resolve(process.env.CORPUS_OUT) : join(ROOT, 'generated');

function fail(message) {
  console.error(`generate: ${message}`);
  process.exit(1);
}

function write(path, contents) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, contents);
}

// --- allowlist -------------------------------------------------------------

const allowlist = JSON.parse(readFileSync(join(ROOT, 'content/allowlist.json'), 'utf8'));
const sourceRoot = resolve(ROOT, process.env.TAILOS_ROOT ?? allowlist.sourceRoot);

if (!existsSync(sourceRoot)) {
  fail(`source root not found: ${sourceRoot}\n  set TAILOS_ROOT or fix sourceRoot in content/allowlist.json`);
}

let bySourcePath;
let origin;
let downloads;
try {
  bySourcePath = validateAllowlist(allowlist, sourceRoot, existsSync);
  origin = validateOrigin(allowlist.origin);
  downloads = validateDownloads(allowlist, sourceRoot, existsSync);
} catch (error) {
  fail(error.message);
}
const allowedPaths = new Set(bySourcePath.keys());

// --- markdown --------------------------------------------------------------

// The robot store is built only when the allowlist switches it on. Its listings
// are still checked either way, so a broken draft fails the build.
const storeEnabled = allowlist.store?.enabled === true;
const site = {
  origin,
  version: allowlist.version,
  store: storeEnabled,
};

const redactionRules = compileRules(allowlist.redact);
const redactions = [];

function makeRenderer(currentDocPath, headings) {
  const md = new MarkdownIt({ html: false, linkify: true, typographer: false });

  // Ids come from the chunker's allocation, consumed in document order, so a
  // citation anchor and the heading it points at are the same string by
  // construction rather than by two slugifiers happening to agree.
  let headingIndex = 0;
  md.renderer.rules.heading_open = (tokens, i, options, env, self) => {
    const anchor = headings[headingIndex]?.anchor;
    headingIndex += 1;
    if (anchor) tokens[i].attrSet('id', anchor);
    return self.renderToken(tokens, i, options);
  };

  const defaultLink = md.renderer.rules.link_open
    ?? ((tokens, i, options, env, self) => self.renderToken(tokens, i, options));

  // A link whose target is not published is dropped, leaving its text in place.
  // Links cannot nest in markdown, but a stack keeps open and close in step.
  const dropped = [];

  md.renderer.rules.link_open = (tokens, i, options, env, self) => {
    const token = tokens[i];
    const href = rewriteLink(token.attrGet('href') ?? '', currentDocPath, bySourcePath);
    dropped.push(href === null);
    if (href === null) return '';

    token.attrSet('href', href);
    if (/^https?:/i.test(href)) {
      token.attrSet('rel', 'noopener');
    }
    return defaultLink(tokens, i, options, env, self);
  };

  md.renderer.rules.link_close = () => (dropped.pop() ? '' : '</a>');

  return md;
}

// --- build -----------------------------------------------------------------

const docs = [];
const docText = {};
const allChunks = [];
const hash = createHash('sha256');
hash.update(JSON.stringify(allowlist));

for (const entry of bySourcePath.values()) {
  assertAllowlisted(entry.path, allowedPaths);

  const source = readFileSync(entry.absolute, 'utf8');
  const { text: markdown, hits } = redact(source, redactionRules);
  redactions.push(...hits.map((hit) => ({ ...hit, path: entry.path })));
  hash.update(entry.path).update(markdown);
  docText[entry.slug] = markdown;

  const { chunks, headings } = chunkMarkdown(markdown, { docSlug: entry.slug, docTitle: entry.title });
  const md = makeRenderer(entry.path, headings);
  const tokens = md.parse(markdown, {});

  // The chunker and markdown-it are separate parsers. If they ever disagree on
  // how many headings a document has, every id after the divergence is wrong;
  // stop rather than publish silently misaligned anchors.
  const parsed = tokens.filter((token) => token.type === 'heading_open').length;
  if (parsed !== headings.length) {
    fail(`heading mismatch in ${entry.path}: chunker saw ${headings.length}, renderer saw ${parsed}`);
  }

  const sections = sectionsFrom(tokens, headings);

  const svgs = await renderDiagrams(diagramSources(tokens));
  md.renderer.rules.fence = diagramFenceRule(svgs, md.renderer.rules.fence);

  const html = md.renderer.render(tokens, md.options, {});
  assertRedacted(html, redactionRules, entry.path);

  docs.push({ ...entry, sections, html });
  allChunks.push(...chunks);
}

// Tutorials are drawn from the same renderer as the documents, after the
// documents they cite are read: every example line is checked against them.
const platforms = loadPlatforms(join(ROOT, 'content', 'tutorials'));
const readyPlatforms = platforms.filter((platform) => platform.status === 'ready');
for (const platform of readyPlatforms) {
  verifyPlatform(platform, docText);
  platform.lessons = lessons(platform);
  for (const page of platform.lessons) {
    const file = `content/tutorials/${platform.slug}/${page.slug}.md`;
    hash.update(`tutorial:${platform.slug}/${page.slug}`).update(page.markdown);
    const { headings } = chunkMarkdown(page.markdown, { docSlug: `${platform.slug}-${page.slug}`, docTitle: page.title });
    const md = makeRenderer(file, headings);
    const tokens = md.parse(page.markdown, {});
    const svgs = await renderDiagrams(diagramSources(tokens));
    md.renderer.rules.fence = diagramFenceRule(svgs, md.renderer.rules.fence);
    page.html = md.renderer.render(tokens, md.options, {});
    assertRedacted(page.html, redactionRules, file);
  }
}

// Assets are part of the build hash because the hash is what makes their
// year-long immutable cache safe. Sorted so the digest is order-independent.
function hashTree(dir, into) {
  for (const entry of readdirSync(dir).sort()) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) hashTree(full, into);
    else if (!entry.endsWith('.test.js')) into.update(entry).update(readFileSync(full));
  }
}
hashTree(join(ROOT, 'assets'), hash);
hash.update(readFileSync(join(ROOT, 'tools/bm25.mjs')));

const buildId = hash.digest('hex').slice(0, 12);
// Assets are served from a build-hashed path so the year-long immutable cache
// in _headers is actually safe: a new build is a new URL, never a stale hit.
site.buildId = buildId;
site.assets = `/assets/${buildId}`;
const questions = docs.flatMap((doc) => doc.questions ?? []).slice(0, 5);
const index = buildIndex(allChunks.map((chunk) => ({ id: chunk.id, heading: chunk.heading, body: chunk.text })));

rmSync(PUBLIC, { recursive: true, force: true });

for (const doc of docs) {
  write(join(PUBLIC, 'docs', doc.slug, 'index.html'), renderDoc({ site, docs, doc, html: doc.html }));
}
// Robot listings are read and checked before any page is written. Only listed
// robots are returned; a draft is validated but never published.
const robots = loadRobots(join(ROOT, 'content', 'robots'));
// With the store on, the home page offers its two sides (/robots/ to build,
// /develop/ to develop); the documentation home is what the site shows until a
// robot is ready to be listed.
write(
  join(PUBLIC, 'index.html'),
  storeEnabled ? renderChooseHome({ site }) : renderHome({ site, docs, questions, home: allowlist.home ?? {} }),
);
write(join(PUBLIC, '404.html'), renderNotFound({ site, docs }));
write(join(PUBLIC, 'ask', 'index.html'), renderAsk({ site, docs, questions }));
write(join(PUBLIC, 'docs', 'index.html'), renderDocsIndex({ site, docs }));
if (storeEnabled) {
  write(join(PUBLIC, 'robots', 'index.html'), renderStoreHome({ site, robots }));
  write(join(PUBLIC, 'develop', 'index.html'), renderSellHome({ site }));
  write(join(PUBLIC, 'overview', 'index.html'), renderOverviewPage({ site }));
  write(join(PUBLIC, 'learn', 'index.html'), renderLearnHome({ site, platforms }));
  for (const platform of readyPlatforms) {
    platform.lessons.forEach((lesson, i) => {
      write(join(PUBLIC, lesson.path, 'index.html'), renderTutorialPage({ site, platform, page: lesson, html: lesson.html, previous: platform.lessons[i - 1], next: platform.lessons[i + 1] }));
    });
    for (const hub of platform.pages.filter((page) => page.stages)) {
      write(join(PUBLIC, 'learn', platform.slug, hub.slug, 'index.html'), renderStageHub({ site, platform, hub }));
      for (const { slug } of DEVELOP_PATHS) write(join(PUBLIC, 'learn', platform.slug, hub.slug, slug, 'index.html'), renderStageHub({ site, platform, hub, view: slug }));
    }
  }
  for (const robot of robots) {
    write(join(PUBLIC, 'robots', robot.slug, 'index.html'), renderRobotPage({ site, robot }));
  }
  for (const category of CATEGORIES.filter((name) => robots.some((robot) => robot.category === name))) {
    write(join(PUBLIC, 'category', category.toLowerCase(), 'index.html'), renderCategoryPage({ site, category, robots }));
  }
  // Robot pictures are copied as they are; each listing names its file.
  cpSync(join(ROOT, 'content', 'robots', 'images'), join(PUBLIC, 'robots', 'images'), { recursive: true });
  cpSync(join(ROOT, 'content', 'robots', 'loops'), join(PUBLIC, 'robots', 'loops'), { recursive: true });
}

// Two views of one build: the browser gets chunk metadata for keyword search,
// the Function gets full text for retrieval. Both carry the same buildId.
const meta = allChunks.map((chunk) => ({
  id: chunk.id,
  docSlug: chunk.docSlug,
  docTitle: chunk.docTitle,
  headingPath: chunk.headingPath,
  anchor: chunk.anchor,
}));

write(
  join(PUBLIC, 'search-index.json'),
  JSON.stringify({
    buildId,
    index,
    chunks: meta,
  }),
);

write(
  join(GENERATED, 'chunks.json'),
  JSON.stringify({
    buildId,
    index,
    chunks: meta.map((chunk, i) => ({ ...chunk, text: allChunks[i].text })),
    coverage: docs.map((doc) => ({ slug: doc.slug, title: doc.title, summary: doc.summary })),
  }),
);

const urls = ['/', '/docs/', ...docs.map((doc) => `/docs/${doc.slug}/`), ...(storeEnabled ? ['/robots/', '/develop/', '/overview/', '/learn/', ...readyPlatforms.flatMap((platform) => [...platform.lessons.map((lesson) => lesson.path), ...platform.pages.filter((page) => page.stages).flatMap((page) => [`/learn/${platform.slug}/${page.slug}/`, ...DEVELOP_PATHS.map(({ slug }) => `/learn/${platform.slug}/${page.slug}/${slug}/`)])])] : []), ...(storeEnabled ? robots.map((robot) => `/robots/${robot.slug}/`) : []), ...(storeEnabled ? CATEGORIES.filter((name) => robots.some((robot) => robot.category === name)).map((name) => `/category/${name.toLowerCase()}/`) : [])];
write(
  join(PUBLIC, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((url) => `  <url><loc>${origin}${url}</loc><changefreq>weekly</changefreq></url>`).join('\n')}
</urlset>
`,
);

// /ask/ is disallowed: a crawler walking generated answers would drain the
// daily model quota for pages that are noindex anyway.
write(
  join(PUBLIC, 'robots.txt'),
  `User-agent: *
Allow: /
Disallow: /ask/

Sitemap: ${origin}/sitemap.xml
`,
);

write(
  join(PUBLIC, '_headers'),
  `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: geolocation=(), microphone=(), camera=()
  Strict-Transport-Security: max-age=31536000; includeSubDomains
  Content-Security-Policy: default-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; script-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'

/assets/*
  Cache-Control: public, max-age=31536000, immutable
`,
);

// Pages that moved keep their old address working. The developer side was at
// /sell/ until it became /develop/.
const MOVED_STORE_PAGES = [['/sell/', '/develop/']];
write(join(PUBLIC, '_redirects'), renderRedirects(docs, storeEnabled ? MOVED_STORE_PAGES : []));

// Tests live beside the code they cover; they are not part of the site.
// --- downloads -------------------------------------------------------------

// A download is copied or compressed, never rendered, so the redaction check
// that guards documents never sees it. Scanning its source bytes is what keeps a
// private URL out of a published script -- or out of a string inside an image.
// latin1 maps every byte to one character, so a binary scans without a decoding
// error and without a byte skipped.
const checksums = [];
const r2Downloads = [];
for (const download of downloads) {
  if (download.storage === 'r2') {
    // Stored in R2 and served by functions/downloads/[name].js under its published
    // name. Its checksum was verified against the uploaded object by
    // tools/upload-download.mjs, and is listed under the file's own name.
    checksums.push(`${download.sha256}  ${download.name}`);
    r2Downloads.push(download.published);
    continue;
  }
  const bytes = readFileSync(download.absolute);
  assertNotLfsPointer(bytes, download.path);
  assertRedacted(bytes.toString('latin1'), redactionRules, download.path);
  checksums.push(`${createHash('sha256').update(bytes).digest('hex')}  ${download.name}`);
  write(join(PUBLIC, 'downloads', download.published), download.compress ? gzipDownload(bytes) : bytes);
}
// Checksums of the files as a reader holds them after decompressing, which is
// also what the launcher compares its cache against.
if (checksums.length) {
  write(join(PUBLIC, 'downloads', 'SHA256SUMS'), `${checksums.join('\n')}\n`);
  console.log(`generate: ${downloads.length} download(s), ${r2Downloads.length} from R2, checksums in /downloads/SHA256SUMS`);
}
// The downloads Function serves only these names, and Pages routes only these to it,
// so every other download stays a static file.
write(join(GENERATED, 'downloads.json'), `${JSON.stringify({ r2: r2Downloads }, null, 2)}\n`);
write(
  join(PUBLIC, '_routes.json'),
  `${JSON.stringify({ version: 1, include: ['/api/*', ...r2Downloads.map((name) => `/downloads/${name}`)], exclude: [] }, null, 2)}\n`,
);

cpSync(join(ROOT, 'assets'), join(PUBLIC, 'assets', buildId), {
  recursive: true,
  filter: (source) => !source.endsWith('.test.js'),
});
// The browser searches with the same ranking code the Function retrieves with.
cpSync(join(ROOT, 'tools/bm25.mjs'), join(PUBLIC, 'assets', buildId, 'js/bm25.js'));

console.log(
  `generate: ${docs.length} documents, ${allChunks.length} chunks, ` +
  `${Object.keys(index.postings).length} terms, build ${buildId}`,
);

// Printed every build, not buried: a redaction means a published document still
// contains instructions written for a repository readers cannot reach.
if (redactions.length) {
  console.log(`generate: redacted ${redactions.length} private reference(s):`);
  const seen = new Set();
  for (const hit of redactions) {
    const line = `  ${hit.path}: ${hit.match}`;
    if (!seen.has(line)) { seen.add(line); console.log(line); }
  }
}
