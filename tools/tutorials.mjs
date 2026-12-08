// Tutorials: a learner picks a platform, then follows its pages in order
// (install, first boot, develop). Each page is a markdown file at
// content/tutorials/<platform>/<page>.md, listed in index.json. Each "## "
// heading is one step.
//
// A tutorial teaches by showing what to type and what comes back, so every
// command and every line of output in it is checked here against the TAIL OS
// documents it cites. A line that no cited document contains fails the build:
// a tutorial can be shorter than its source, but it cannot say anything the
// source does not.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export class TutorialError extends Error {}

const STATUSES = ['ready', 'soon'];
const SLUG = /^[a-z0-9][a-z0-9-]*$/;

export const DEVELOP_PATHS = [
  { slug: 'in-order', title: 'Learn in order', outcome: 'Start with TAIL, then plan a robot and build it, one lesson after another.' },
  { slug: 'examples', title: 'Learn from a robot example', outcome: 'Take a finished robot apart, then change it into yours.' },
];

const RESERVED_STAGE_SLUGS = DEVELOP_PATHS.map((entry) => entry.slug);

// Fenced blocks as { info, lines }. Only fences that start at the margin count.
export function fences(markdown) {
  const found = [];
  const rows = markdown.split('\n');
  for (let i = 0; i < rows.length; i++) {
    const open = /^```(\S*)\s*$/.exec(rows[i]);
    if (!open) continue;
    const lines = [];
    for (i += 1; i < rows.length && !/^```\s*$/.test(rows[i]); i++) lines.push(rows[i]);
    found.push({ info: open[1], lines });
  }
  return found;
}

// The steps of a tutorial: the text under each "## " heading.
export function steps(markdown) {
  const parts = markdown.split(/^## /m).slice(1);
  return parts.map((part) => {
    const [title, ...rest] = part.split('\n');
    return { title: title.trim(), body: rest.join('\n') };
  });
}

// Returns the validated platforms of index.json. A ready platform lists its
// pages in order, each with its markdown.
export function loadPlatforms(dir) {
  const { platforms } = JSON.parse(readFileSync(join(dir, 'index.json'), 'utf8'));
  const seen = new Set();
  return platforms.map((platform) => {
    const fail = (rule) => {
      throw new TutorialError(`tutorials/index.json: ${platform?.slug ?? '?'}: ${rule}`);
    };
    if (!platform || !SLUG.test(platform.slug ?? '')) fail('slug must be lowercase letters, digits and hyphens');
    if (seen.has(platform.slug)) fail('slug is listed twice');
    seen.add(platform.slug);
    for (const field of ['name', 'blurb', 'needs']) {
      if (typeof platform[field] !== 'string' || platform[field].trim() === '') fail(`${field} is required`);
    }
    if (!STATUSES.includes(platform.status)) fail('status must be "ready" or "soon"');
    if (platform.status === 'soon') return platform;
    if (!Array.isArray(platform.pages) || platform.pages.length === 0) fail('a ready platform must list its pages');
    const pageSlugs = new Set();
    const pages = platform.pages.map((page) => {
      const failPage = (rule) => fail(`page ${page?.slug ?? '?'}: ${rule}`);
      if (!page || !SLUG.test(page.slug ?? '')) failPage('slug must be lowercase letters, digits and hyphens');
      if (pageSlugs.has(page.slug)) failPage('slug is listed twice');
      pageSlugs.add(page.slug);
      // A page is a lesson, or a stage hub that lists lessons of its own.
      const lesson = (entry, label, file, failEntry) => {
        if (!entry || !SLUG.test(entry.slug ?? '')) failEntry('slug must be lowercase letters, digits and hyphens');
        for (const field of ['title', 'outcome']) {
          if (typeof entry[field] !== 'string' || entry[field].trim() === '') failEntry(`${field} is required`);
        }
        if (!Array.isArray(entry.docs) || entry.docs.length === 0) failEntry('must cite the documents its examples come from');
        if (!existsSync(file)) failEntry(`${label}.md is missing`);
        return { ...entry, markdown: readFileSync(file, 'utf8') };
      };
      if (page.stages === undefined) return lesson(page, `${platform.slug}/${page.slug}`, join(dir, platform.slug, `${page.slug}.md`), failPage);
      for (const field of ['title', 'outcome']) {
        if (typeof page[field] !== 'string' || page[field].trim() === '') failPage(`${field} is required`);
      }
      if (!Array.isArray(page.stages) || page.stages.length === 0) failPage('stages must list at least one stage');
      const stageSlugs = new Set();
      const stages = page.stages.map((stage) => {
        const failStage = (rule) => failPage(`stage ${stage?.slug ?? '?'}: ${rule}`);
        if (stageSlugs.has(stage?.slug)) failStage('slug is listed twice');
        if (RESERVED_STAGE_SLUGS.includes(stage?.slug)) failStage('slug is a path of the Development page');
        stageSlugs.add(stage?.slug);
        return lesson(stage, `${platform.slug}/${page.slug}/${stage.slug}`, join(dir, platform.slug, page.slug, `${stage.slug}.md`), failStage);
      });
      return { ...page, stages };
    });
    return { ...platform, pages };
  });
}

// The lessons of a ready platform in the order a learner takes them: each page
// that has its own steps, and each stage of a page that is a hub. `path` is the
// lesson's URL and `slug` its file name under the platform.
export function lessons(platform) {
  return platform.pages.flatMap((page) => (page.stages
    ? page.stages.map((stage) => ({ ...stage, slug: `${page.slug}/${stage.slug}`, path: `/learn/${platform.slug}/${page.slug}/${stage.slug}/`, hub: page }))
    : [{ ...page, path: `/learn/${platform.slug}/${page.slug}/`, hub: null }]));
}

// Checks one page: it has steps, every step shows something, and every example
// line comes from a cited document. `sources` maps a document slug to its text.
export function verifyPage(platform, page, sources) {
  const fail = (rule) => {
    throw new TutorialError(`${platform.slug}/${page.slug}: ${rule}`);
  };
  const parts = steps(page.markdown);
  if (parts.length < 2) fail('needs at least two steps');
  for (const step of parts) {
    if (fences(step.body).length === 0) fail(`step "${step.title}" shows no example or diagram`);
  }
  const cited = page.docs.map((slug) => {
    if (typeof sources[slug] !== 'string') fail(`cites "${slug}", which is not a published document`);
    return sources[slug];
  });
  for (const block of fences(page.markdown)) {
    if (block.info === 'mermaid') continue;
    for (const line of block.lines.map((row) => row.trimEnd()).filter((row) => row.trim() !== '')) {
      if (!cited.some((text) => text.includes(line))) fail(`"${line.trim()}" is in no cited document`);
    }
  }
}

// Checks every lesson of a ready platform, and that the path has a diagram.
export function verifyPlatform(platform, sources) {
  const all = lessons(platform);
  all.forEach((lesson) => verifyPage(platform, lesson, sources));
  if (!all.some((lesson) => fences(lesson.markdown).some((block) => block.info === 'mermaid'))) {
    throw new TutorialError(`${platform.slug}: the path needs a diagram`);
  }
  return platform;
}
