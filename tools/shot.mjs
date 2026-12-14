#!/usr/bin/env node
// Screenshot a page the way a reader would see it, and report console errors.
//
//   node tools/shot.mjs <url> <out.png> [options]
//
//   --w 1440 --h 900     viewport (default 1440 x 900)
//   --mobile             390 x 844 at 3x with touch, instead of --w/--h
//   --full               capture the whole page, not just the viewport
//   --scroll 1200        scroll to this many px before the shot (or 0.5 = half way down)
//   --wait 1200          ms to wait after load and after each action (default 1200)
//   --hover "<css>"      hover an element before the shot
//   --click "<css>"      click an element before the shot (repeatable, in order)
//   --press "ArrowRight" press a key before the shot (repeatable, in order)
//   --reduced            emulate prefers-reduced-motion: reduce
//   --dark               emulate prefers-color-scheme: dark
//   --at "<css>"         scroll this element to the top of the window before the shot
//   --eval "<js>"        run an expression in the page and print its JSON result
//   --dpr 1              device pixel ratio (default 1, or 3 with --mobile)
//
// Name the output .jpg to get a JPEG instead of a PNG.
//
// Exit code 1 if the page threw an error or logged console.error; the shot is still written.
import { chromium } from 'playwright-core';
import { mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

const args = process.argv.slice(2);
if (args.length < 2) {
  console.error('usage: node tools/shot.mjs <url> <out.png> [options]  (see the file header)');
  process.exit(2);
}
const [url, out] = args;
const opt = { w: 1440, h: 900, wait: 1200, actions: [] };
for (let i = 2; i < args.length; i++) {
  const a = args[i];
  const next = () => args[++i];
  if (a === '--w') opt.w = Number(next());
  else if (a === '--h') opt.h = Number(next());
  else if (a === '--wait') opt.wait = Number(next());
  else if (a === '--scroll') opt.scroll = Number(next());
  else if (a === '--full') opt.full = true;
  else if (a === '--mobile') opt.mobile = true;
  else if (a === '--reduced') opt.reduced = true;
  else if (a === '--dark') opt.dark = true;
  else if (a === '--eval') opt.evalJs = next();
  else if (a === '--at') opt.at = next();
  else if (a === '--dpr') opt.dpr = Number(next());
  else if (a === '--hover' || a === '--click' || a === '--press') opt.actions.push([a.slice(2), next()]);
  else {
    console.error('unknown option: ' + a);
    process.exit(2);
  }
}

const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--hide-scrollbars'],
});
const context = await browser.newContext({
  viewport: opt.mobile ? { width: 390, height: 844 } : { width: opt.w, height: opt.h },
  deviceScaleFactor: opt.dpr || (opt.mobile ? 3 : 1),
  hasTouch: !!opt.mobile,
  isMobile: !!opt.mobile,
  reducedMotion: opt.reduced ? 'reduce' : 'no-preference',
  colorScheme: opt.dark ? 'dark' : 'light',
});
const page = await context.newPage();
const problems = [];
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
// A missing favicon is not a page fault. Failed requests are reported with their URL below,
// so the browser's own URL-less "Failed to load resource" console line is dropped.
const isFavicon = (u) => /\/favicon\.ico$/.test(u);
page.on('console', (m) => {
  if (m.type() === 'error' && !/^Failed to load resource/.test(m.text())) problems.push('console.error: ' + m.text());
});
page.on('requestfailed', (r) => {
  if (!isFavicon(r.url())) problems.push('requestfailed: ' + r.url() + ' ' + (r.failure()?.errorText || ''));
});
page.on('response', (r) => {
  if (r.status() >= 400 && !isFavicon(r.url())) problems.push(`http ${r.status()}: ${r.url()}`);
});

await page.goto(url, { waitUntil: 'load', timeout: 45000 });
await page.evaluate(() => document.fonts && document.fonts.ready).catch(() => {});
await page.waitForTimeout(opt.wait);

if (opt.scroll !== undefined) {
  await page.evaluate((s) => {
    const max = document.documentElement.scrollHeight - innerHeight;
    scrollTo({ top: s > 0 && s <= 1 ? max * s : s, behavior: 'instant' });
  }, opt.scroll);
  await page.waitForTimeout(opt.wait);
}
if (opt.at) {
  // Put this element at the top of the window, the way a reader arrives at a section.
  await page.evaluate((sel) => document.querySelector(sel)?.scrollIntoView({ behavior: 'instant', block: 'start' }), opt.at);
  await page.waitForTimeout(opt.wait);
}
for (const [kind, value] of opt.actions) {
  if (kind === 'hover') await page.hover(value, { timeout: 8000 });
  if (kind === 'click') await page.click(value, { timeout: 8000 });
  if (kind === 'press') await page.keyboard.press(value);
  await page.waitForTimeout(Math.min(opt.wait, 900));
}
if (opt.evalJs) {
  const result = await page.evaluate(opt.evalJs);
  console.log('eval: ' + JSON.stringify(result));
}

await mkdir(dirname(resolve(out)), { recursive: true });
// A .jpg name gives a JPEG, which is far smaller for long or textured pages kept in the repo.
const jpeg = /\.jpe?g$/i.test(out);
await page.screenshot({ path: out, fullPage: !!opt.full, ...(jpeg ? { type: 'jpeg', quality: 82 } : {}) });
await browser.close();

console.log('wrote ' + out);
if (problems.length) {
  console.log('PROBLEMS (' + problems.length + '):');
  for (const p of [...new Set(problems)].slice(0, 20)) console.log('  ' + p);
  process.exit(1);
}
console.log('no page errors');
