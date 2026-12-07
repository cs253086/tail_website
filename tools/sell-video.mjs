// Records the explainer video on the developer page (/develop/) from the steps
// the page itself draws, SELL_FLOW and SELL_LATER in render.mjs, and writes the
// still shown before it plays and a record of the steps it shows. Run it after
// changing either list (npm run video:sell): until then the tests fail, because
// the record no longer matches the page.
//
// Chrome draws each frame on a canvas from the time since recording began, and
// MediaRecorder encodes the canvas as WebM with that time, so the video plays at
// its intended pace however fast the machine that made it draws. The still is the
// last frame, drawn on its own.
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromeExecutable } from './diagram.mjs';
import { SELL_FLOW, SELL_LATER } from './render.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const VIDEO = join(ROOT, 'content', 'robots', 'loops', 'sell-flow.webm');
const STILL = join(ROOT, 'content', 'robots', 'images', 'sell-flow.png');
// Kept out of content/robots/loops, which is published as it is.
const VIDEO_RECORD = join(ROOT, 'content', 'sell-video.json');

// What the video draws and how. Colours are the store's light theme
// (assets/css/style.css); the page shows the video on that background.
const SPEC = {
  width: 960,
  height: 540,
  fps: 30,
  bitsPerSecond: 600_000,
  stepSeconds: 4,
  endSeconds: 6,
  fadeSeconds: 0.4,
  title: 'How publishing a robot works',
  subtitle: 'TAIL Robots · animated explainer',
  steps: SELL_FLOW,
  later: SELL_LATER,
  sans: 'Arial, "Liberation Sans", Helvetica, sans-serif',
  mono: '"IBM Plex Mono", "DejaVu Sans Mono", monospace',
  colour: { bg: '#f5f5f7', ink: '#1d1d1f', ink2: '#424245', ink3: '#5f5f64', action: '#0066cc', line: '#d2d2d7', surface: '#ffffff' },
};

// Runs inside Chrome. It must not refer to anything outside itself: puppeteer
// sends its source text, not its closure.
async function recordInPage(spec) {
  const canvas = document.createElement('canvas');
  canvas.width = spec.width;
  canvas.height = spec.height;
  document.body.appendChild(canvas);
  const g = canvas.getContext('2d');
  const c = spec.colour;
  const count = spec.steps.length + 1;
  const total = spec.steps.length * spec.stepSeconds + spec.endSeconds;
  const left = 80;
  const right = spec.width - 80;
  const gap = (right - left) / (count - 1);
  const stripY = 230;
  const radius = 22;

  const lines = (text, font, width) => {
    g.font = font;
    const out = [];
    for (const word of text.split(' ')) {
      const joined = out.length ? `${out[out.length - 1]} ${word}` : word;
      if (out.length && g.measureText(joined).width <= width) out[out.length - 1] = joined;
      else out.push(word);
    }
    return out;
  };
  const text = (value, x, y, font, colour, alpha = 1) => {
    g.globalAlpha = alpha;
    g.font = font;
    g.fillStyle = colour;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(value, x, y);
    g.globalAlpha = 1;
  };
  const label = (value, x, colour) => {
    const font = `bold 13px ${spec.sans}`;
    lines(value, font, gap - 10).forEach((line, i) => text(line, x, stripY + radius + 20 + i * 16, font, colour));
  };
  // Opacity of a block shown from `from` to `to`: fades in, holds, fades out.
  const fade = (t, from, to, out = true) =>
    Math.max(0, Math.min(1, (t - from) / spec.fadeSeconds, out ? (to - t) / spec.fadeSeconds : 1));

  const draw = (t) => {
    const ending = t >= spec.steps.length * spec.stepSeconds;
    const active = ending ? spec.steps.length : Math.floor(t / spec.stepSeconds);
    g.fillStyle = c.bg;
    g.fillRect(0, 0, spec.width, spec.height);
    text(spec.title, spec.width / 2, 78, `bold 34px ${spec.sans}`, c.ink);
    text(spec.subtitle, spec.width / 2, 114, `16px ${spec.sans}`, c.ink3);

    for (let i = 0; i < spec.steps.length - 1; i += 1) {
      g.strokeStyle = i < active ? c.ink : c.line;
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(left + i * gap + radius, stripY);
      g.lineTo(left + (i + 1) * gap - radius, stripY);
      g.stroke();
    }
    spec.steps.forEach(([title], i) => {
      const x = left + i * gap;
      const state = i < active ? 'done' : i === active ? 'now' : 'next';
      g.beginPath();
      g.arc(x, stripY, radius, 0, Math.PI * 2);
      g.fillStyle = state === 'done' ? c.ink : state === 'now' ? c.action : c.surface;
      g.fill();
      if (state === 'next') {
        g.strokeStyle = c.line;
        g.lineWidth = 2;
        g.stroke();
      }
      text(String(i + 1), x, stripY + 1, `bold 18px ${spec.sans}`, state === 'next' ? c.ink3 : c.surface);
      label(title, x, state === 'done' ? c.ink : state === 'now' ? c.action : c.ink3);
    });

    const [laterTitle, laterWho, laterBody] = spec.later;
    if (ending) {
      const appear = fade(t, spec.steps.length * spec.stepSeconds, total, false);
      const x = left + (count - 1) * gap;
      g.globalAlpha = appear;
      g.setLineDash([5, 5]);
      g.strokeStyle = c.ink3;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(left + (count - 2) * gap + radius, stripY);
      g.lineTo(x - radius, stripY);
      g.stroke();
      g.beginPath();
      g.roundRect(x - radius, stripY - radius, radius * 2, radius * 2, 8);
      g.stroke();
      g.setLineDash([]);
      g.globalAlpha = 1;
      text(String(count), x, stripY + 1, `bold 18px ${spec.sans}`, c.ink3, appear);
      g.globalAlpha = appear;
      label(laterTitle, x, c.ink3);
      g.globalAlpha = 1;
      text(laterTitle, spec.width / 2, 380, `bold 36px ${spec.sans}`, c.ink, appear);
      text(laterWho.toUpperCase(), spec.width / 2, 420, `14px ${spec.mono}`, c.ink3, appear);
      text(laterBody, spec.width / 2, 456, `18px ${spec.sans}`, c.ink2, appear);
    } else {
      const [title, who] = spec.steps[active];
      const from = active * spec.stepSeconds;
      const alpha = fade(t, from, from + spec.stepSeconds);
      text(title, spec.width / 2, 380, `bold 36px ${spec.sans}`, c.ink, alpha);
      text(who.toUpperCase(), spec.width / 2, 420, `14px ${spec.mono}`, c.ink3, alpha);
    }
  };

  const dataUrl = (blob) =>
    new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.readAsDataURL(blob);
    });

  const mimeType = 'video/webm;codecs=vp9';
  if (!MediaRecorder.isTypeSupported(mimeType)) throw new Error(`this Chrome cannot record ${mimeType}`);
  draw(0);
  const recorder = new MediaRecorder(canvas.captureStream(spec.fps), { mimeType, videoBitsPerSecond: spec.bitsPerSecond });
  const chunks = [];
  recorder.ondataavailable = (event) => chunks.push(event.data);
  const stopped = new Promise((resolve) => { recorder.onstop = resolve; });
  const start = performance.now();
  recorder.start();
  await new Promise((resolve) => {
    const tick = () => {
      const t = (performance.now() - start) / 1000;
      draw(Math.min(t, total));
      if (t >= total) resolve();
      else setTimeout(tick, 1000 / spec.fps);
    };
    tick();
  });
  recorder.stop();
  await stopped;
  const video = await dataUrl(new Blob(chunks, { type: 'video/webm' }));
  draw(total);
  const still = canvas.toDataURL('image/png');
  return { video, still };
}

const fromDataUrl = (url) => Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');

const executablePath = chromeExecutable();
if (!executablePath) {
  console.error('sell-video: recording the video needs Chrome: install it or set PUPPETEER_EXECUTABLE_PATH');
  process.exit(1);
}
const { default: puppeteer } = await import('puppeteer');
// The page is our own canvas and nothing else; CI runners forbid the user
// namespaces Chrome's sandbox needs.
const browser = await puppeteer.launch({ executablePath, headless: true, args: process.env.CI ? ['--no-sandbox'] : [] });
try {
  const page = await browser.newPage();
  const { video, still } = await page.evaluate(recordInPage, SPEC);
  writeFileSync(VIDEO, fromDataUrl(video));
  writeFileSync(STILL, fromDataUrl(still));
  writeFileSync(
    VIDEO_RECORD,
    `${JSON.stringify({ _comment: 'The steps content/robots/loops/sell-flow.webm shows. Written by npm run video:sell; the tests compare it with SELL_FLOW and SELL_LATER in tools/render.mjs.', steps: SELL_FLOW, later: SELL_LATER }, null, 2)}\n`,
  );
  console.log(`sell-video: ${SPEC.steps.length} steps, ${SPEC.steps.length * SPEC.stepSeconds + SPEC.endSeconds} s, written to content/robots/loops/sell-flow.webm and its still`);
} finally {
  await browser.close();
}
