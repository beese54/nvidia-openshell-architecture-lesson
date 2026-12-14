#!/usr/bin/env node
// Drive every lesson the way a reader would: real clicks, real key presses, real hover.
// Nothing here calls a function inside the page. Starts its own server, so nothing else needs
// to be running.
//
//   node tools/selftest.mjs            all lessons in guide/lessons/index.json
//   node tools/selftest.mjs osi-model  one lesson
//
//   SELFTEST_PARTS=setup,hover,kit,pictures   run only these groups of checks (the others are
//   basics, marks, sideways, storyboard, upkeep, weakmap and reader); for a machine short of memory
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolve as resolveRules, diff as diffRules, rankChecklist, FIRST_CHECKS } from '../guide/src/rules.js';
import { shortName } from '../guide/src/planmap.js';
import { policyPath } from '../guide/src/kit.js';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const port = Number(process.env.SELFTEST_PORT) || 5179; // another port lets two runs go at once
const base = `http://127.0.0.1:${port}/guide/`;
const only = process.argv[2];
const PARTS = process.env.SELFTEST_PARTS ? new Set(process.env.SELFTEST_PARTS.split(',').map((x) => x.trim())) : null;
const part = (name) => !PARTS || PARTS.has(name);

const server = spawn(process.execPath, [resolve(root, 'tools/serve.mjs'), String(port)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 700));

let failures = 0;
let passes = 0;
function check(name, ok, detail = '') {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? '  ok  ' : '  FAIL'}  ${name}${ok || !detail ? '' : '  -> ' + detail}`);
}

const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--hide-scrollbars'],
});

async function open(url, { mobile = false, reduced = false, noFonts = false } = {}) {
  const context = await browser.newContext({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    hasTouch: mobile,
    isMobile: mobile,
    reducedMotion: reduced ? 'reduce' : 'no-preference',
  });
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/^Failed to load resource/.test(m.text())) problems.push('console: ' + m.text());
  });
  page.on('response', (r) => {
    if (r.status() >= 400 && !/favicon\.ico$/.test(r.url())) problems.push(`http ${r.status()} ${r.url()}`);
  });
  // Offline: the web fonts never arrive. The page must still work in its fallback fonts.
  if (noFonts) await context.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForSelector('html.is-ready', { timeout: 15000 });
  await page.waitForTimeout(600);
  return { page, context, problems };
}

const inView = (page, sel) =>
  page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) return false;
    const r = el.getBoundingClientRect();
    return r.top < innerHeight * 0.6 && r.bottom > innerHeight * 0.3;
  }, sel);

const settle = (page) => page.waitForTimeout(900);

async function testLesson(id) {
  const lesson = JSON.parse(await readFile(resolve(root, `guide/lessons/${id}.json`), 'utf8'));
  // Sections that are held back are not on the page.
  const heldBack = lesson.sections.filter((s) => s.hold).length;
  lesson.sections = lesson.sections.filter((s) => !s.hold);
  const url = `${base}?lesson=${id}`;
  console.log(`\n${id}`);
  if (PARTS) console.log(`  (only: ${[...PARTS].join(', ')})`);
  if (part('basics')) await testBasics(id, lesson, url, heldBack);
  if (part('marks')) await testMarks(id, lesson, url);
  if (part('sideways')) await testNoSideways(id, lesson, url);
  if (part('storyboard') && lesson.sections.some((x) => x.type === 'journey' && x.fork)) await testStoryboard(id, lesson, url);
  if (part('setup') && lesson.sections.some((x) => x.type === 'situation')) await testSetup(id, lesson, url);
  if (part('hover') && lesson.sections.some((x) => x.type === 'situation')) await testSetupHover(id, lesson, url);
  if (part('kit') && lesson.sections.some((x) => x.type === 'plan')) await testKit(id, lesson, url);
  if (part('pictures') && lesson.meta.pictures) await testPictures(id, lesson, url);
  if (part('upkeep') && lesson.sections.some((x) => ['threatMap', 'loop', 'further'].includes(x.type))) await testUpkeep(id, lesson, url);
  if (part('weakmap') && lesson.sections.some((x) => x.type === 'weakMap')) await testWeakMap(id, lesson, url);
  if (part('reader') && lesson.sections.some((x) => x.type === 'situation') && lesson.sections.some((x) => x.type === 'report')) await testReader(id, lesson, url);
}

// ---------- the page as a whole: hero, rail, notes, sections, a phone, reduced motion, offline ----------
async function testBasics(id, lesson, url, heldBack) {
  const sectionIndex = (type) => lesson.sections.findIndex((s) => s.type === type) + 1;

  // ---------- desktop ----------
  let { page, context, problems } = await open(url);

  check('title is the lesson title', (await page.textContent('h1'))?.trim() === lesson.meta.title);
  const heroShapes = await page.locator('.hero-object svg :is(path, polygon, line, circle)').count();
  check('hero object is drawn (an SVG with real shapes)', heroShapes > lesson.parts.length * 4, `${heroShapes} shapes`);
  const heroText = (await page.locator('.hero-object').textContent()) || '';
  check('hero object names every part in real text', lesson.parts.every((p) => heroText.includes(p.name)), heroText.slice(0, 80));
  const frameA = await page.locator('.hero-object svg').first().innerHTML();
  await page.waitForTimeout(700);
  const frameB = await page.locator('.hero-object svg').first().innerHTML();
  check('hero object is moving', frameA !== frameB);
  check('rail lists every section', (await page.locator('.rail a').count()) === lesson.sections.length);
  if (heldBack) check(`${heldBack} held-back sections are not on the page`, (await page.locator('.sec').count()) === lesson.sections.length, String(await page.locator('.sec').count()));
  if (lesson.shape === 'chain') {
    const faces = await page.locator('.hero-object .plates-plate').evaluateAll((els) => els.map((g) => !!g.querySelector('.plates-pict > *, .plates-num')));
    check('chain hero: every plate carries a drawing or its number', faces.length === lesson.parts.length && faces.every(Boolean), JSON.stringify(faces));
    check('chain hero: what travels is drawn as an object', (await page.locator('.hero-object .plates-baton line').count()) >= 2);
    check('chain hero: one label for each part, and no second set', (await page.locator('.hero-object .plates-lab').count()) === lesson.parts.length && (await page.locator('.hero-object .plates-fact').count()) === 0);
  }

  await page.click('.hero-cta');
  await settle(page);
  check('"Start the lesson" moves to section 2', await inView(page, '#s2'));
  check('rail marks section 2 as current', (await page.getAttribute('.rail a.is-now', 'data-i')) === '1');
  check('reading focus: section 2 is the one at full strength', (await page.locator('.sec.is-current').count()) === 1 && (await page.getAttribute('.sec.is-current', 'id')) === 's2');
  const fadedSection = await page.evaluate(() => Number(getComputedStyle(document.querySelector('#s1 .sec-inner')).opacity));
  check('reading focus: the section just read is faded, not hidden', fadedSection > 0.15 && fadedSection < 0.6, String(fadedSection));

  // Hover note on a glossary term: mouse, keyboard, pin, Esc
  const term = page.locator('.sec-bigpicture .term').first();
  if (await term.count()) {
    await term.scrollIntoViewIfNeeded();
    await term.hover();
    await page.waitForTimeout(200);
    const key = await term.getAttribute('data-term');
    // the note's own words, without the source marks drawn after its sentences
    const noteText = await page.evaluate(() => {
      const c = document.querySelector('.note .note-text').cloneNode(true);
      c.querySelectorAll('.src').forEach((m) => m.remove());
      return c.textContent.replace(/[\s\u2060]+/g, ' ').trim();
    });
    const meant = lesson.glossary[key].replace(/\s*\{\{[^}]*\}\}/g, '').replace(/\s+/g, ' ').trim();
    check('hovering a term shows its plain-words note', (await page.isVisible('.note')) && noteText === meant, noteText);
    await page.mouse.move(5, 300);
    await page.waitForTimeout(200);
    check('the note goes when the pointer leaves', !(await page.isVisible('.note')));
    await term.click();
    await page.waitForTimeout(150);
    await page.mouse.move(5, 300);
    await page.waitForTimeout(200);
    check('clicking a term pins the note open', await page.isVisible('.note'));
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
    check('Esc closes the note', !(await page.isVisible('.note')));
    await term.focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await page.waitForTimeout(200);
    check('keyboard focus on a term shows the note', await page.isVisible('.note'));
    await page.keyboard.press('Escape');
  } else check('big picture has at least one glossary term', false);

  // Mnemonic
  const mn = `#s${sectionIndex('mnemonic')}`;
  await page.locator(mn).scrollIntoViewIfNeeded();
  check('one mnemonic card per part', (await page.locator(`${mn} .mn-card`).count()) === lesson.parts.length);
  if (!lesson.mnemonic.scene) check('every mnemonic card has a picture', (await page.locator(`${mn} .mn-card .pic svg`).count()) === lesson.parts.length);
  const ids = await page.evaluate(() => {
    const all = [...document.querySelectorAll('[id]')].map((e) => e.id);
    const clips = [...document.querySelectorAll('[clip-path]')].map((e) => (e.getAttribute('clip-path').match(/#([^)"']+)/) || [])[1]).filter(Boolean);
    return { twice: [...new Set(all.filter((x, i) => all.indexOf(x) !== i))].slice(0, 4), lost: clips.filter((c) => !document.getElementById(c)).slice(0, 4) };
  });
  check('no id is used twice, and every clip a drawing asks for is there', ids.twice.length === 0 && ids.lost.length === 0, JSON.stringify(ids));
  if (lesson.mnemonic.jobs) {
    const jobs = lesson.mnemonic.jobs.words;
    const got = await page.evaluate((s) => ({
      phrase: [...document.querySelectorAll(`${s} .mn-ph-jobs .mn-w`)].map((e) => e.textContent.trim()),
      verbs: [...document.querySelectorAll(`${s} .mn-job-verb`)].map((e) => e.textContent.trim()),
    }), mn);
    check('second phrase: its words are shown in order, and each card names its verb', got.phrase.join(' ') === jobs.map((j) => j.word).join(' ') && got.verbs.join(' ') === jobs.map((j) => j.verb).join(' '), JSON.stringify(got));
  }
  await page.click(`${mn} .mn-test`);
  await page.waitForTimeout(500);
  const hiddenWhenTesting = await page.evaluate((s) => [...document.querySelectorAll(`${s} .mn-for`)].every((e) => getComputedStyle(e).visibility === 'hidden' || Number(getComputedStyle(e).opacity) === 0), mn);
  check('"Test me" hides what each word stands for', hiddenWhenTesting);
  await page.locator(`${mn} .mn-card`).nth(2).click();
  await page.waitForTimeout(500);
  const shownAfterPress = await page.evaluate((s) => {
    const e = document.querySelectorAll(`${s} .mn-for`)[2];
    return getComputedStyle(e).visibility !== 'hidden' && Number(getComputedStyle(e).opacity) > 0.9;
  }, mn);
  check('pressing a card reveals its part', shownAfterPress);
  await page.click(`${mn} .mn-test`);
  await page.locator(`${mn} .mn-card`).nth(1).hover();
  await page.waitForTimeout(500);
  const mnFocus = await page.evaluate((s) => {
    const items = [...document.querySelectorAll(`${s} .mn-item`)];
    const strength = (i) => Number(getComputedStyle(items[i].querySelector('.mn-card')).opacity);
    return { read: items.filter((i) => i.classList.contains('is-read')).length, which: items.findIndex((i) => i.classList.contains('is-read')), other: strength(0), own: strength(1) };
  }, mn);
  check('reading focus: the card under the pointer is at full strength, the others pale', mnFocus.read === 1 && mnFocus.which === 1 && mnFocus.own > 0.95 && mnFocus.other < 0.6, JSON.stringify(mnFocus));

  // The mnemonic scene (only in lessons that have one)
  if (lesson.mnemonic.scene) {
    const groups = lesson.mnemonic.scene.groups;
    const want = groups.reduce((n, g) => n + (g.items || []).length, 0);
    await page.mouse.move(2, 2);
    await page.locator(`${mn} .sc-stage`).scrollIntoViewIfNeeded();
    await page.waitForTimeout(600);
    const scene = await page.evaluate(async (sel) => {
      const root = document.querySelector(sel);
      const hrefs = [...root.querySelectorAll('.sc-svg image')].map((im) => im.getAttribute('href'));
      const loaded = await Promise.all([...new Set(hrefs)].map((src) => new Promise((done) => {
        const im = new Image();
        im.onload = () => done(im.naturalWidth > 0);
        im.onerror = () => done(false);
        im.src = src;
      })));
      const first = root.querySelector('.sc-item');
      const before = first.getAttribute('transform');
      await new Promise((r) => setTimeout(r, 400));
      return {
        groups: root.querySelectorAll('.sc-g').length,
        tags: root.querySelectorAll('button.sc-tag').length,
        items: root.querySelectorAll('.sc-item').length,
        loaded: loaded.every(Boolean),
        moved: before !== first.getAttribute('transform'),
        picsHidden: [...root.querySelectorAll('.mn-pic')].every((p) => getComputedStyle(p).display === 'none'),
        named: (root.querySelector('.sc-svg').getAttribute('aria-label') || '').length > 20,
      };
    }, mn);
    check('scene: one group and one label per word', scene.groups === groups.length && scene.tags === groups.length, JSON.stringify(scene));
    check('scene: every loose part is placed and every picture loads', scene.items === want && scene.loaded, JSON.stringify(scene));
    check('scene: it has a description for screen readers', scene.named);
    check('scene: it moves', scene.moved);
    check('scene: the cards under it carry no second picture', scene.picsHidden);
    if (lesson.mnemonic.jobs) {
      await page.locator(`${mn} .mn-ph-jobs .mn-w`).nth(3).hover();
      await page.waitForTimeout(450);
      const j = await page.evaluate((s) => ({
        group: [...document.querySelectorAll(`${s} .sc-g`)].findIndex((g) => g.classList.contains('is-read')),
        both: document.querySelectorAll(`${s} .mn-w.is-read`).length,
        cap: document.querySelector(`${s} .sc-cap`).textContent.replace(/\s+/g, ' '),
      }), mn);
      check('second phrase: pointing at one of its words chooses the same part of the scene', j.group === 3 && j.both === 2 && j.cap.includes(lesson.mnemonic.jobs.words[3].verb), JSON.stringify(j));
      await page.mouse.move(2, 2);
      await page.waitForTimeout(300);
    }
    const focusOf = () => page.evaluate((sel) => {
      const root = document.querySelector(sel);
      const idx = (q) => [...root.querySelectorAll(q)].findIndex((e) => e.classList.contains('is-read'));
      const gs = [...root.querySelectorAll('.sc-g')];
      return {
        group: idx('.sc-g'), card: idx('.mn-item'), word: idx('.mn-w'), tag: idx('.sc-tag'),
        wash: Number(getComputedStyle(root.querySelector('.sc-wash')).opacity),
        others: Math.max(...gs.filter((g) => !g.classList.contains('is-read')).map((g) => Number(getComputedStyle(g).opacity))),
        cap: root.querySelector('.sc-cap').textContent.replace(/\s+/g, ' ').trim(),
        playing: root.querySelector('.sc-play').getAttribute('aria-pressed'),
      };
    }, mn);
    await page.locator(`${mn} .sc-tag`).nth(2).hover();
    await page.waitForTimeout(550);
    const f = await focusOf();
    check('scene: pointing at a word brings its part forward and fades the rest', f.group === 2 && f.card === 2 && f.word === 2 && f.wash > 0.5 && f.others < 0.4, JSON.stringify(f));
    check('scene: the caption names the part for that word', f.cap.includes(lesson.parts[2].name), f.cap);
    await page.locator(`${mn} .mn-card`).nth(4).hover();
    await page.waitForTimeout(300);
    check('scene: pointing at a card moves the focus in the picture', (await focusOf()).group === 4);
    await page.mouse.move(2, 2);
    await page.waitForTimeout(300);
    await page.locator(`${mn} .sc-tag`).nth(1).focus();
    await page.waitForTimeout(300);
    check('scene: keyboard focus on a label chooses its word', (await focusOf()).group === 1);
    await page.locator(`${mn} .sc-play`).click();
    await page.waitForTimeout(500);
    const p0 = await focusOf();
    await page.waitForTimeout(3300);
    const p1 = await focusOf();
    check('scene: "Play the story" steps through the words in order', p0.playing === 'true' && p0.group === 0 && p1.group === 1, JSON.stringify([p0.group, p1.group]));
    await page.locator(`${mn} .sc-play`).click();
    await page.waitForTimeout(300);
    const p2 = await focusOf();
    check('scene: "Stop" gives the whole picture back', p2.playing === 'false' && p2.group === -1 && p2.wash < 0.05, JSON.stringify(p2));
    // Whatever the window, "Play the story" must show the phrase, the picture and the caption
    // together. Tried at the sizes of small and large laptop windows.
    for (const [vw, vh] of [[1440, 900], [1366, 650], [1280, 580], [1024, 700], [1920, 1040]]) {
      await page.setViewportSize({ width: vw, height: vh });
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(250);
      await page.locator(`${mn} .sc-play`).scrollIntoViewIfNeeded();
      await page.locator(`${mn} .sc-play`).click();
      await page.waitForTimeout(1500);
      const fit = await page.evaluate((sel) => {
        const bar = document.querySelector('.bar').getBoundingClientRect().bottom;
        const top = document.querySelector(`${sel} .mn-phrases`).getBoundingClientRect().top;
        const cap = document.querySelector(`${sel} .sc-cap`).getBoundingClientRect();
        const st = document.querySelector(`${sel} .sc-stage`).getBoundingClientRect();
        return { top: Math.round(top - bar), under: Math.round(innerHeight - cap.bottom), stage: [Math.round(st.width), Math.round(st.height)], wide: st.left >= -1 && st.right <= innerWidth + 1 };
      }, mn);
      check(`scene: phrase, picture and caption are all in a ${vw} x ${vh} window while the story plays`, fit.top >= 0 && fit.under >= 0 && fit.wide && fit.stage[1] >= 170, JSON.stringify(fit));
      const going = await page.evaluate((sel) => document.querySelector(`${sel} .sc-play`).getAttribute('aria-pressed') === 'true' && document.querySelector(`${sel} .sc-g`).classList.contains('is-read'), mn);
      check(`scene: the story keeps playing at ${vw} x ${vh} when the page scrolls under a still pointer`, going);
      await page.locator(`${mn} .sc-play`).click();
      await page.waitForTimeout(200);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(300);
  }

  // Explorer
  const ex = `#s${sectionIndex('explorer')}`;
  await page.locator(ex).scrollIntoViewIfNeeded();
  check('explorer panel is filled on load', ((await page.textContent(`${ex} .ex-name`)) || '').trim() === lesson.parts[0].name);
  const partButton = (i) => page.locator(`${ex} .ex-object button[data-part="${lesson.parts[i].id}"]`);
  check('explorer drawing has one real button per part', (await page.locator(`${ex} .ex-object button[data-part]`).count()) === lesson.parts.length);
  await partButton(2).hover();
  await page.waitForTimeout(250);
  check('hovering part 3 shows part 3', ((await page.textContent(`${ex} .ex-name`)) || '').trim() === lesson.parts[2].name);
  const plateFocus = await page.evaluate((s) => {
    const ps = [...document.querySelectorAll(`${s} .plates-plate`)];
    return { inked: ps.filter((p) => p.classList.contains('is-active')).length, pale: ps.filter((p) => p.classList.contains('is-done') || p.classList.contains('is-todo')).length };
  }, ex);
  check('reading focus: one plate is inked and the rest are pale', plateFocus.inked === 1 && plateFocus.pale === lesson.parts.length - 1, JSON.stringify(plateFocus));
  if (lesson.shape === 'chain') {
    await page.waitForTimeout(700);
    const off = await page.evaluate(
      ([s, id]) => {
        const b = document.querySelector(`${s} .ex-object button[data-part="${id}"]`).getBoundingClientRect();
        const panel = document.querySelector(`${s} .ex-panel`).getBoundingClientRect();
        const link = parseFloat(document.querySelector(`${s} .ex`).style.getPropertyValue('--link-x'));
        return Math.abs(b.left + b.width / 2 - (panel.left + link));
      },
      [ex, lesson.parts[2].id],
    );
    check('chain explorer: the card is joined to the chosen plate', off < 4, `${off.toFixed(1)} px off`);
  }
  check('the card opens short: the detail is closed', !(await page.isVisible(`${ex} .ex-detail`)));
  await page.click(`${ex} .ex-more`);
  await page.waitForTimeout(200);
  check('"More" opens the detail', (await page.isVisible(`${ex} .ex-detail`)) && (await page.getAttribute(`${ex} .ex-more`, 'aria-expanded')) === 'true');
  await page.click(`${ex} .ex-more`);
  await page.waitForTimeout(200);
  check('"Less" closes it again', !(await page.isVisible(`${ex} .ex-detail`)));
  await partButton(2).click();
  await page.keyboard.press(lesson.shape === 'stack' ? 'ArrowUp' : 'ArrowRight');
  await page.waitForTimeout(250);
  check('arrow key moves to part 4', ((await page.textContent(`${ex} .ex-name`)) || '').trim() === lesson.parts[3].name);
  await page.locator(`${ex} .ex-nav button`).first().click();
  await page.waitForTimeout(250);
  check('panel button moves back to part 3', ((await page.textContent(`${ex} .ex-name`)) || '').trim() === lesson.parts[2].name);

  // Journey: walk it with Next, then by pressing a step, then with the arrow keys
  const jIndex = sectionIndex('journey');
  // (a journey with a fork is a storyboard, walked by testStoryboard below)
  if (jIndex && !lesson.sections[jIndex - 1].fork) {
    const jr = `#s${jIndex}`;
    const steps = lesson.sections[jIndex - 1].steps;
    await page.locator(jr).scrollIntoViewIfNeeded();
    check('journey shows every step', (await page.locator(`${jr} .jr-step`).count()) === steps.length);
    let walked = true;
    for (let i = 1; i < steps.length; i++) {
      await page.click(`${jr} .jr-next`);
      await page.waitForTimeout(120);
      const now = await page.getAttribute(`${jr} .jr-step.is-now`, 'data-i');
      const title = ((await page.textContent(`${jr} .jr-title`)) || '').trim();
      if (now !== String(i) || title !== steps[i].title) walked = false;
    }
    check('Next walks through every step in order', walked);
    await page.locator(`${jr} .jr-step`).nth(1).click();
    await page.waitForTimeout(120);
    check('pressing step 2 goes to step 2', (await page.getAttribute(`${jr} .jr-step.is-now`, 'data-i')) === '1');
    check('the step after the current one is marked Next', ((await page.textContent(`${jr} .jr-step.is-next .jr-flag`)) || '') === 'Next');
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(120);
    check('right arrow moves on a step', (await page.getAttribute(`${jr} .jr-step.is-now`, 'data-i')) === '2');
    await page.keyboard.press('ArrowLeft');
    await page.waitForTimeout(120);
    check('left arrow moves back a step', (await page.getAttribute(`${jr} .jr-step.is-now`, 'data-i')) === '1');
    await page.locator(`${jr} .jr-step`).last().click();
    await page.click(`${jr} .jr-next`);
    await settle(page);
    check('Next on the last step carries on to the next section', await inView(page, `#s${jIndex + 1}`));
  }

  // Decoder
  const dIndex = sectionIndex('decoder');
  if (dIndex) {
    const items = lesson.sections[dIndex - 1].items;
    const want = items.reduce((n, it) => n + it.tokens.length, 0);
    const meanings = await page.locator(`#s${dIndex} .dc-tok span`).allTextContents();
    check('every command token is on screen with its meaning', meanings.length === want && meanings.every((m) => m.trim().length > 3));
  }

  // A line the machine shows (not one you type) has no Copy button
  const readItems = lesson.sections.filter((x) => x.type === 'decoder').flatMap((x) => x.items).filter((it) => it.reads).length;
  if (readItems) {
    const shown = await page.evaluate(() => [...document.querySelectorAll('.dc-cmd.is-read')].map((c) => !!c.closest('.dc-item').querySelector('.dc-copy')));
    check('a line the machine shows is taken apart without a Copy button', shown.length === readItems && shown.every((x) => !x), JSON.stringify(shown));
  }

  // Two places: one value in two places, stepped through one command at a time
  const TOUCH = { a: [true, false], b: [false, true], copy: [false, true], both: [true, true], restart: [false, true], none: [false, false] };
  for (let n = 0; n < lesson.sections.length; n++) {
    const sec = lesson.sections[n];
    if (sec.type !== 'twoPlaces') continue;
    const tp = `#s${n + 1} .tp`;
    const name = `two places (${sec.label || sec.title})`;
    await page.locator(tp).scrollIntoViewIfNeeded();
    const state = () =>
      page.evaluate((sel) => {
        const el = document.querySelector(sel);
        return {
          now: el.querySelector('.tp-step.is-now')?.dataset.i,
          title: el.querySelector('.jr-title').textContent.trim(),
          values: [...el.querySelectorAll('.tp-value')].map((v) => v.textContent.trim()),
          touched: [...el.querySelectorAll('.tp-place')].map((p) => p.classList.contains('is-touched')),
          live: el.querySelector('.tp-link').classList.contains('is-live'),
          shown: el.querySelector('.tp-shown').textContent.trim(),
          tokens: el.querySelectorAll('.tp-type .dc-tok span').length,
          nothing: !!el.querySelector('.tp-nothing'),
        };
      }, tp);
    const matches = (st, i) => {
      const step = sec.steps[i];
      const want = step.values.map((v, k) => v || sec.places[k].emptyText || 'nothing here');
      return (
        st.now === String(i) &&
        st.title === step.title &&
        st.values.join('|') === want.join('|') &&
        st.touched.join() === TOUCH[step.act].join() &&
        st.live === (step.act === 'copy' || step.act === 'both' || step.act === 'restart') &&
        st.shown === step.shown &&
        (step.tokens ? st.tokens === step.tokens.length : st.nothing)
      );
    };
    check(`${name}: every step is listed`, (await page.locator(`${tp} .tp-step`).count()) === sec.steps.length);
    let first = await state();
    check(`${name}: opens on step 1 with both places filled in`, matches(first, 0), JSON.stringify(first));
    let ok = true;
    let bad = '';
    for (let i = 1; i < sec.steps.length; i++) {
      await page.click(`${tp} .tp-next`);
      await page.waitForTimeout(140);
      const st = await state();
      if (!matches(st, i)) {
        ok = false;
        bad = bad || `step ${i + 1}: ${JSON.stringify(st)}`;
      }
    }
    check(`${name}: Next shows the right values, the place written and the read-out at every step`, ok, bad);
    await page.locator(`${tp} .tp-step`).nth(1).click();
    await page.waitForTimeout(140);
    check(`${name}: pressing step 2 goes to step 2`, (await state()).now === '1');
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(140);
    check(`${name}: right arrow moves on a step`, (await state()).now === '2');
    await page.keyboard.press('ArrowLeft');
    await page.waitForTimeout(140);
    check(`${name}: left arrow moves back a step`, (await state()).now === '1');
    // The figure, the strip and the card change together, so they have to be in the window together.
    let turn = 0;
    for (const [w, hgt] of [[1440, 900], [1366, 650], [1280, 580]]) {
      await page.setViewportSize({ width: w, height: hgt });
      await page.waitForTimeout(250);
      await page.evaluate((sel) => document.querySelector(sel).closest('.sec').scrollIntoView({ block: 'start' }), tp);
      await page.waitForTimeout(250);
      await page.locator(`${tp} .tp-step`).nth((3 + turn++) % sec.steps.length).click();
      await page.waitForTimeout(1000);
      const fit = await page.evaluate((sel) => {
        const r = document.querySelector(sel).getBoundingClientRect();
        const bar = document.querySelector('.bar').getBoundingClientRect().bottom;
        return { over: Math.round(bar - r.top), under: Math.round(r.bottom - innerHeight) };
      }, tp);
      check(`${name}: figure, steps and card all in a ${w} x ${hgt} window after a step is pressed`, fit.over <= 0 && fit.under <= 0, JSON.stringify(fit));
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(250);
    await page.locator(`${tp} .tp-step`).last().click();
    await page.click(`${tp} .tp-next`);
    await settle(page);
    check(`${name}: Next on the last step carries on to the next section`, await inView(page, `#s${n + 2}`));
  }

  // Compare: two systems side by side, with a test mode for the second
  for (let n = 0; n < lesson.sections.length; n++) {
    const sec = lesson.sections[n];
    if (sec.type !== 'compare') continue;
    const cp = `#s${n + 1} .cp`;
    const differ = sec.rows.filter((r) => !r.same).length;
    await page.locator(cp).scrollIntoViewIfNeeded();
    check('compare: every row is listed, and rows that match are drawn once', (await page.locator(`${cp} .cp-row`).count()) === sec.rows.length && (await page.locator(`${cp} .cp-row.is-same`).count()) === sec.rows.length - differ);
    const hidden = () => page.evaluate((sel) => [...document.querySelectorAll(sel + ' .cp-b .cp-val')].filter((v) => getComputedStyle(v).visibility === 'hidden').length, cp);
    check('compare: every answer shows before the test', (await hidden()) === 0);
    await page.click(`${cp} .cp-test`);
    await page.waitForTimeout(150);
    check('compare: "Test me" hides the second side of every row that differs', (await hidden()) === differ, String(await hidden()));
    await page.locator(`${cp} .cp-ask`).first().click();
    await page.waitForTimeout(150);
    check('compare: pressing one row shows only that answer', (await hidden()) === differ - 1);
    await page.click(`${cp} .cp-test`);
    await page.waitForTimeout(150);
    check('compare: "Show the answers" brings them all back', (await hidden()) === 0 && (await page.locator(`${cp} .cp-ask:visible`).count()) === 0);
  }

  // Recall: nothing revealed until an answer is chosen
  const rIndex = sectionIndex('recall');
  const qs = lesson.sections[rIndex - 1].questions;
  const rc = `#s${rIndex}`;
  await page.locator(rc).scrollIntoViewIfNeeded();
  check('recall hides the answer before a choice is made', !(await page.isVisible(`${rc} .rc-reveal`)));
  const wrong = (qs[0].answer + 1) % qs[0].choices.length;
  await page.locator(`${rc} .rc-choice`).nth(wrong).click();
  await page.waitForTimeout(150);
  check('a wrong choice is told so, with the reason', ((await page.textContent(`${rc} .rc-verdict`)) || '').startsWith('Not quite') && ((await page.textContent(`${rc} .rc-why`)) || '').length > 20);
  for (let i = 1; i < qs.length; i++) {
    await page.click(`${rc} .rc-next`);
    await page.waitForTimeout(100);
    await page.locator(`${rc} .rc-choice`).nth(qs[i].answer).click();
    await page.waitForTimeout(100);
  }
  await page.click(`${rc} .rc-next`);
  await page.waitForTimeout(150);
  check('recall ends with the score', ((await page.textContent(`${rc} .rc-q`)) || '').startsWith(`${qs.length - 1} of ${qs.length}`));
  await page.click(`${rc} .rc-again`);
  await page.waitForTimeout(150);
  check('"Try again" starts from question 1', ((await page.textContent(`${rc} .rc-count`)) || '').trim() === `Question 1 of ${qs.length}`);

  // Rail click
  await page.locator('.rail a').nth(2).click();
  await settle(page);
  check('pressing a rail dot goes to that section', await inView(page, '#s3'));

  check('no sideways scroll at 1440', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  check('no page errors on desktop', problems.length === 0, problems.slice(0, 3).join(' | '));
  await context.close();

  // ---------- mobile ----------
  ({ page, context, problems } = await open(url, { mobile: true }));
  check('mobile: no sideways scroll at 390', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), await page.evaluate(() => `${document.documentElement.scrollWidth} > ${innerWidth}`));
  const clipped = await page.evaluate(() => {
    const out = [];
    for (const el of document.querySelectorAll('.sec h1, .sec h2, .sec h3, .sec p, .sec li, .sec button, .sec dd, .sec code')) {
      const r = el.getBoundingClientRect();
      if (r.width && (r.right > innerWidth + 2 || r.left < -2)) out.push(el.className || el.tagName);
    }
    return [...new Set(out)].slice(0, 5);
  });
  check('mobile: no text runs off the screen', clipped.length === 0, clipped.join(', '));
  const mterm = page.locator('.sec-bigpicture .term').first();
  await mterm.scrollIntoViewIfNeeded();
  await mterm.tap();
  await page.waitForTimeout(200);
  check('mobile: tapping a term shows its note', await page.isVisible('.note'));
  if (lesson.mnemonic.scene) {
    const group = () => page.evaluate(() => [...document.querySelectorAll('.sc-g')].findIndex((g) => g.classList.contains('is-read')));
    const tag = page.locator('.sc-tag').nth(3);
    await tag.scrollIntoViewIfNeeded();
    await tag.tap();
    await page.waitForTimeout(450);
    check('mobile: a tap on a word in the scene chooses it', (await group()) === 3);
    await tag.tap();
    await page.waitForTimeout(450);
    check('mobile: the same tap again lets go', (await group()) === -1);
    const big = await page.evaluate(() => [...document.querySelectorAll('.sc-tag')].every((t) => t.getBoundingClientRect().height >= 24));
    check('mobile: the scene labels are big enough to tap', big);
    await page.locator('.sc-play').tap();
    await page.waitForTimeout(1500);
    const mfit = await page.evaluate(() => {
      const bar = document.querySelector('.bar').getBoundingClientRect().bottom;
      return { top: Math.round(document.querySelector('.mn-phrases').getBoundingClientRect().top - bar), under: Math.round(innerHeight - document.querySelector('.sc-cap').getBoundingClientRect().bottom) };
    });
    check('mobile: phrase, picture and caption are all on screen while the story plays', mfit.top >= 0 && mfit.under >= 0, JSON.stringify(mfit));
    await page.locator('.sc-play').tap();
  }
  const mtp = lesson.sections.findIndex((x) => x.type === 'twoPlaces');
  if (mtp >= 0) {
    const chip = page.locator(`#s${mtp + 1} .tp-step`).nth(2);
    await chip.scrollIntoViewIfNeeded();
    await chip.tap();
    await page.waitForTimeout(300);
    check('mobile: tapping a step of the two places goes to it', ((await page.textContent(`#s${mtp + 1} .tp .jr-title`)) || '').trim() === lesson.sections[mtp].steps[2].title);
    const wide = await page.evaluate((sel) => [...document.querySelectorAll(sel + ' .tp-place, ' + sel + ' .tp-screen, ' + sel + ' .dc-tok')].every((e) => e.getBoundingClientRect().right <= innerWidth + 1), `#s${mtp + 1}`);
    check('mobile: the two places and the command stay inside the screen', wide);
  }
  check('mobile: no page errors', problems.length === 0, problems.slice(0, 3).join(' | '));
  await context.close();

  // ---------- reduced motion ----------
  ({ page, context, problems } = await open(url, { reduced: true }));
  check('reduced motion: hero object still drawn', (await page.locator('.hero-object svg :is(path, polygon, line, circle)').count()) > lesson.parts.length * 4);
  const stillA = await page.locator('.hero-object svg').first().innerHTML();
  await page.waitForTimeout(700);
  check('reduced motion: hero object holds still', stillA === (await page.locator('.hero-object svg').first().innerHTML()));
  await page.locator('#s2').scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  check('reduced motion: sections are visible without animation', await page.evaluate(() => Number(getComputedStyle(document.querySelector('#s2 .sec-content')).opacity) === 1));
  if (lesson.mnemonic.scene) {
    await page.locator('.sc-stage').scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    const still = await page.evaluate(async () => {
      const read = () => [...document.querySelectorAll('.sc-item, .sc-string')].map((e) => e.getAttribute('transform') || e.getAttribute('d')).join('|');
      const a = read();
      await new Promise((r) => setTimeout(r, 600));
      const lamps = [...document.querySelectorAll('.sc-lamp')].map((l) => Number(l.style.opacity));
      return { same: a === read(), strings: [...document.querySelectorAll('.sc-string')].every((p) => (p.getAttribute('d') || '').startsWith('M')), lamps };
    });
    check('reduced motion: the scene holds still, with its strings drawn', still.same && still.strings, JSON.stringify(still));
    await page.locator('.sc-tag').nth(2).focus();
    await page.waitForTimeout(100);
    check('reduced motion: the scene focus still works', await page.evaluate(() => document.querySelectorAll('.sc-g')[2].classList.contains('is-read')));
  }
  check('reduced motion: no page errors', problems.length === 0, problems.slice(0, 3).join(' | '));
  await context.close();

  // ---------- offline (no web fonts) ----------
  ({ page, context, problems } = await open(url, { noFonts: true }));
  check('offline: title, start button and hero still there', (await page.isVisible('h1')) && (await page.isVisible('.hero-cta')) && (await page.locator('.hero-object svg').count()) > 0);
  check('offline: no sideways scroll in fallback fonts', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  check('offline: no page errors', problems.length === 0, problems.slice(0, 3).join(' | '));
  await context.close();
}

// ---------- no section scrolls sideways ----------
// At the four sizes, with the detail off and on: the page is no wider than the window, and no
// section is wider than itself. A loop section is walked through every step, since each step
// shows its own reading. On a failure, the widest element that sticks out is named.
async function testNoSideways(id, lesson, url) {
  const loops = lesson.sections.map((x, i) => (x.type === 'loop' ? `#s${i + 1}` : null)).filter(Boolean);
  const measure = (page) =>
    page.evaluate(() => {
      const vw = document.documentElement.clientWidth;
      const name = (el) => el.tagName.toLowerCase() + (el.classList.length ? '.' + [...el.classList].join('.') : '');
      const bad = [];
      if (document.documentElement.scrollWidth > vw + 1) bad.push(`page ${document.documentElement.scrollWidth} > ${vw}`);
      for (const s of document.querySelectorAll('.sec')) {
        if (s.scrollWidth <= s.clientWidth + 1) continue;
        // the element that sticks out furthest, for the message
        let worst = null;
        for (const el of s.querySelectorAll('*')) {
          const r = el.getBoundingClientRect();
          if (r.width && r.right > vw + 1 && (!worst || r.right > worst.right)) worst = { el: name(el), right: Math.round(r.right) };
        }
        bad.push(`${s.id} (${s.dataset.type}) ${s.scrollWidth} > ${s.clientWidth}${worst ? `, ${worst.el} ends at ${worst.right}` : ''}`);
      }
      return bad;
    });
  for (const [w, hgt] of SIZES) {
    for (const detail of [false, true]) {
      const mobile = w < 700;
      const { page, context, problems } = await open(`${url}${detail ? '&detail=1' : ''}`, { mobile });
      if (!mobile) await page.setViewportSize({ width: w, height: hgt });
      await page.waitForTimeout(400);
      const bad = await measure(page);
      for (const L of loops) {
        const n = await page.locator(`${L} .lp-step`).count();
        for (let k = 1; k < n; k++) {
          await page.evaluate(({ L, k }) => document.querySelector(`${L} .lp-step[data-i="${k}"]`).click(), { L, k });
          await page.waitForTimeout(60);
          for (const b of await measure(page)) bad.push(`loop step ${k + 1}: ${b}`);
        }
      }
      check(`no sideways scroll ${w} x ${hgt}, detail ${detail ? 'on' : 'off'}: the page and every section fit the window${loops.length ? ', at every loop step' : ''}`, bad.length === 0 && problems.length === 0, [...new Set(bad)].slice(0, 3).join(' | ') || problems.slice(0, 2).join(' | '));
      await context.close();
    }
  }
}

// ---------- the threat map, the loop, and where this goes further ----------
// The second mark beside each verdict, written out here from the ten verdictWhen texts and kept
// apart from the page's own rule (src/shipped.js, used by src/sections/threatmap.js), so a change
// to either is caught. tools/check-threats.mjs keeps the same list and checks it without a browser.
const SHIP = { ASI01: 'shipped', ASI02: 'needs', ASI03: 'needs', ASI04: 'shipped', ASI05: 'needs', ASI06: 'none', ASI07: 'needs', ASI08: 'needs', ASI09: 'shipped', ASI10: 'needs' };
const SIZES = [[1440, 900], [1366, 650], [1280, 580], [390, 844]];

async function testUpkeep(id, lesson, url) {
  const ti = lesson.sections.findIndex((x) => x.type === 'threatMap');
  const li = lesson.sections.findIndex((x) => x.type === 'loop');
  const fi = lesson.sections.findIndex((x) => x.type === 'further');
  const T = `#s${ti + 1}`;
  const L = `#s${li + 1}`;
  const F = `#s${fi + 1}`;
  const tm = lesson.sections[ti];
  const threats = JSON.parse(await readFile(resolve(root, 'guide/lessons', tm.threats), 'utf8'));
  const file = tm.data ? JSON.parse(await readFile(resolve(root, 'guide/lessons', tm.data), 'utf8')) : null;
  const items = threats.items;
  const lp = lesson.sections[li];
  const busiest = { where: 'kubernetes', who: 'team', meets: 'strangers', reach: ['model-api', 'code-host', 'registry', 'internal'], model: 'local', audit: 'yes' };
  const addr = (a) => file.situation.questions.map((q) => `${q.id}=${[].concat(a[q.id]).join(',')}`).join('&');

  // What the figure says about the risk on show: which one, whether its line reaches the agent,
  // and whether it narrows only inside the layers that answer the risk.
  const ringState = (page) =>
    page.evaluate((T) => {
      const rib = document.querySelector(T + ' .rg-ribbon');
      const pts = (rib.getAttribute('points') || '').trim().split(/\s+/).map((p) => p.split(',').map(Number));
      const n = pts.length / 2;
      const [a, b] = [pts[n - 1], pts[n]];
      const box = document.querySelector(T + ' .rg-agent').getBBox();
      const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const inBox = (p, m) => p[0] >= box.x - m && p[0] <= box.x + box.width + m && p[1] >= box.y - m && p[1] <= box.y + box.height + m;
      const onEdge = inBox(mid, 1.5) && !(mid[0] > box.x + 3 && mid[0] < box.x + box.width - 3 && mid[1] > box.y + 3 && mid[1] < box.y + box.height - 3);
      return {
        risk: rib.dataset.risk,
        done: rib.dataset.done === 'true',
        reaches: onEdge,
        endWidth: Math.hypot(a[0] - b[0], a[1] - b[1]),
        widths: JSON.parse(rib.dataset.widths || '[]'),
        panel: document.querySelector(T + ' .tm-panel').dataset.risk,
        preview: document.querySelector(T + ' .tm-panel').classList.contains('is-preview'),
        ship: document.querySelector(T + ' .tm-ship')?.dataset.kind,
        shipText: document.querySelector(T + ' .tm-ship')?.textContent.trim(),
        pressed: [...document.querySelectorAll(T + ' .rg-mark[aria-pressed="true"]')].map((b) => b.dataset.risk),
        focus: document.activeElement?.dataset?.risk || null,
        owasp: document.querySelector(T + ' .tm-owasp q')?.textContent,
        owaspMark: !!document.querySelector(T + ' .tm-owasp .src'),
        level: document.querySelector(T + ' .tm-mine')?.dataset.level || null,
        none: !!document.querySelector(T + ' .tm-mine--none'),
        inc: !!document.querySelector(T + ' .tm-inc'),
        notStopped: /would not have stopped/i.test(document.querySelector(T + ' .tm-inc')?.textContent || ''),
      };
    }, T);
  const shown = (page, rid) => page.waitForFunction(({ T, rid }) => {
    const r = document.querySelector(T + ' .rg-ribbon');
    return r && r.dataset.risk === rid && r.dataset.done === 'true' && document.querySelector(T + ' .tm-panel').dataset.risk === rid;
  }, { T, rid }, { timeout: 4000 }).catch(() => {});

  // Text in the three sections: nothing overlaps, nothing is cut, the threat map's words are 14px or
  // more, in the body face and never pale grey.
  const measure = (page) =>
    page.evaluate(({ T, L, F }) => {
      const out = { overlap: [], cut: [], small: [], mono: [], pale: [], leaders: [], outside: [] };
      const R = (e) => e.getBoundingClientRect();
      const vis = (e) => e && e.offsetParent !== null && R(e).width > 0 && getComputedStyle(e).visibility !== 'hidden';
      const hit = (a, b, m = 1) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > m && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > m;
      const name = (e) => (e.className && e.className.baseVal === undefined ? e.className : e.tagName).toString().split(' ')[0] + ':' + (e.textContent || '').trim().slice(0, 18);
      const pairs = (els, tag) => {
        for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) if (hit(R(els[i]), R(els[j]))) out.overlap.push(`${tag} ${name(els[i])} / ${name(els[j])}`);
      };
      // the ring
      const fig = document.querySelector(T + ' .rg-fig');
      const fr = R(fig);
      const keys = [...document.querySelectorAll(T + ' .rg-key')].filter(vis);
      // a risk is its round number and its name: measured as drawn, not as the button around them
      const marks = [...document.querySelectorAll(T + ' .rg-mark .rg-n, ' + T + ' .rg-mark .rg-t')].filter(vis);
      pairs(keys, 'legend');
      // two round numbers are measured as circles; a name against anything as a box
      const round = (e) => e.classList.contains('rg-n');
      const apart = (a, b) => {
        const [p, q] = [R(a), R(b)];
        if (!round(a) || !round(b)) return !hit(p, q);
        return Math.hypot(p.left + p.width / 2 - q.left - q.width / 2, p.top + p.height / 2 - q.top - q.height / 2) >= (p.width + q.width) / 2 + 2;
      };
      for (let i = 0; i < marks.length; i++) for (let j = i + 1; j < marks.length; j++) if (marks[i].parentElement !== marks[j].parentElement && !apart(marks[i], marks[j])) out.overlap.push(`marks ${name(marks[i])} / ${name(marks[j])}`);
      for (const k of keys) for (const m of marks) if (hit(R(k), R(m))) out.overlap.push(`legend/mark ${name(k)} / ${name(m)}`);
      for (const e of [...keys, ...marks]) {
        const r = R(e);
        if (r.left < fr.left - 1 || r.right > fr.right + 1) out.outside.push(name(e));
        if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible') out.cut.push(name(e));
      }
      // no leader runs through a risk's mark or another layer's name
      const svg = document.querySelector(T + ' .rg-svg');
      const sr = R(svg);
      for (const ln of document.querySelectorAll(T + ' .rg-lead')) {
        const len = ln.getTotalLength();
        const own = document.querySelector(`${T} .rg-key[data-part="${ln.dataset.part}"]`);
        for (let d = 2; d < len; d += 3) {
          const p = ln.getPointAtLength(d);
          const x = sr.left + p.x;
          const y = sr.top + p.y;
          const bad = [...marks, ...keys.filter((k) => k !== own)].find((e) => { const r = R(e); return x > r.left + 1 && x < r.right - 1 && y > r.top + 1 && y < r.bottom - 1; });
          if (bad) {
            out.leaders.push(ln.dataset.part + ' through ' + name(bad));
            break;
          }
        }
      }
      // every word of the threat map: 14px or more, not monospaced, not pale
      const muted = getComputedStyle(document.documentElement).getPropertyValue('--muted').trim();
      const probe = document.createElement('span');
      probe.style.color = muted;
      document.body.appendChild(probe);
      const pale = getComputedStyle(probe).color;
      probe.remove();
      for (const e of document.querySelectorAll(`${T} .tm-grid *, ${T} .tm-grid`)) {
        if (!vis(e) || ![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
        if (e.closest('.figtag, .src, .ours-mark, .d2')) continue;
        const cs = getComputedStyle(e);
        if (parseFloat(cs.fontSize) < 14) out.small.push(name(e) + ' ' + cs.fontSize);
        if (/mono/i.test(cs.fontFamily)) out.mono.push(name(e));
        if (cs.color === pale) out.pale.push(name(e));
      }
      // panels, steps and rows: no line of text runs out of its box, and the parts of a box stand apart
      const boxes = [T + ' .tm-panel', L + ' .lp-read', L + ' .lp-zone', L + ' .lp-rule', L + ' .lp-step', F + ' .fu-row'];
      for (const sel of boxes) {
        for (const b of document.querySelectorAll(sel)) {
          if (!vis(b)) continue;
          const br = R(b);
          for (const t of b.querySelectorAll('p, li, h3, h4, dd, dt, span, b, q, button')) {
            if (!vis(t) || getComputedStyle(t).position === 'absolute') continue;
            const r = R(t);
            if (r.right > br.right + 1.5 || r.left < br.left - 1.5) out.cut.push(sel.split(' ').pop() + ' ' + name(t));
          }
        }
      }
      for (const sel of [T + ' .tm-panel', L + ' .lp-read', L + ' .lp-map', L + ' .lp-rules', F + ' .fu-rows']) {
        const box = document.querySelector(sel);
        if (vis(box)) pairs([...box.children].filter(vis), sel.split(' ').pop());
      }
      for (const row of document.querySelectorAll(F + ' .fu-row')) pairs([...row.children].filter(vis), 'further row');
      // the loop's two arcs and their names stand clear of the steps and of each other
      const arcW = [...document.querySelectorAll(L + ' .lp-arc-w')].filter(vis);
      pairs(arcW, 'arc names');
      for (const a of arcW) {
        for (const s of document.querySelectorAll(L + ' .lp-step')) if (hit(R(a), R(s))) out.overlap.push('arc name/step ' + name(a));
        const tb = R(document.querySelector(L + ' .lp-trackbox'));
        if (R(a).right > tb.right + 1 || R(a).bottom > tb.bottom + 1) out.cut.push('arc name ' + name(a));
      }
      return out;
    }, { T, L, F });
  const clean = (m) => !m.overlap.length && !m.cut.length && !m.outside.length && !m.leaders.length;
  const show = (m) => JSON.stringify([m.overlap.slice(0, 3), m.cut.slice(0, 3), m.outside.slice(0, 3), m.leaders.slice(0, 3)]);

  for (const [w, hgt] of SIZES) {
    const mobile = w < 700;
    const tag = `${w} x ${hgt}`;
    const { page, context, problems } = await open(url, { mobile });
    if (!mobile) await page.setViewportSize({ width: w, height: hgt });
    await page.waitForTimeout(300);

    // ----- the threat map: every risk by keyboard, the line, the second mark
    await page.evaluate((sel) => document.querySelector(sel).scrollIntoView({ block: 'start' }), `${T} .tm-grid`);
    await page.waitForTimeout(500);
    const first = page.locator(`${T} .rg-mark`).first();
    if (mobile) await first.tap();
    else await first.click();
    await shown(page, items[0].id);
    const seen = [];
    for (let k = 0; k < items.length; k++) {
      if (k) {
        await page.keyboard.press('ArrowRight');
        await shown(page, items[k].id);
      }
      const s = await ringState(page);
      const x = items[k];
      const steps = s.widths.map(([part, a, b]) => ({ part, narrows: b < a - 0.01 }));
      const narrowsRight = steps.length === lesson.parts.length && steps.every((st) => st.narrows === (x.layers || []).includes(st.part));
      seen.push({ id: x.id, ok: s.focus === x.id && s.pressed.join() === x.id && s.panel === x.id, reaches: s.reaches && s.endWidth >= 2, narrowsRight, ship: s.ship, owasp: s.owasp === x.title && s.owaspMark, inc: !x.incident || (s.inc && s.notStopped) });
    }
    check(`threat map ${tag}: every one of the ${items.length} risks is picked with the arrow keys, and the focus moves with it`, seen.every((x) => x.ok), JSON.stringify(seen.filter((x) => !x.ok).map((x) => x.id)));
    check(`threat map ${tag}: for every risk the line reaches the agent`, seen.every((x) => x.reaches), JSON.stringify(seen.filter((x) => !x.reaches).map((x) => x.id)));
    check(`threat map ${tag}: for every risk the line narrows inside the layers that answer it, and nowhere else`, seen.every((x) => x.narrowsRight), JSON.stringify(seen.filter((x) => !x.narrowsRight).map((x) => x.id)));
    check(`threat map ${tag}: the second mark ("works as shipped" or "needs you to switch something on") is right for all ${items.length}`, seen.every((x) => x.ship === SHIP[x.id]), JSON.stringify(seen.map((x) => `${x.id}:${x.ship}`)));
    check(`threat map ${tag}: OWASP's own title is quoted with its source mark, and every incident says what a sandbox would not have stopped`, seen.every((x) => x.owasp && x.inc), JSON.stringify(seen.filter((x) => !x.owasp || !x.inc).map((x) => x.id)));
    await page.keyboard.press('Home');
    await shown(page, items[0].id);
    check(`threat map ${tag}: Home goes back to the first risk`, (await ringState(page)).panel === items[0].id);

    // pointer: hover previews (a mouse), a click or a tap commits
    const pick = items[3].id;
    const other = items[6].id;
    if (!mobile) {
      await page.locator(`${T} .rg-mark[data-risk="${other}"]`).hover();
      await shown(page, other);
      const hv = await ringState(page);
      check(`threat map ${tag}: pointing at a risk previews it without picking it`, hv.panel === other && hv.preview && hv.pressed.join() === items[0].id, JSON.stringify([hv.panel, hv.preview, hv.pressed]));
      await page.mouse.move(2, Math.round(hgt / 2));
      await shown(page, items[0].id);
      check(`threat map ${tag}: moving the pointer away shows the picked risk again`, (await ringState(page)).panel === items[0].id);
      await page.locator(`${T} .rg-mark[data-risk="${pick}"]`).click();
    } else await page.locator(`${T} .rg-mark[data-risk="${pick}"]`).tap();
    await shown(page, pick);
    const cl = await ringState(page);
    check(`threat map ${tag}: ${mobile ? 'a tap' : 'a click'} picks a risk`, cl.panel === pick && cl.pressed.join() === pick && !cl.preview, JSON.stringify([cl.panel, cl.pressed]));
    check(`threat map ${tag}: before any answer, the panel points to the questions instead of a level`, cl.none && !cl.level);
    check(`threat map ${tag}: the mapping is said once to be ours, not NVIDIA's or OWASP's`, await page.evaluate((T) => { const t = document.querySelector(T + ' .tm-ours')?.innerText || ''; return /ours, not NVIDIA's and not OWASP's/.test(t) && document.querySelectorAll(T + ' .tm-ours').length === 1; }, T));

    // the figure stays on screen while the words scroll
    await page.evaluate((sel) => { const p = document.querySelector(sel); scrollBy(0, p.getBoundingClientRect().top + p.offsetHeight * 0.55 - innerHeight * 0.5); }, `${T} .tm-panel`);
    await page.waitForTimeout(400);
    const pin = await page.evaluate((T) => {
      const bar = document.querySelector('.bar').getBoundingClientRect().bottom;
      const f = document.querySelector(T + ' .tm-fig').getBoundingClientRect();
      const p = document.querySelector(T + ' .tm-panel').getBoundingClientRect();
      return { top: Math.round(f.top - bar), under: Math.round(innerHeight - f.bottom), panelTop: Math.round(p.top), h: Math.round(f.height) };
    }, T);
    check(`threat map ${tag}: the figure stays whole on screen while the risk's words scroll`, pin.top >= -1 && pin.under >= -1 && pin.panelTop < 0, JSON.stringify(pin));
    if (mobile) check(`threat map ${tag}: on a phone the pinned figure leaves at least half the screen for the words`, pin.h <= hgt * 0.5, JSON.stringify(pin));

    // nothing overlaps or is cut, at both depths
    await page.evaluate((sel) => document.querySelector(sel).scrollIntoView({ block: 'start' }), `${T} .tm-grid`);
    await page.waitForTimeout(300);
    let m = await measure(page);
    check(`threat map ${tag}: the legend, the leaders and the risks stand clear of each other, and no text is cut`, clean(m), show(m));
    check(`threat map ${tag}: every word in the figure and the panel is 14px or more, in the body face, and not pale grey`, !m.small.length && !m.mono.length && !m.pale.length, JSON.stringify([m.small.slice(0, 3), m.mono.slice(0, 3), m.pale.slice(0, 3)]));

    // ----- the loop: forward and back, by button, key and tap or click
    await page.evaluate((sel) => document.querySelector(sel).scrollIntoView({ block: 'start' }), `${L} .lp-fig`);
    await page.waitForTimeout(400);
    const loopState = () => page.evaluate((L) => ({
      step: document.querySelector(L + ' .lp-step[aria-selected="true"]')?.dataset.step,
      count: document.querySelector(L + ' .lp-count')?.textContent,
      card: document.querySelector(L + ' .lp-card').hidden ? 'none' : document.querySelector(L + ' .lp-card').closest('.lp-zone')?.dataset.where,
      cardSays: document.querySelector(L + ' .lp-card-none')?.textContent || '',
      gate: document.querySelector(L + ' .lp-gate').dataset.state,
      backup: document.querySelector(L + ' .lp-backup').dataset.state,
      rulesShown: [...document.querySelectorAll(L + ' .lp-rule')].filter((r) => r.offsetParent && r.getBoundingClientRect().height > 0).length,
      ruleNow: document.querySelector(L + ' .lp-rule.is-now')?.dataset.rule || null,
      ours: document.querySelectorAll(L + ' .lp-read .ours-mark').length,
      src: document.querySelectorAll(L + ' .lp-read .src').length,
      zoneNow: [...document.querySelectorAll(L + ' .lp-zone.is-now')].map((z) => z.dataset.where).join(','),
      focus: document.activeElement?.dataset?.step || document.activeElement?.className || '',
    }), L);
    const ids = lp.steps.map((s) => s.id);
    let st = await loopState();
    check(`loop ${tag}: opens on step 1 of ${ids.length}, with all three rules on screen`, st.step === ids[0] && st.rulesShown === 3 && st.card === 'none', JSON.stringify(st));
    await page.locator(`${L} .lp-next`).click();
    await page.waitForTimeout(250);
    st = await loopState();
    check(`loop ${tag}: Next goes to step 2, where the proposal is shown inside the room and says it holds no commands`, st.step === 'propose' && st.card === 'inside' && /none/i.test(st.cardSays) && st.ruleNow === 'commands', JSON.stringify(st));
    await page.locator(`${L} .lp-step[aria-selected="true"]`).focus();
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(200);
    st = await loopState();
    check(`loop ${tag}: the arrow key moves on to step 3, and the focus goes with it`, st.step === 'second' && st.focus === 'second' && st.card === 'outside', JSON.stringify(st));
    const toApprove = page.locator(`${L} .lp-step[data-step="approve"]`);
    st = await loopState();
    const shutBefore = st.gate === 'shut';
    if (mobile) await toApprove.tap();
    else await toApprove.click();
    await page.waitForTimeout(250);
    st = await loopState();
    check(`loop ${tag}: nothing changes without the person: the gate is shut until "approve", which is the person's step`, shutBefore && st.step === 'approve' && st.gate === 'open' && st.zoneNow === 'person' && st.ruleNow === 'approval', JSON.stringify(st));
    const backupBefore = st.backup;
    await page.locator(`${L} .lp-step[data-step="backup"]`)[mobile ? 'tap' : 'click']();
    await page.waitForTimeout(250);
    st = await loopState();
    check(`loop ${tag}: the backup is taken at its own step, after the yes and before anything is applied`, backupBefore === 'none' && st.backup === 'taken' && st.ruleNow === 'backup' && ids.indexOf('backup') < ids.indexOf('apply'), JSON.stringify(st));
    await page.locator(`${L} .lp-step`).last().focus();
    await page.keyboard.press('End');
    await page.waitForTimeout(250);
    st = await loopState();
    const backArc = await page.evaluate((L) => { const a = document.querySelector(L + ' .lp-arc--back'); const w = document.querySelector(L + ' .lp-arc-w--back'); return !!a && a.getTotalLength() > 30 && w.offsetParent !== null && document.querySelector(L + ' .lp-trackbox').classList.contains('is-back'); }, L);
    check(`loop ${tag}: the last step shows the way back working: the backup restored, along a drawn way back`, st.step === ids[ids.length - 1] && st.backup === 'back' && backArc, JSON.stringify(st));
    await page.locator(`${L} .lp-back`).click();
    await page.waitForTimeout(200);
    st = await loopState();
    check(`loop ${tag}: Back goes one step back`, st.step === ids[ids.length - 2], JSON.stringify(st));
    await page.locator(`${L} .lp-step[aria-selected="true"]`).focus();
    await page.keyboard.press('ArrowLeft');
    await page.waitForTimeout(200);
    st = await loopState();
    check(`loop ${tag}: the left arrow goes back too`, st.step === ids[ids.length - 3], JSON.stringify(st));
    check(`loop ${tag}: the step's own design is marked "ours", and what the sources say carries source marks`, st.ours > 0 && st.src > 0, JSON.stringify(st));
    m = await measure(page);
    check(`loop and further ${tag}: nothing overlaps and no text is cut`, clean(m), show(m));

    // ----- where this goes further
    const fu = await page.evaluate(({ F }) => [...document.querySelectorAll(F + ' .fu-row')].map((r) => ({ os: r.querySelectorAll('.fu-os .src').length, osOurs: r.querySelectorAll('.fu-os .ours-mark').length, add: r.querySelectorAll('.fu-add .ours-mark').length })), { F });
    check(`further ${tag}: every OpenShell cell carries source marks and no "ours" mark; every "adds" cell is marked "ours"`, fu.length === lesson.sections[fi].rows.length && fu.every((r) => r.os > 0 && !r.osOurs && r.add > 0), JSON.stringify(fu));

    // the detail switched on: the same, with the technical text shown
    await page.keyboard.press('Escape');
    await page.locator('.bar-detail').click();
    await page.waitForTimeout(400);
    await page.evaluate((sel) => document.querySelector(sel).scrollIntoView({ block: 'start' }), `${T} .tm-grid`);
    await page.waitForTimeout(300);
    m = await measure(page);
    check(`threat map, loop and further ${tag}, detail on: nothing overlaps and no text is cut`, clean(m), show(m));
    check(`threat map ${tag}, detail on: the risk's detail is shown`, await page.locator(`${T} .tm-d`).isVisible());
    check(`threat map, loop and further ${tag}: no page errors`, problems.length === 0, problems.slice(0, 3).join(' | '));
    await context.close();
  }

  // the "ours" mark explains itself
  {
    const { page, context, problems } = await open(url);
    const om = page.locator(`${L} .lp-read .ours-mark`).first();
    await om.scrollIntoViewIfNeeded();
    await om.hover();
    await page.waitForTimeout(300);
    const said = (await page.textContent('#term-note')) || '';
    check('loop: pointing at an "ours" mark says it is this project\'s design, not OpenShell\'s', /project.s[\s\u2060]+own[\s\u2060]+design/i.test(said) && /not[\s\u2060]+something[\s\u2060]+OpenShell[\s\u2060]+does/i.test(said) && (await page.isVisible('#term-note')), JSON.stringify(said.slice(40, 160)));
    check('loop ("ours" mark): no page errors', problems.length === 0, problems.slice(0, 3).join(' | '));
    await context.close();
  }

  // answers in the address: the threat map shows this risk's level for that setup, for all ten
  if (file) {
    for (const mobile of [false, true]) {
      const { page, context, problems } = await open(`${url}&${addr(busiest)}`, { mobile });
      const rb = resolveRules(file, busiest);
      await page.evaluate((sel) => document.querySelector(sel).scrollIntoView({ block: 'start' }), `${T} .tm-grid`);
      await page.waitForTimeout(400);
      await page.locator(`${T} .rg-mark`).first()[mobile ? 'tap' : 'click']();
      await shown(page, items[0].id);
      const lv = [];
      for (let k = 0; k < items.length; k++) {
        if (k) {
          await page.keyboard.press('ArrowRight');
          await shown(page, items[k].id);
        }
        const s = await ringState(page);
        lv.push({ id: items[k].id, got: s.level, want: rb.level.get(items[k].id) || 'same' });
      }
      check(`threat map${mobile ? ' (phone)' : ''}: with answers in the address, each risk shows its level for that setup`, lv.every((x) => x.got === x.want), JSON.stringify(lv.filter((x) => x.got !== x.want)));
      check(`threat map${mobile ? ' (phone)' : ''}: the levels shown include a higher one for the busiest setup`, lv.some((x) => x.got === 'higher'), JSON.stringify(lv));
      const tech = await page.evaluate((re) => ({ codes: [...document.querySelectorAll('.sec code')].filter((c) => c.offsetParent).length, text: (document.body.innerText.match(new RegExp(re)) || [''])[0] }), SHOWN_TECHNICAL.source);
      check(`threat map${mobile ? ' (phone)' : ''}: with answers, nothing technical is on screen at the first depth`, !tech.codes && !tech.text, JSON.stringify(tech));
      check(`threat map${mobile ? ' (phone)' : ''} (answers): no page errors`, problems.length === 0, problems.slice(0, 3).join(' | '));
      await context.close();
    }
  }
}

// ---------- the weak-point map and your report ----------
// The map is checked against the register itself (register/weak-points.json). The rule behind
// "only what my answers make relevant" is written out again here from its words in
// tools/build-weakmap.mjs (RELEVANCE), so a change to either is caught. Reports are given to the
// page as files, the way a reader gives one; the hostile ones are made here and never written to disk.
const WM_WAYS = {
  docker: /\bDocker\b(?! Desktop)|\bCompose\b/,
  podman: /\bPodman\b/,
  microvm: /\bmicro ?VM\b|\bVM driver\b|\blibkrun\b|\bvirtiofs\b|\bQEMU\b/i,
  kubernetes: /\bKubernetes\b|\bHelm\b|\bPods?\b|\bCNI\b|Agent Sandbox controller|\bhostUsers\b|allowed_pod_labels/,
};
function wmRelevant(r, a) {
  const s = `${r.component} ${r.limit || ''}`;
  const ways = Object.keys(WM_WAYS).filter((k) => WM_WAYS[k].test(s));
  if (ways.length && !ways.includes(a.where)) return false; // tied to a way of building the room not picked
  if (/several people|\binsider\b/i.test(s)) return a.who === 'team'; // shared by several people
  if (/\bOIDC\b|single sign-on|Machine sign-in|Reverse-proxy sign-in/i.test(s)) return a.who === 'team' || a.where === 'kubernetes';
  return true;
}
const WM_PEOPLE = ['tricked user', 'compromised user', 'insider', 'supplier'];
const WM_STATUS = { verified: 'Checked in the source', inferred: 'Our reasoning', unverified: 'Not yet checked' };
const WM_WORST = ['weak', 'unknown', 'cannot-be-checked', 'sound'];

async function testWeakMap(id, lesson, url) {
  const { mkdtemp, writeFile, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { spawnSync } = await import('node:child_process');
  const wi = lesson.sections.findIndex((x) => x.type === 'weakMap');
  const ri = lesson.sections.findIndex((x) => x.type === 'report');
  const W = `#s${wi + 1}`;
  const R = `#s${ri + 1}`;
  const wm = lesson.sections[wi];
  const map = JSON.parse(await readFile(resolve(root, 'guide/lessons', wm.weakPoints), 'utf8'));
  const register = JSON.parse(await readFile(resolve(root, 'register/weak-points.json'), 'utf8'));
  const withheld = JSON.parse(await readFile(resolve(root, 'guide/data/withheld.json'), 'utf8')).ids;
  const file = wm.data ? JSON.parse(await readFile(resolve(root, 'guide/lessons', wm.data), 'utf8')) : null;
  const listed = register.filter((r) => r.status !== 'withdrawn' && !withheld.includes(r.id));
  const regById = new Map(listed.map((r) => [r.id, r]));
  const kinds = wm.rows.map((r) => r.kind);
  const cellsAll = [];
  for (let s = 1; s <= wm.stages.length; s++) for (const k of kinds) cellsAll.push(`${s}:${k}`);
  const expect = (pred) => {
    const o = Object.fromEntries(cellsAll.map((c) => [c, 0]));
    for (const r of listed) if (pred(r)) o[`${r.stage}:${r.kind}`]++;
    return o;
  };
  const diff = (got, want) => cellsAll.filter((c) => got[c] !== want[c]).map((c) => `${c}: ${got[c]}, not ${want[c]}`);
  const cellCounts = (page) => page.evaluate((W) => Object.fromEntries([...document.querySelectorAll(W + ' .wm-cell')].map((c) => [c.dataset.cell, Number(c.dataset.count)])), W);
  const readState = (page) =>
    page.evaluate((W) => {
      const r = document.querySelector(W + ' .wm-read');
      return {
        cell: r.dataset.cell,
        paints: Number(r.dataset.paints),
        preview: r.classList.contains('is-preview'),
        pressed: [...document.querySelectorAll(W + ' .wm-cell[aria-pressed="true"]')].map((c) => c.dataset.cell).join(),
        focus: document.activeElement?.dataset?.cell || null,
        entries: [...r.querySelectorAll('.wm-e')].map((li) => [li.dataset.entry, li.querySelector('summary .wm-evt')?.textContent || '', li.dataset.answer || '']),
      };
    }, W);
  const toGrid = (page) =>
    page.evaluate((W) => {
      const g = document.querySelector(W + ' .wm-grid');
      scrollBy(0, g.getBoundingClientRect().top - document.querySelector('.bar').getBoundingClientRect().bottom - 4);
    }, W);
  const addr = (a) => file.situation.questions.map((q) => `${q.id}=${[].concat(a[q.id]).join(',')}`).join('&');
  const answersOf = (a) => ({ where: 'docker', who: 'me', meets: 'own', reach: ['model-api'], model: 'hosted', audit: 'no', ...a });

  // Nothing overlaps, nothing is cut or outside the window; every word is 14px or more.
  const measure = (page) =>
    page.evaluate(({ W, R }) => {
      const out = { overlap: [], cut: [], outside: [], small: [] };
      const rc = (e) => e.getBoundingClientRect();
      const vis = (e) => e.offsetParent !== null && rc(e).width > 0 && rc(e).height > 0;
      const name = (e) => `${String(e.className).split(' ')[0]}:${(e.textContent || '').trim().slice(0, 24)}`;
      const hit = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
      const boxes = [...document.querySelectorAll(`${W} :is(.wm-sh, .wm-ch, .wm-rh, .wm-cell, .wm-chip, .wm-status, .wm-lk, .wm-lk-note, .wm-read), ${R} :is(.yr-btns .btn, .yr-msg, .yr-promise li, .yr-count, .yr-item, .yr-h)`)].filter(vis);
      for (let i = 0; i < boxes.length; i++)
        for (let j = i + 1; j < boxes.length; j++) {
          if (boxes[i].contains(boxes[j]) || boxes[j].contains(boxes[i])) continue;
          if (hit(rc(boxes[i]), rc(boxes[j]))) out.overlap.push(`${name(boxes[i])} / ${name(boxes[j])}`);
        }
      for (const c of document.querySelectorAll(W + ' .wm-cell'))
        for (const k of c.querySelectorAll('.wm-n, .wm-ev, .wm-ans')) {
          if (!vis(k)) continue;
          const a = rc(k);
          const b = rc(c);
          if (a.left < b.left - 0.5 || a.right > b.right + 0.5 || a.top < b.top - 0.5 || a.bottom > b.bottom + 0.5) out.cut.push('outside its square ' + name(k));
          if (k.classList.contains('wm-ans') && k.scrollWidth > k.clientWidth + 1) out.cut.push('cut ' + name(k));
        }
      const texts = [...document.querySelectorAll(`${W} :is(.wm-sh, .wm-ch, .wm-rh b, .wm-rh span, .wm-chip, .wm-status, .wm-lk, .wm-rtitle, .wm-kick, .wm-rsub, .wm-t, dt, dd, .wm-src), ${R} :is(.yr-btns .btn, .yr-msg, .yr-promise li, .yr-count b, .yr-cw, .yr-cs, .yr-where, .yr-title, .yr-means, .yr-go, .yr-h, .yr-when)`)].filter(vis);
      for (const e of texts) {
        const r = rc(e);
        if (r.right > innerWidth + 1 || r.left < -1) out.outside.push(name(e));
        if (getComputedStyle(e).display !== 'inline' && e.scrollWidth > e.clientWidth + 1) out.cut.push('cut ' + name(e));
        if (parseFloat(getComputedStyle(e).fontSize) < 14) out.small.push(name(e));
      }
      for (const s of [W, R]) if (document.querySelector(s).scrollWidth > document.querySelector(s).clientWidth + 1) out.outside.push(`${s} is wider than the window`);
      return out;
    }, { W, R });
  const clean = (m) => !m.overlap.length && !m.cut.length && !m.outside.length && !m.small.length;
  const show = (m) => JSON.stringify([m.overlap.slice(0, 3), m.cut.slice(0, 3), m.outside.slice(0, 3), m.small.slice(0, 3)]);

  // the data: built from the register, nothing withdrawn or withheld, one status each
  check('weak map: the data holds every weak point of the register, less the withdrawn and the withheld', map.entries.length === listed.length && map.entries.every((e) => regById.has(e.id) && regById.get(e.id).stage === e.stage && regById.get(e.id).kind === e.kind && regById.get(e.id).status === e.status), `${map.entries.length} of ${listed.length}`);

  // the made-up example, and the answer each entry should show with it
  const exampleText = await readFile(resolve(root, 'guide/lessons', lesson.sections[ri].example), 'utf8');
  const example = JSON.parse(exampleText);
  const exAnswer = new Map();
  for (const f of example.findings) exAnswer.set(f.id, [...(exAnswer.get(f.id) || []), f.answer]);
  const worstOf = (list) => WM_WORST.find((a) => list.includes(a)) || '';
  const exCell = Object.fromEntries(cellsAll.map((c) => [c, worstOf(listed.filter((r) => `${r.stage}:${r.kind}` === c).flatMap((r) => exAnswer.get(r.id) || []))]));
  check('report: the made-up example says it is made up, and holds no Windows or Mac home folder', /^Made up\./.test(example.example) && !/[A-Z]:[\\/]+Users[\\/]|\/Users\//i.test(exampleText));

  for (const [w, hgt] of SIZES) {
    const mobile = w < 700;
    const tag = `${w} x ${hgt}`;
    const { page, context, problems } = await open(url, { mobile });
    if (!mobile) await page.setViewportSize({ width: w, height: hgt });
    await page.waitForTimeout(300);
    await toGrid(page);
    await page.waitForTimeout(400);

    check(`weak map ${tag}: every square counts the register's weak points for its stage and kind, ${listed.length} in all`, !diff(await cellCounts(page), expect(() => true)).length, JSON.stringify(diff(await cellCounts(page), expect(() => true)).slice(0, 4)));

    // ----- every square by the keys, in a snake through the grid
    const mode = await page.getAttribute(`${W} .wm-matrix`, 'data-mode');
    check(`weak map ${tag}: the grid is ${mobile ? 'turned (stages down) on a phone' : 'stages across on a wide window'}`, mode === (mobile ? 'tall' : 'wide'), mode);
    const [GW, GH] = mode === 'tall' ? [kinds.length, wm.stages.length] : [wm.stages.length, kinds.length];
    const at = (x, y) => (mode === 'tall' ? `${y + 1}:${kinds[x]}` : `${x + 1}:${kinds[y]}`);
    await page.locator(`${W} .wm-cell[tabindex="0"]`).focus();
    await page.keyboard.press('Home');
    const reached = new Set();
    const bad = [];
    const evBad = [];
    for (let y = 0; y < GH; y++) {
      for (let i = 0; i < GW; i++) {
        const x = y % 2 ? GW - 1 - i : i;
        if (i > 0) await page.keyboard.press(y % 2 ? 'ArrowLeft' : 'ArrowRight');
        else if (y > 0) await page.keyboard.press('ArrowDown');
        const s = await readState(page);
        const want = at(x, y);
        if (s.cell === want && s.focus === want && s.pressed === want && !s.preview) reached.add(want);
        else bad.push({ want, cell: s.cell, focus: s.focus, pressed: s.pressed });
        for (const [eid, ev] of s.entries) if (!regById.has(eid) || ev !== WM_STATUS[regById.get(eid).status]) evBad.push(`${eid}:${ev}`);
        if (s.entries.length !== listed.filter((r) => `${r.stage}:${r.kind}` === want).length) evBad.push(`${want}: ${s.entries.length} entries`);
      }
    }
    check(`weak map ${tag}: all ${cellsAll.length} squares are reached with the arrow keys, and the focus, the pick and the reading move together`, reached.size === cellsAll.length && !bad.length, JSON.stringify(bad.slice(0, 3)));
    check(`weak map ${tag}: every entry of every square is listed with its evidence in words (checked in the source / our reasoning / not yet checked)`, !evBad.length, evBad.slice(0, 5).join(' '));
    await page.keyboard.press('End');
    const endAt = (await readState(page)).cell;
    await page.keyboard.press('Home');
    check(`weak map ${tag}: End and Home go to the last and the first square`, endAt === at(GW - 1, GH - 1) && (await readState(page)).cell === at(0, 0), endAt);

    if (!mobile) {
      // ----- the figure and the reading on one screen
      await toGrid(page);
      await page.waitForTimeout(250);
      const fit = await page.evaluate((W) => {
        const bar = document.querySelector('.bar').getBoundingClientRect().bottom;
        const f = document.querySelector(W + ' .wm-fig').getBoundingClientRect();
        const r = document.querySelector(W + ' .wm-read').getBoundingClientRect();
        return { figTop: Math.round(f.top - bar), figBottom: Math.round(innerHeight - f.bottom), readTop: Math.round(r.top - bar), readBottom: Math.round(innerHeight - r.bottom), beside: r.left >= f.right - 1 };
      }, W);
      check(`weak map ${tag}: the grid and the reading are side by side, both whole on one screen`, fit.figTop >= -1 && fit.figBottom >= -1 && fit.readTop >= -1 && fit.readBottom >= -1 && fit.beside, JSON.stringify(fit));

      // ----- hover: one change of the reading, and nothing moves
      const pin = at(0, 0);
      await page.locator(`${W} .wm-cell[data-cell="${pin}"]`).click();
      await page.waitForTimeout(200);
      const sample = cellsAll.filter((c, i) => c !== pin && i % 6 === 3);
      const rects = (c) =>
        page.evaluate(({ W, c }) => {
          const q = (s) => {
            const r = document.querySelector(s).getBoundingClientRect();
            return [r.left, r.top, r.width, r.height];
          };
          return { cell: q(`${W} .wm-cell[data-cell="${c}"]`), read: q(`${W} .wm-read`), fig: q(`${W} .wm-fig`) };
        }, { W, c });
      const moved = (a, b) => a.some((v, i) => Math.abs(v - b[i]) > 1);
      const hv = [];
      for (const c of sample) {
        const before = await rects(c);
        const p0 = (await readState(page)).paints;
        const [x, y, cw, ch] = before.cell;
        await page.mouse.move(x + cw / 2, y + ch / 2);
        await page.waitForTimeout(1500);
        const after = await rects(c);
        const s = await readState(page);
        hv.push({ c, changes: s.paints - p0, shows: s.cell === c && s.preview && s.pressed === pin, still: !moved(before.cell, after.cell) && !moved(before.read, after.read) && !moved(before.fig, after.fig) });
      }
      check(`weak map ${tag}: pointing at ${sample.length} squares, each held 1.5 s: the reading changes exactly once, to a preview, and nothing moves by more than 1 px`, hv.every((x) => x.changes === 1 && x.shows && x.still), JSON.stringify(hv.filter((x) => x.changes !== 1 || !x.shows || !x.still)));
      await page.mouse.move(2, Math.round(hgt / 2));
      await page.waitForTimeout(200);
      let s = await readState(page);
      check(`weak map ${tag}: moving the pointer away shows the picked square again`, s.cell === pin && !s.preview, JSON.stringify(s.cell));
      await page.locator(`${W} .wm-cell[data-cell="${sample[1]}"]`).click();
      await page.waitForTimeout(200);
      s = await readState(page);
      check(`weak map ${tag}: a click picks a square`, s.cell === sample[1] && s.pressed === sample[1] && !s.preview, JSON.stringify(s.cell));
    } else {
      // ----- a tap opens the reading under the tapped square's row
      const c = at(2, 5);
      await page.locator(`${W} .wm-cell[data-cell="${c}"]`).tap();
      await page.waitForTimeout(700);
      const under = await page.evaluate(({ W, c }) => {
        const cell = document.querySelector(`${W} .wm-cell[data-cell="${c}"]`);
        const r = document.querySelector(W + ' .wm-read');
        const rr = r.getBoundingClientRect();
        return { after: r.previousElementSibling && r.previousElementSibling.contains(cell), below: rr.top >= cell.getBoundingClientRect().bottom - 1, inView: rr.top < innerHeight && rr.bottom > 0, cell: r.dataset.cell };
      }, { W, c });
      check(`weak map ${tag}: a tap opens the reading right under the tapped square's row, on screen`, under.after && under.below && under.inView && under.cell === c, JSON.stringify(under));
    }

    // ----- nothing overlaps or is cut, at both depths, then with the example loaded
    await toGrid(page);
    await page.waitForTimeout(250);
    let m = await measure(page);
    check(`weak map and report ${tag}: nothing overlaps, nothing is cut, every word is 14px or more`, clean(m), show(m));
    await page.locator('.bar-detail').click();
    await page.waitForTimeout(400);
    await toGrid(page);
    await page.waitForTimeout(250);
    m = await measure(page);
    check(`weak map and report ${tag}, detail on: nothing overlaps and nothing is cut`, clean(m), show(m));
    check(`weak map ${tag}, detail on: the open entry shows its place in the register`, await page.locator(`${W} .wm-read details[open] .wm-reg`).first().isVisible());
    await page.locator('.bar-detail').click();
    await page.waitForTimeout(300);

    await page.locator(`${R} .yr-example`).scrollIntoViewIfNeeded();
    await page.locator(`${R} .yr-example`)[mobile ? 'tap' : 'click']();
    await page.waitForTimeout(500);
    const ans = await page.evaluate((W) => Object.fromEntries([...document.querySelectorAll(W + ' .wm-cell')].map((c) => [c.dataset.cell, c.dataset.answer])), W);
    const ansBad = cellsAll.filter((c) => ans[c] !== exCell[c]);
    check(`report ${tag}: the made-up example loads, and every square shows its worst answer`, (await page.getAttribute(R + ' .yr', 'data-loaded')) === 'yes' && !ansBad.length, JSON.stringify(ansBad.slice(0, 4).map((c) => `${c}: ${ans[c]}, not ${exCell[c]}`)));
    await toGrid(page);
    await page.waitForTimeout(250);
    const cellW = cellsAll.find((c) => exCell[c] === 'weak');
    await page.locator(`${W} .wm-cell[data-cell="${cellW}"]`)[mobile ? 'tap' : 'click']();
    await page.waitForTimeout(400);
    const es = (await readState(page)).entries;
    const esBad = es.filter(([eid, , a]) => a !== worstOf(exAnswer.get(eid) || []));
    const order = es.map(([, , a]) => WM_WORST.indexOf(a) < 0 ? 9 : WM_WORST.indexOf(a));
    check(`report ${tag}: every entry in a square shows the report's answer, weak ones first`, es.length > 0 && !esBad.length && order.every((v, i) => !i || v >= order[i - 1]), JSON.stringify(esBad.slice(0, 3)));
    m = await measure(page);
    check(`weak map and report ${tag}, example loaded: nothing overlaps and nothing is cut`, clean(m), show(m));
    const sum = await page.evaluate((R) => ({ first: document.querySelector(R + ' .yr-count')?.dataset.answer, items: [...document.querySelectorAll(R + ' .yr-item')].map((li) => li.dataset.entry) }), R);
    const allWeak = sum.items.every((eid) => (exAnswer.get(eid) || []).includes('weak'));
    check(`report ${tag}: the summary counts weak first and lists only weak findings`, sum.first === 'weak' && sum.items.length > 0 && allWeak, JSON.stringify(sum).slice(0, 200));
    await page.locator(`${R} .yr-item .yr-go`).first()[mobile ? 'tap' : 'click']();
    await page.waitForTimeout(900);
    const go = await page.evaluate(({ W, id }) => ({ cell: document.querySelector(W + ' .wm-read').dataset.cell, open: !!document.querySelector(`${W} .wm-e[data-entry="${id}"] details[open]`) }), { W, id: sum.items[0] });
    const goReg = regById.get(sum.items[0]);
    check(`report ${tag}: "Show on the map" picks the finding's square and opens its entry`, go.cell === `${goReg.stage}:${goReg.kind}` && go.open, JSON.stringify(go));
    await page.locator(`${R} .yr-clear`).scrollIntoViewIfNeeded();
    await page.locator(`${R} .yr-clear`)[mobile ? 'tap' : 'click']();
    await page.waitForTimeout(300);
    const cleared = await page.evaluate(({ W, R }) => ({ loaded: document.querySelector(R + ' .yr').dataset.loaded, marks: document.querySelectorAll(W + ' .wm-cell:not([data-answer=""]), ' + W + ' .wm-e[data-answer]').length, sum: document.querySelector(R + ' .yr-sum').childElementCount }), { W, R });
    check(`report ${tag}: Clear forgets the report, on the map and in the summary`, cleared.loaded === 'no' && !cleared.marks && !cleared.sum, JSON.stringify(cleared));
    check(`weak map and report ${tag}: no page errors`, problems.length === 0, problems.slice(0, 3).join(' | '));
    await context.close();
  }

  // ----- the filters: counts as the rule says, for four sets of answers
  for (const a of [{}, { where: 'kubernetes', who: 'team' }, { where: 'microvm', who: 'me' }, { where: 'kubernetes', who: 'me' }]) {
    const A = answersOf(a);
    const say = `${A.where}, ${A.who}`;
    const { page, context, problems } = await open(Object.keys(a).length ? `${url}&${addr(A)}` : url);
    await toGrid(page);
    const chip = (f) => page.locator(`${W} .wm-chip[data-filter="${f}"]`).click();
    const people = (r) => r.kind === 'person' || r.usedBy.some((u) => WM_PEOPLE.includes(u));
    const insp = (r) => Boolean(r.inspector && r.inspector.check);
    await chip('mine');
    await page.waitForTimeout(200);
    const mine = diff(await cellCounts(page), expect((r) => wmRelevant(r, A)));
    const left = listed.filter((r) => !wmRelevant(r, A)).length;
    check(`weak map filters (${say}): "only what my answers make relevant" leaves out the ${left} tied to another setup, square by square`, !mine.length && left > 0, mine.slice(0, 4).join('; '));
    if (!Object.keys(a).length) {
      const rule = (await page.textContent(`${W} .wm-rule`)) || '';
      check('weak map filters: with the filter on, the reading says the rule and that the starting answers are used until the reader answers', /left out only when/.test(rule) && /starting answers/.test(rule), rule.slice(0, 120));
      await chip('people');
      await page.waitForTimeout(200);
      const both = diff(await cellCounts(page), expect((r) => wmRelevant(r, A) && people(r)));
      check('weak map filters: two filters on together leave only what both allow', !both.length, both.slice(0, 4).join('; '));
      await chip('mine');
      await page.waitForTimeout(200);
      const pe = diff(await cellCounts(page), expect(people));
      check(`weak map filters: "only people" leaves the ${listed.filter(people).length} where a person is the weak point or a way in`, !pe.length, pe.slice(0, 4).join('; '));
      await chip('people');
      await chip('inspector');
      await page.waitForTimeout(200);
      const ins = diff(await cellCounts(page), expect(insp));
      check(`weak map filters: "only what the Inspector checks" leaves the ${listed.filter(insp).length} it has a check for`, !ins.length, ins.slice(0, 4).join('; '));
      const st = (await page.textContent(`${W} .wm-status`)) || '';
      check('weak map filters: the line above the grid says how many are shown of how many', st.includes(`${listed.filter(insp).length} of ${listed.length}`), st);
      await chip('inspector');
      await page.waitForTimeout(200);
      check('weak map filters: with every filter off, every weak point is back', !diff(await cellCounts(page), expect(() => true)).length);
    }
    check(`weak map filters (${say}): no page errors`, problems.length === 0, problems.slice(0, 3).join(' | '));
    await context.close();
  }

  // ----- reports: hostile files, and no request at all while any report is read
  {
    const { page, context, problems } = await open(url);
    const asked = [];
    page.on('request', (r) => asked.push(r.url()));
    const input = page.locator(`${R} .yr-file`);
    await input.scrollIntoViewIfNeeded();
    const give = async (name, body) => {
      await input.setInputFiles({ name, mimeType: 'application/json', buffer: Buffer.isBuffer(body) ? body : Buffer.from(body) });
      await page.waitForTimeout(500);
      return page.evaluate((R) => ({ kind: document.querySelector(R + ' .yr-msg').dataset.kind, msg: document.querySelector(R + ' .yr-msg').textContent, loaded: document.querySelector(R + ' .yr').dataset.loaded, html: document.querySelector(R + ' .yr-msg').children.length }), R);
    };
    const refused = [];
    const hostile = [
      ['a script, not a report', '<script>window.__pwned = 1</script>'],
      ['3 MB', Buffer.concat([Buffer.from('{"report":"OpenShell Inspector","pad":"'), Buffer.alloc(3 * 1024 * 1024, 0x61), Buffer.from('"}')])],
      ['the wrong shape', '{"report":"OpenShell Inspector","when":"2026-12-14","findings":"<img src=x onerror=alert(1)>"}'],
      ['a list', '[1, 2, 3]'],
      ['another program\'s report', exampleText.replace('"OpenShell Inspector"', '"Something Else"')],
      ['a __proto__ key', exampleText.replace('{', '{"__proto__": {"polluted": "yes"},')],
      ['a constructor.prototype key in a finding', exampleText.replace(/"findings":\s*\[\s*\{/, '"findings": [{"constructor": {"prototype": {"polluted": "yes"}}, ')],
      ['counts that do not match its findings', exampleText.replace(/"weak":\s*\d+/, '"weak": 9999')],
    ];
    for (const [what, body] of hostile) {
      const r = await give('report.json', body);
      if (!(r.kind === 'refused' && r.loaded !== 'yes' && r.msg.length > 10 && !r.html)) refused.push({ what, ...r });
    }
    const pwned = await page.evaluate(() => ({ pwned: window.__pwned, polluted: ({}).polluted, objProto: Object.prototype.polluted }));
    check(`report: ${hostile.length} files that are not a report (a script, 3 MB, wrong shapes, __proto__ and constructor keys, wrong counts) are refused in plain words`, !refused.length, JSON.stringify(refused).slice(0, 300));
    check('report: nothing in a refused file ran or changed the page\'s objects', pwned.pwned === undefined && pwned.polluted === undefined && pwned.objProto === undefined, JSON.stringify(pwned));

    // a report of the right shape with HTML, a script, an image and a link in its words
    const ex = JSON.parse(exampleText);
    const target = ex.findings.find((f) => f.answer === 'weak' && f.family !== 'fixed' && regById.has(f.id));
    target.means = 'Bad <b id="pwn-b">bold</b> words <img src="pwn-image.png" onerror="window.__pwned=2"> here.';
    target.seen = '<script>window.__pwned=3</script><a id="pwn-a" href="https://example.invalid/">a link</a>';
    ex.couldNotSee = [...(ex.couldNotSee || []), '<iframe src="https://example.invalid/"></iframe><style>body{display:none}</style>'];
    let r = await give('hostile.json', JSON.stringify(ex));
    await page.locator(`${R} .yr-item[data-entry="${target.id}"] .yr-go`).click();
    await page.waitForTimeout(800);
    const shownAs = await page.evaluate(({ W, R, id }) => ({
      made: document.querySelectorAll('#pwn-b, #pwn-a, img[src*="pwn"], .sec iframe, .sec style, .yr script, .wm script').length,
      pwned: window.__pwned,
      sumText: document.querySelector(`${R} .yr-item[data-entry="${id}"]`)?.textContent || '',
      mapText: document.querySelector(`${W} .wm-rp[data-entry="${id}"]`)?.textContent || '',
      cns: document.querySelector(`${R} .yr-cns`)?.textContent || '',
      visible: getComputedStyle(document.body).display !== 'none',
    }), { W, R, id: target.id });
    check('report: a report with HTML, a script, an image, a link and a frame in its words loads', r.kind === 'ok' && r.loaded === 'yes', JSON.stringify(r));
    check('report: those words are shown as plain text, on the map and in the summary, and nothing in them runs or loads', !shownAs.made && shownAs.pwned === undefined && shownAs.visible && shownAs.sumText.includes('<img src="pwn-image.png"') && shownAs.mapText.includes('<script>window.__pwned=3</script>') && shownAs.cns.includes('<iframe'), JSON.stringify({ made: shownAs.made, pwned: shownAs.pwned, visible: shownAs.visible, sum: shownAs.sumText.slice(-160), map: shownAs.mapText.slice(0, 160), cns: shownAs.cns.slice(-100) }));
    await page.locator(`${R} .yr-clear`).click();
    r = await give('example.json', exampleText);
    check('report: a good report given as a file loads, after a hostile one was cleared', r.kind === 'ok' && r.loaded === 'yes', JSON.stringify(r));
    await page.locator(`${R} .yr-example`).click();
    await page.locator(`${R} .yr-clear`).click();
    await page.waitForTimeout(500);
    check('report: no request at all is made while reports are read, shown and cleared (the example comes with the page)', asked.length === 0, asked.slice(0, 4).join(' '));
    const stored = await page.evaluate(() => ({ local: localStorage.length, session: sessionStorage.length, address: location.search.length + location.hash.length }));
    check('report: nothing is kept on the device or put in the address', !stored.local && !stored.session && !/report/i.test(page.url()), JSON.stringify(stored));
    check('report (hostile files): no page errors', problems.length === 0, problems.slice(0, 3).join(' | '));
    await context.close();
  }

  // A small plain-words file for test copies of the data, with words that are easy to find and
  // say which entry and field they belong to; it does not depend on guide/data/weakmap-plain.json.
  const testWords = (id, k) => `Test plain words for the ${k} of weak point number ${id.slice(2)}.`;
  const testPlain = (ids) => ({ about: 'test', entries: Object.fromEntries(ids.map((x) => [x, { weak: testWords(x, 'weak'), how: testWords(x, 'how'), fix: testWords(x, 'fix') }])) });

  // ----- a withheld id never appears: a test copy of the data with one id planted in the list
  {
    const plain = (e) => e.title && !/[[\]`{}]/.test(e.title);
    const plant = map.entries.find((e) => plain(e) && e.stage === 2 && e.kind === 'setting') || map.entries.find(plain);
    const dir = await mkdtemp(resolve(tmpdir(), 'weakmap-'));
    const wFile = resolve(dir, 'withheld.json');
    const pFile = resolve(dir, 'plain.json');
    const out = resolve(dir, 'weakmap.json');
    await writeFile(wFile, JSON.stringify({ about: 'test', ids: [...withheld, plant.id] }));
    // with plain words for every entry, the withheld one too: its plain words must not show either
    await writeFile(pFile, JSON.stringify(testPlain(register.map((r) => r.id))));
    const run = spawnSync(process.execPath, [resolve(root, 'tools/build-weakmap.mjs'), '--withheld', wFile, '--plain', pFile, '--out', out], { encoding: 'utf8' });
    const copy = run.status === 0 ? await readFile(out, 'utf8') : '';
    await rm(dir, { recursive: true, force: true });
    check(`withheld: the data tool leaves a withheld id (${plant.id}) out of a test copy of the data, and its plain words with it`, run.status === 0 && !copy.includes(`"${plant.id}"`) && !copy.includes(testWords(plant.id, 'weak')) && JSON.parse(copy).entries.length === map.entries.length - 1, (run.stderr || run.stdout || '').slice(0, 200));
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await context.route(/\/data\/weakmap\.json(\?.*)?$/, (rt) => rt.fulfill({ status: 200, contentType: 'application/json', body: copy }));
    const page = await context.newPage();
    const problems = [];
    page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
    page.on('console', (mm) => {
      if (mm.type() === 'error' && !/^Failed to load resource/.test(mm.text())) problems.push('console: ' + mm.text());
    });
    await page.goto(`${url}&detail=1`, { waitUntil: 'load' });
    await page.waitForSelector('html.is-ready', { timeout: 15000 });
    await page.waitForTimeout(600);
    await toGrid(page);
    await page.locator(`${R} .yr-example`).click();
    await page.waitForTimeout(400);
    await page.mouse.move(1, 450); // off the grid, so no preview takes the reading
    await page.locator(`${W} .wm-cell[tabindex="0"]`).focus();
    await page.keyboard.press('Home');
    const seen = new Set();
    let leak = [];
    const idRe = new RegExp(`\\b${plant.id}\\b`);
    for (let k = 0; k < cellsAll.length; k++) {
      if (k) await page.keyboard.press(k % kinds.length ? 'ArrowDown' : 'ArrowRight');
      if (k && !(k % kinds.length)) for (let u = 0; u < kinds.length - 1; u++) await page.keyboard.press('ArrowUp');
      const got = await page.evaluate(({ W, re, title, said }) => {
        const r = document.querySelector(W + ' .wm-read');
        for (const d of r.querySelectorAll('details')) d.open = true;
        return { cell: r.dataset.cell, ids: [...r.querySelectorAll('.wm-e')].map((li) => li.dataset.entry), leak: new RegExp(re).test(r.textContent) || (title && r.textContent.includes(title)) || said.some((s) => r.textContent.includes(s)) };
      }, { W, re: idRe.source, title: plant.title, said: ['weak', 'how', 'fix'].map((k) => testWords(plant.id, k)) });
      seen.add(got.cell);
      if (got.leak || got.ids.includes(plant.id)) leak.push(got.cell);
    }
    const whole = await page.evaluate(({ re, title, said }) => new RegExp(re).test(document.body.textContent) || document.body.textContent.includes(title) || said.some((s) => document.body.textContent.includes(s)) || !!document.querySelector(`[data-entry="${re.replace(/\\b/g, '')}"]`), { re: idRe.source, title: plant.title, said: ['weak', 'how', 'fix'].map((k) => testWords(plant.id, k)) });
    const total = await page.evaluate((W) => [...document.querySelectorAll(W + ' .wm-cell')].reduce((n, c) => n + Number(c.dataset.count), 0), W);
    check(`withheld: with ${plant.id} withheld, no square, reading or report summary shows it, by id or by its words (detail on, example loaded, ${seen.size} squares read)`, seen.size === cellsAll.length && !leak.length && !whole, JSON.stringify({ leak, whole, seen: seen.size }));
    check('withheld: the counts leave it out too', total === map.entries.length - 1, String(total));
    check('withheld: no page errors', problems.length === 0, problems.slice(0, 3).join(' | '));
    await context.close();
    // and the same walk on the real data does show it, so the check above can fail
    check(`withheld: on the real data ${plant.id} is listed, so the check above is not empty`, map.entries.some((e) => e.id === plant.id));
  }

  // ----- plain words: test copies of the data with a small plain-words file and with none
  {
    const dir = await mkdtemp(resolve(tmpdir(), 'weakmap-plain-'));
    const tool = (...a) => spawnSync(process.execPath, [resolve(root, 'tools/build-weakmap.mjs'), ...a], { encoding: 'utf8' });
    const ids = map.entries.map((e) => e.id);
    const pFull = resolve(dir, 'plain.json');
    const pShort = resolve(dir, 'plain-short.json');
    const gone = ids[Math.floor(ids.length / 2)];
    await writeFile(pFull, JSON.stringify(testPlain(ids)));
    const short = testPlain(ids.filter((x) => x !== gone));
    await writeFile(pShort, JSON.stringify(short));
    const rWith = tool('--plain', pFull, '--out', resolve(dir, 'with.json'));
    const rNone = tool('--plain', resolve(dir, 'no-such-file.json'), '--out', resolve(dir, 'none.json'));
    const rShort = tool('--check', '--plain', pShort);
    const withData = rWith.status === 0 ? JSON.parse(await readFile(resolve(dir, 'with.json'), 'utf8')) : null;
    const noneText = rNone.status === 0 ? await readFile(resolve(dir, 'none.json'), 'utf8') : '';
    await rm(dir, { recursive: true, force: true });
    const strip = (e) => Object.fromEntries(Object.entries(e).filter(([k]) => k !== 'plain'));
    check('plain words: with a plain-words file, every entry of the data carries its words as "plain"', !!withData && withData.entries.every((e) => e.plain && ['weak', 'how', 'fix'].every((k) => e.plain[k] === testWords(e.id, k))), (rWith.stdout || rWith.stderr || '').slice(0, 200));
    check(`plain words: --check fails when the plain-words file lacks an entry, and names it (${gone})`, rShort.status === 1 && new RegExp(`no plain words[^\\n]*\\b${gone}\\b`).test(rShort.stdout), (rShort.stdout || '').slice(0, 240));
    const none = noneText ? JSON.parse(noneText) : null;
    check('plain words: with no plain-words file, the data is as before (no "plain" anywhere, every entry otherwise the same)', !!none && !noneText.includes('"plain"') && JSON.stringify(none.entries) === JSON.stringify(map.entries.map(strip)), (rNone.stdout || rNone.stderr || '').slice(0, 200));

    // the page, on each copy, at both depths: the first square's reading and the report's titles
    const look = async (body, detail) => {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      await context.route(/\/data\/weakmap\.json(\?.*)?$/, (rt) => rt.fulfill({ status: 200, contentType: 'application/json', body }));
      const page = await context.newPage();
      const problems = [];
      page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
      await page.goto(`${url}${detail ? '&detail=1' : ''}`, { waitUntil: 'load' });
      await page.waitForSelector('html.is-ready', { timeout: 15000 });
      await page.waitForTimeout(500);
      await page.locator(`${R} .yr-example`).click();
      await page.waitForTimeout(300);
      await toGrid(page);
      await page.mouse.move(1, 450);
      const got = await page.evaluate(({ W, R }) => {
        const r = document.querySelector(W + ' .wm-read');
        for (const d of r.querySelectorAll('details')) d.open = true;
        const shows = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
        const said = (el) => el.innerText.replace(/⁠/g, '').replace(/\s+/g, ' ').trim();
        return {
          entries: [...r.querySelectorAll('.wm-e')].map((li) => ({ id: li.dataset.entry, title: said(li.querySelector('.wm-t')), body: said(li.querySelector('.wm-dl')), status: shows(li.querySelector('summary .wm-evt')) && said(li.querySelector('summary .wm-evt')), src: shows(li.querySelector('.wm-src')) })),
          report: [...document.querySelectorAll(R + ' .yr-item')].slice(0, 6).map((li) => ({ id: li.dataset.entry, title: said(li.querySelector('.yr-title')) })),
        };
      }, { W, R });
      await context.close();
      return { ...got, problems };
    };
    const byId = new Map(map.entries.map((e) => [e.id, e]));
    const regTitle = (x) => (byId.get(x).title || 'This weak point is about a named setting or file. Its words are in the detail.').replace(/`/g, '').replace(/\s+/g, ' ').trim();
    const statusOk = (g) => g.entries.length > 0 && g.entries.every((x) => x.status === WM_STATUS[byId.get(x.id).status] && x.src);
    if (withData) {
      const wText = JSON.stringify(withData);
      const off = await look(wText, false);
      const on = await look(wText, true);
      const words = (x, k) => testWords(x, k);
      check(`plain words, detail off: each entry of the first square is titled and told in its plain words (weak, how, fix), and the register's title is not shown (${off.entries.length} entries)`, off.entries.length > 0 && off.entries.every((x) => x.title === words(x.id, 'weak') && x.body.includes(words(x.id, 'how')) && x.body.includes(words(x.id, 'fix')) && !(byId.get(x.id).title && (x.title + x.body).includes(regTitle(x.id)))), JSON.stringify(off.entries.slice(0, 2)).slice(0, 300));
      check('plain words, detail on: the register\'s own title and text take their place, and the plain words are not shown', on.entries.length > 0 && on.entries.every((x) => x.title === regTitle(x.id) && !x.body.includes(words(x.id, 'how')) && !x.body.includes(words(x.id, 'fix'))), JSON.stringify(on.entries.slice(0, 2)).slice(0, 300));
      check('plain words: the evidence status shows on every entry, detail off and on', statusOk(off) && statusOk(on), JSON.stringify([off.entries, on.entries].map((l) => l.map((x) => [x.id, x.status, x.src]))).slice(0, 300));
      check('plain words: the report\'s list of weak findings is titled in plain words with the detail off, in the register\'s words with it on', off.report.length > 0 && off.report.every((x) => x.title === words(x.id, 'weak')) && on.report.every((x) => x.title === (byId.get(x.id).title || 'A named setting or file; its words are in the detail.').replace(/\s+/g, ' ').trim()), JSON.stringify([off.report[0], on.report[0]]));
      check('plain words: no page errors', !off.problems.length && !on.problems.length, [...off.problems, ...on.problems].slice(0, 3).join(' | '));
    }
    if (noneText) {
      const off = await look(noneText, false);
      check(`plain words, no file: the map reads as before, each entry titled by the register's plain sentence (${off.entries.length} entries)`, off.entries.length > 0 && off.entries.every((x) => x.title === regTitle(x.id)) && statusOk(off) && !off.problems.length, JSON.stringify(off.entries.slice(0, 2)).slice(0, 300));
    }
  }
}

// ---------- source marks, the two depths, "What this means for me" ----------
const claimsFile = JSON.parse(await readFile(resolve(root, 'guide/data/claims.json'), 'utf8')).rows;
// The page's own test for a command, a file path or a setting name, applied to what is on screen.
const SHOWN_TECHNICAL = /(^|\s)openshell\s+[a-z]|(^|[\s(])\/(etc|app|usr|bin|tmp|var|proc|dev|sandbox|home)\b|(^|\s)--[a-z]|\b[a-z]+_[a-z0-9_]+\b/;

async function testMarks(id, lesson, url) {
  const cites = JSON.stringify(lesson).includes('{{');
  let { page, context, problems } = await open(url);
  const raw = await page.evaluate(() => document.body.innerText.includes('{{'));
  check('marks: no row list is shown as raw text', !raw);
  const marks = await page.locator('.src').count();
  if (cites) check('marks: every row list is drawn as a source mark', marks > 20, String(marks));

  // the hero counts the questions that test the reader, not the warm-up
  const asked = lesson.sections.filter((x) => x.type === 'recall' && !x.warmup).reduce((n, x) => n + x.questions.length, 0);
  const meta = (await page.textContent('.hero-meta')) || '';
  check(`hero: the question count is ${asked} (the warm-up is not counted)`, meta.includes(`${asked} questions`), meta);
  const hero = lesson.sections[0];
  if (hero.limit) {
    const lim = (await page.textContent('.hero-limit')) || '';
    const fact = lesson.parts.find((p) => p.id === hero.limit.part).facts.find((x) => /not stop/i.test(x.label)).value;
    check('hero: says what the fence does not stop, with its source mark', lim.length > 30 && fact.startsWith(lim.replace(/\d+$/, '').trim().slice(0, 30)) && (await page.locator('.hero-limit .src').count()) === 1, lim);
  }

  // "What this means for me": one line at the end of every section that has one
  const forMe = await page.evaluate(() => [...document.querySelectorAll('.sec')].map((sec) => !!sec.querySelector(':scope .forme:not(.forme--item)')));
  const want = lesson.sections.map((x) => !!x.forMe);
  check('"What this means for me" ends every section that has one, and no other', forMe.join() === want.join(), JSON.stringify(forMe));

  if (cites) {
    // the explorer: what a layer stops and what it does not, side by side and alike
    const ex = `#s${lesson.sections.findIndex((x) => x.type === 'explorer') + 1}`;
    await page.locator(`${ex} .ex-panel`).scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    const two = await page.evaluate((sel) => {
      const cells = [...document.querySelectorAll(sel + ' .ex-two .two-cell')];
      const st = cells.map((c) => {
        const p = getComputedStyle(c.querySelector('p'));
        const r = c.getBoundingClientRect();
        return [p.fontSize, p.fontWeight, p.color, Math.round(r.width)];
      });
      return { n: cells.length, same: st.length === 2 && st[0].join() === st[1].join(), heads: cells.map((c) => c.querySelector('h4').textContent), st };
    }, ex);
    check('explorer: "Stops" and "Does not stop" are side by side at the same size and weight', two.n === 2 && two.same && /not stop/i.test(two.heads[1]), JSON.stringify(two));
    check('explorer: the layer says what it means for me', (await page.locator(`${ex} .ex-panel .forme--item`).count()) === 1);

    // hover a mark: its rows open, with the claim of the right row
    const m = page.locator(`${ex} .ex-panel .p-one .src`).first();
    const rows = (await m.getAttribute('data-rows')).split(',');
    await m.hover();
    await page.waitForFunction(() => !document.querySelector('#src-pop').hidden && !document.querySelector('.srcpop-wait'), null, { timeout: 8000 }).catch(() => {});
    const pop = (await page.textContent('#src-pop')) || '';
    const claim = claimsFile[rows[0]].claim.replace(/\[\[([^\]|]+)\|[^\]]+\]\]/g, '$1').replace(/\[\[([^\]]+)\]\]/g, '$1').replace(/`/g, '').slice(0, 40);
    check('marks: hovering a mark opens its rows, with the right claim', (await page.isVisible('#src-pop')) && pop.includes(claim), `${rows[0]}: ${pop.slice(0, 120)}`);
    check('marks: each row shows its badge and its status', (await page.locator('#src-pop .badge').count()) === rows.length && (await page.locator('#src-pop .srcpop-status').count()) === rows.length);
    await page.mouse.move(5, 300);
    await page.waitForTimeout(200);
    check('marks: the rows close when the pointer leaves', !(await page.isVisible('#src-pop')));
    await m.click();
    await page.mouse.move(5, 300);
    await page.waitForTimeout(200);
    check('marks: a click pins the rows open', await page.isVisible('#src-pop'));
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
    check('marks: Esc closes them', !(await page.isVisible('#src-pop')));
    await page.locator('.bar-home').focus();
    await page.keyboard.press('Tab');
    await m.focus();
    await page.waitForTimeout(200);
    check('marks: keyboard focus opens them', await page.isVisible('#src-pop'));
    await page.keyboard.press('Escape');
    // a row that is this project's reading says so
    const ours = await page.evaluate((inferred) => {
      const all = [...document.querySelectorAll('.src')];
      const i = all.findIndex((b) => b.dataset.rows.split(',').some((r) => inferred.includes(r)) && b.offsetParent);
      return i;
    }, Object.keys(claimsFile).filter((k) => claimsFile[k].status === 'inferred'));
    if (ours >= 0) {
      const om = page.locator('.src').nth(ours);
      await om.scrollIntoViewIfNeeded();
      await om.hover();
      await page.waitForTimeout(250);
      check('marks: a row that is our reading says "our reading"', /our reading/i.test((await page.textContent('#src-pop')) || ''));
      await page.mouse.move(5, 300);
    } else check('marks: some mark on the page cites a row that is our reading', false);
    // a mark inside a mnemonic card is a mark, not a press of the card
    const mnm = page.locator('.mn-card .src').first();
    if (await mnm.count()) {
      await mnm.scrollIntoViewIfNeeded();
      await mnm.click();
      await page.waitForTimeout(200);
      check('marks: a mark inside a card opens its rows without pressing the card', (await page.isVisible('#src-pop')) && !(await page.locator('.mn-card.is-revealed').count()));
      await page.keyboard.press('Escape');
    }
  }

  // two depths: one switch, in the address, nothing technical at the first depth
  const secDetail = lesson.sections.some((x) => x.detail);
  const visibleTech = () => page.evaluate((re) => {
    const rx = new RegExp(re);
    const codes = [...document.querySelectorAll('.sec code')].filter((c) => c.offsetParent).length;
    return { codes, text: (document.body.innerText.match(rx) || [''])[0] };
  }, SHOWN_TECHNICAL.source);
  if (cites) {
    const t0 = await visibleTech();
    check('depth 1: no command, file path or setting name is on screen', t0.codes === 0 && !t0.text, JSON.stringify(t0));
  }
  await page.locator('.bar-detail').click();
  await page.waitForTimeout(250);
  check('"Show the detail" puts detail=1 in the address and turns the switch on', /[?&]detail=1/.test(page.url()) && (await page.getAttribute('.bar-detail', 'aria-pressed')) === 'true');
  if (secDetail) check('with the detail on, a section\'s detail is shown', await page.locator('.sec-detail').first().isVisible());
  await page.goto(page.url());
  await page.waitForSelector('html.is-ready');
  check('the detail stays on when the address is opened again', (await page.getAttribute('.bar-detail', 'aria-pressed')) === 'true' && (await page.evaluate(() => document.documentElement.classList.contains('show-detail'))));
  await page.locator('.bar-detail').click();
  await page.waitForTimeout(250);
  check('pressing it again takes the detail away, and out of the address', !/detail=1/.test(page.url()) && (!secDetail || !(await page.locator('.sec-detail').first().isVisible())));
  check('marks and depths: no page errors (a missing or withdrawn row is an error)', problems.length === 0, problems.slice(0, 3).join(' | '));
  await context.close();

  if (cites) {
    ({ page, context, problems } = await open(url, { mobile: true }));
    const mm = page.locator('.hero-limit .src');
    await mm.scrollIntoViewIfNeeded();
    await mm.tap();
    await page.waitForTimeout(400);
    check('mobile: tapping a mark opens its rows', await page.isVisible('#src-pop'));
    await mm.tap();
    await page.waitForTimeout(200);
    check('mobile: tapping it again closes them', !(await page.isVisible('#src-pop')));
    check('mobile: the detail switch is in the header', await page.isVisible('.bar-detail'));
    check('mobile (marks): no page errors', problems.length === 0, problems.slice(0, 3).join(' | '));
    await context.close();
  }
}

// ---------- the journey as a storyboard ----------
// A picture panel per step, a plan strip that shows where the request is, a fork with two
// endings. Walked by click, tap and keys at the four sizes; pictures checked against the list of
// saved files, with the real (empty) list and with a planted one that is never written to disk.
// The crop of a generated picture: what the frame shows of it (object-fit cover, centred, and the
// element's own scale) against where the picture's drawing is (every pixel that differs from its
// corner colour). ok when the drawing lies inside the shown part, to 1.5% of its size. The file is
// read again by the test, so a lazy image that has not loaded yet is still checked.
async function cropOf(page, sel) {
  return page.evaluate(async (sel) => {
    const out = [];
    for (const el of document.querySelectorAll(sel)) {
      const src = el.getAttribute('src');
      const im = new Image();
      im.src = src;
      await im.decode().catch(() => {});
      if (!im.naturalWidth) {
        out.push({ src, ok: false, why: 'does not load' });
        continue;
      }
      const W = 240;
      const H = Math.round((W * im.naturalHeight) / im.naturalWidth);
      const c = Object.assign(document.createElement('canvas'), { width: W, height: H });
      const x = c.getContext('2d', { willReadFrequently: true });
      x.drawImage(im, 0, 0, W, H);
      const d = x.getImageData(0, 0, W, H).data;
      const bg = [d[0], d[1], d[2]];
      let l = W, t = H, r = 0, b = 0;
      for (let y = 0; y < H; y++)
        for (let k = 0; k < W; k++) {
          const o = (y * W + k) * 4;
          if (Math.abs(d[o] - bg[0]) + Math.abs(d[o + 1] - bg[1]) + Math.abs(d[o + 2] - bg[2]) > 40) {
            l = Math.min(l, k); r = Math.max(r, k); t = Math.min(t, y); b = Math.max(b, y);
          }
        }
      const cs = getComputedStyle(el);
      const s = cs.transform === 'none' ? 1 : new DOMMatrix(cs.transform).a;
      const fw = el.offsetWidth;
      const fh = el.offsetHeight;
      const k = cs.objectFit === 'cover' ? Math.max(fw / im.naturalWidth, fh / im.naturalHeight) : Math.min(fw / im.naturalWidth, fh / im.naturalHeight);
      const vw = Math.min(1, fw / (k * s) / im.naturalWidth);
      const vh = Math.min(1, fh / (k * s) / im.naturalHeight);
      const shown = [0.5 - vw / 2, 0.5 - vh / 2, 0.5 + vw / 2, 0.5 + vh / 2];
      const drawn = [l / W, t / H, (r + 1) / W, (b + 1) / H];
      const tol = 0.015;
      const ok = cs.objectPosition === '50% 50%' && drawn[0] >= shown[0] - tol && drawn[1] >= shown[1] - tol && drawn[2] <= shown[2] + tol && drawn[3] <= shown[3] + tol;
      const pc = (v) => Math.round(v * 100);
      out.push({ src: src.split('/').pop(), ok, shown: shown.map(pc).join(','), drawn: drawn.map(pc).join(',') });
    }
    return out;
  }, sel);
}

const SB_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

async function testStoryboard(id, lesson, url) {
  const ji = lesson.sections.findIndex((x) => x.type === 'journey' && x.fork);
  const sec = lesson.sections[ji];
  const B = `#s${ji + 1} .sb`;
  const steps = sec.steps;
  const shared = steps.map((s, i) => (s.ending ? -1 : i)).filter((i) => i >= 0);
  const forkAt = shared[shared.length - 1];
  const endingSteps = (e) => steps.map((s, i) => (s.ending === e ? i : -1)).filter((i) => i >= 0);
  const [E1, E2] = sec.fork.endings.map((e) => e.id);
  const listed = await readFile(resolve(root, `guide/media/${id}/present.json`), 'utf8').then((t) => JSON.parse(t).pictures || [], () => []);
  const onList = (src) => listed.some((f) => src === `media/${id}/${f}`);

  // What the board shows, read the way a reader sees it.
  const look = (page) =>
    page.evaluate((B) => {
      const el = document.querySelector(B);
      const pic = el.querySelector('.sb-pic');
      const img = pic.querySelector('img');
      const art = pic.querySelector('.sb-standin');
      return {
        i: Number(el.dataset.step),
        title: el.querySelector('.jr-title').textContent.trim(),
        here: [...el.querySelectorAll('.sb-place.is-here')].map((p) => p.dataset.place).join(),
        env: [...el.querySelectorAll('.sb-env')].filter((e) => getComputedStyle(e).visibility === 'visible').map((e) => e.closest('.sb-place').dataset.place).join(),
        said: el.querySelector('.sb-where').textContent,
        picture: pic.dataset.picture,
        img: img ? img.getAttribute('src') : null,
        imgAlt: img ? img.alt : null,
        imgOk: img ? img.complete && img.naturalWidth > 0 : null,
        art: art ? art.getAttribute('aria-label') : null,
        artRole: art ? art.getAttribute('role') : null,
        artShapes: art ? art.querySelectorAll('svg *').length : 0,
        allImgs: [...el.querySelectorAll('img')].map((m) => m.getAttribute('src')),
        fork: !el.querySelector('.sb-fork').hidden,
        next: !el.querySelector('.sb-next').hidden,
        seen: [...el.querySelectorAll('.sb-branch')].filter((b) => !b.querySelector('.sb-seen').hidden).map((b) => b.dataset.ending).join(),
      };
    }, B);
  const planName = new Map(sec.plan.map((p) => [p.id, p.name]));
  const matches = (st, i) => st.i === i && st.title === steps[i].title && st.here === steps[i].at && st.env === steps[i].at && st.said.includes(planName.get(steps[i].at)) && st.picture === steps[i].picture;
  const describe = (st) => JSON.stringify({ i: st.i, title: st.title, here: st.here, env: st.env, picture: st.picture });
  // The picture: the saved image when the list names it, else the drawn stand-in; both carry the step's description.
  const pictureOk = (st, i) =>
    st.img ? onList(st.img) && st.imgAlt === steps[i].alt && st.allImgs.every(onList) : !listed.some((f) => f.startsWith(steps[i].picture + '.')) && st.art === steps[i].alt && st.artRole === 'img' && st.artShapes > 12 && st.allImgs.length === 0;

  // Layout: nothing overlaps, no text is cut or tiny, and the panel fits the window (on a phone:
  // the picture under the header, and the buttons at the bottom, within reach of a thumb).
  const measure = (page, mobile) =>
    page.evaluate(
      ({ B, mobile }) => {
        const el = document.querySelector(B);
        const R = (e) => e.getBoundingClientRect();
        const shown = (e) => e && e.offsetParent !== null && R(e).width > 0 && getComputedStyle(e).visibility !== 'hidden';
        const hit = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
        const out = { overlap: [], cut: [], small: [] };
        const bar = R(document.querySelector('.bar')).bottom;
        const side = R(el.querySelector('.sb-side'));
        const fig = R(el.querySelector('.sb-fig'));
        const texts = [...el.querySelectorAll('.jr-count, .jr-title, .jr-text, .sb-ask, .sb-choose, .sb-controls .btn, .sb-chip, .sb-branch-name, .sb-place-name, .sb-travel, .sb-seen')].filter(shown);
        for (const t of texts) {
          const r = R(t);
          const name = t.className.split(' ').find((c) => c.startsWith('sb-') || c.startsWith('jr-')) || t.tagName;
          if (t.scrollWidth > t.clientWidth + 1 || r.right > innerWidth + 1 || r.left < -1) out.cut.push(name);
          if (side.width && t.closest('.sb-side') && r.right > side.right + 1) out.cut.push(name + ' (out of its column)');
          const fs = parseFloat(getComputedStyle(t).fontSize);
          if (fs < 10.5) out.small.push(`${name} ${fs}px`);
        }
        // pieces that sit side by side must not touch: chips, place names, and the blocks of the column
        const groups = [
          [...el.querySelectorAll('.sb-chip, .sb-branch-name')].filter(shown),
          [...el.querySelectorAll('.sb-place-name, .sb-icon')].filter(shown),
          [el.querySelector('.sb-route'), ...el.querySelectorAll('.sb-card > *'), el.querySelector('.sb-fork'), ...el.querySelectorAll('.sb-controls > *')].filter(shown),
        ];
        for (const g of groups)
          for (let a = 0; a < g.length; a++)
            for (let b = a + 1; b < g.length; b++) {
              if (g[a].contains(g[b]) || g[b].contains(g[a])) continue;
              // on a phone the buttons are pinned over the words by design; they are checked against the picture instead
              if (mobile && (g[a].closest('.sb-dock') ? 1 : 0) + (g[b].closest('.sb-dock') ? 1 : 0) === 1) continue;
              if (hit(R(g[a]), R(g[b]))) out.overlap.push(`${g[a].className.split(' ')[0]}/${g[b].className.split(' ')[0]}`);
            }
        if (!mobile && side.width && hit(fig, side)) out.overlap.push('picture/words');
        const dock = el.querySelector('.sb-dock');
        const dr = mobile ? R(dock) : R(el.querySelector('.sb-controls'));
        const plan = R(el.querySelector('.sb-plan'));
        // on a phone: the pinned bar is solid, has a rule on top, and the panel numbers, the
        // picture and the plan all stand above it
        const cs = getComputedStyle(dock);
        const alpha = (c) => (/rgba?\(([^)]+)\)/.exec(c) || [0, '0,0,0,0'])[1].split(',').map(Number)[3] ?? 1;
        const under = mobile ? ['.sb-route', '.sb-pic', '.sb-plan'].filter((s) => R(el.querySelector(s)).bottom > dr.top + 1) : [];
        return {
          ...out,
          share: R(el.querySelector('.sb-pic')).width / R(el).width,
          dockSolid: alpha(cs.backgroundColor) === 1 && parseFloat(cs.borderTopWidth) >= 1 && cs.borderTopStyle === 'solid',
          under,
          top: Math.round(R(el).top - bar),
          under: Math.round(innerHeight - R(el).bottom),
          pic: [Math.round(R(el.querySelector('.sb-pic')).top - bar), Math.round(innerHeight - R(el.querySelector('.sb-pic')).bottom)],
          dock: [Math.round(dr.top), Math.round(innerHeight - dr.bottom), Math.round(dr.top - plan.bottom)],
        };
      },
      { B, mobile },
    );

  for (const [w, hgt] of SIZES) {
    const mobile = w < 500;
    const tag = `storyboard ${w} x ${hgt}`;
    const { page, context, problems } = await open(url, { mobile });
    if (!mobile) await page.setViewportSize({ width: w, height: hgt });
    const asked = [];
    page.on('request', (r) => /\/media\//.test(r.url()) && asked.push(r.url().replace(/^.*\/guide\//, '')));
    const toBoard = async () => {
      await page.evaluate((B) => document.querySelector(B).scrollIntoView({ block: 'start' }), B);
      await page.waitForTimeout(350);
    };
    await toBoard();
    const press = async (sel) => {
      if (mobile) await page.locator(sel).tap();
      else await page.click(sel);
      await page.waitForTimeout(160);
    };
    const layout = { overlap: new Set(), cut: new Set(), small: new Set(), fit: [], share: [], dock: [], crop: [] };
    const pics = [];
    const visit = async (i, how) => {
      const st = await look(page);
      if (!pictureOk(st, i)) pics.push(`panel ${i + 1}: ${JSON.stringify({ img: st.img, art: !!st.art, shapes: st.artShapes })}`);
      if (st.img) for (const c of await cropOf(page, `${B} .sb-img`)) if (!c.ok) layout.crop.push(`p${i + 1} ${JSON.stringify(c)}`);
      // a press that leaves the picture above the header brings it back; then everything is measured
      const m = await measure(page, mobile);
      m.overlap.forEach((x) => layout.overlap.add(`p${i + 1} ${x}`));
      m.cut.forEach((x) => layout.cut.add(`p${i + 1} ${x}`));
      m.small.forEach((x) => layout.small.add(x));
      if (!mobile && m.share < 0.55) layout.share.push(`p${i + 1} ${m.share.toFixed(3)}`);
      if (mobile && (!m.dockSolid || m.under.length)) layout.dock.push(`p${i + 1} ${JSON.stringify({ solid: m.dockSolid, under: m.under })}`);
      const fits = mobile ? m.pic[0] >= -1 && m.pic[1] >= -1 && m.dock[1] >= -1 && m.dock[0] >= hgt * 0.5 &&m.dock[2] >= 0 : m.top >= -1 && m.under >= -1;
      if (!fits) layout.fit.push(`p${i + 1} (${how}) ${JSON.stringify(mobile ? { pic: m.pic, dock: m.dock } : { top: m.top, under: m.under })}`);
      return st;
    };

    // 1. Forward with Next (a tap on a phone), through the shared panels to the fork.
    let st = await visit(0, 'open');
    let walk = matches(st, 0) ? '' : `p1 ${describe(st)}`;
    for (const i of shared.slice(1)) {
      await press(`${B} .sb-next`);
      st = await visit(i, 'next');
      if (!walk && !matches(st, i)) walk = `p${i + 1}: ${describe(st)}`;
    }
    check(`${tag}: ${mobile ? 'tapping' : 'clicking'} Next walks the shared panels to the fork, the plan's envelope on the right place each time`, !walk, walk);
    check(`${tag}: at the fork Next gives way to the two endings`, st.fork && !st.next && (await page.locator(`${B} .sb-choose:visible`).count()) === 2);

    // 2. One ending from the fork, then the other from its last panel, then back to the fork.
    const walkEnding = async (e, first) => {
      let bad = '';
      const ids = endingSteps(e);
      await press(first);
      for (let k = 0; k < ids.length; k++) {
        if (k) await press(`${B} .sb-next`);
        const s = await visit(ids[k], e);
        if (!bad && !matches(s, ids[k])) bad = `p${ids[k] + 1}: ${describe(s)}`;
      }
      return bad;
    };
    let bad = await walkEnding(E1, `${B} .sb-choose[data-ending="${E1}"]`);
    check(`${tag}: the button "${sec.fork.endings[0].button}" takes its ending, panel by panel`, !bad, bad);
    st = await look(page);
    check(`${tag}: the ending seen is marked, the other is not yet`, st.seen === E1, st.seen);
    bad = await walkEnding(E2, `${B} .sb-other`);
    check(`${tag}: from the end of one ending, "Take the other ending" walks the other`, !bad, bad);
    st = await look(page);
    check(`${tag}: both endings are marked seen`, st.seen === [E1, E2].join(), st.seen);
    for (let k = 0; k < endingSteps(E2).length; k++) await press(`${B} .sb-back`);
    st = await visit(forkAt, 'back');
    check(`${tag}: Back from an ending returns to the fork`, matches(st, forkAt) && st.fork, describe(st));
    await press(`${B} .sb-choose[data-ending="${E2}"]`);
    st = await visit(endingSteps(E2)[0], 'choose');
    check(`${tag}: from the fork the second button takes the other ending`, matches(st, endingSteps(E2)[0]), describe(st));
    // a panel number goes straight to its panel, on either ending
    await press(`${B} .sb-chip[data-i="${endingSteps(E1).at(-1)}"]`);
    st = await visit(endingSteps(E1).at(-1), 'chip');
    check(`${tag}: pressing a panel number goes to that panel`, matches(st, endingSteps(E1).at(-1)), describe(st));

    // 3. Keys: the arrows step, stop at the fork, and the fork is reached by Tab with its focus shown.
    if (!mobile) {
      await press(`${B} .sb-chip[data-i="${shared[0]}"]`);
      let keys = '';
      for (const i of shared.slice(1)) {
        await page.keyboard.press('ArrowRight');
        await page.waitForTimeout(120);
        const s = await look(page);
        if (!keys && !matches(s, i)) keys = `p${i + 1}: ${describe(s)}`;
      }
      await page.keyboard.press('ArrowRight');
      await page.waitForTimeout(120);
      const held = await look(page);
      const onChoice = await page.evaluate(() => document.activeElement?.classList.contains('sb-choose'));
      check(`${tag}: the right arrow walks to the fork, and there it chooses nothing but moves the focus to the first ending`, !keys && held.i === forkAt && onChoice, keys || describe(held));
      await page.keyboard.press('Enter');
      await page.waitForTimeout(150);
      st = await look(page);
      check(`${tag}: Enter on the focused ending takes it`, matches(st, endingSteps(E1)[0]), describe(st));
      await page.keyboard.press('ArrowLeft');
      await page.waitForTimeout(150);
      check(`${tag}: the left arrow goes back to the fork`, (await look(page)).i === forkAt);
      await page.locator(`${B} .sb-chip[data-i="${forkAt}"]`).focus();
      let tabs = 0;
      let reached = null;
      while (tabs < 25 && !reached) {
        await page.keyboard.press('Tab');
        tabs++;
        reached = await page.evaluate(() => {
          const a = document.activeElement;
          if (!a?.classList.contains('sb-choose')) return null;
          const cs = getComputedStyle(a);
          return { outline: cs.outlineStyle, width: parseFloat(cs.outlineWidth), visible: a.matches(':focus-visible') };
        });
      }
      check(`${tag}: the fork's buttons are reached by Tab, with the focus drawn`, !!reached && reached.visible && reached.outline !== 'none' && reached.width >= 2, `${tabs} tabs: ${JSON.stringify(reached)}`);
    }

    check(`${tag}: every panel shows its picture, or its drawn stand-in when the picture is not on the list, with its description`, !pics.length, pics.slice(0, 3).join(' | '));
    check(`${tag}: no picture is asked for that is not on the list`, asked.filter((u) => /\.(png|webp|jpe?g|avif)$/i.test(u)).every((u) => listed.some((f) => u.endsWith('/' + f))), asked.slice(0, 3).join(' '));
    check(`${tag}: the panel fits: ${mobile ? 'picture under the header, buttons at the bottom within reach of a thumb' : 'picture, plan, words and buttons all in the window'}`, !layout.fit.length, layout.fit.slice(0, 3).join(' | '));
    check(`${tag}: nothing in the panel overlaps`, !layout.overlap.size, [...layout.overlap].slice(0, 4).join(', '));
    check(`${tag}: no text is cut off or smaller than 10.5px`, !layout.cut.size && !layout.small.size, [...layout.cut, ...layout.small].slice(0, 4).join(', '));
    check(`${tag}: no sideways scroll`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    if (!mobile) check(`${tag}: on every panel the picture fills at least 55% of the board's width`, !layout.share.length, layout.share.slice(0, 3).join(', '));
    if (listed.some((f) => f.startsWith('journey-'))) check(`${tag}: every saved panel picture is cropped only in its empty margins (what it shows stays inside the frame)`, !layout.crop.length, layout.crop.slice(0, 2).join(' | '));
    if (mobile) {
      check(`${tag}: the pinned bar is solid with a rule on top, and the panel numbers, picture and plan stand above it on every panel`, !layout.dock.length, layout.dock.slice(0, 3).join(' | '));
      // at the end of the board the bar is back in the flow: the last words stand above it
      const end = await page.evaluate((B) => {
        const el = document.querySelector(B);
        scrollBy(0, el.getBoundingClientRect().bottom - innerHeight);
        const R = (e) => e.getBoundingClientRect();
        const dock = R(el.querySelector('.sb-dock'));
        const words = [...el.querySelectorAll('.sb-card > *')].filter((e) => e.offsetParent !== null);
        return { dockTop: Math.round(dock.top), wordsBottom: Math.round(Math.max(...words.map((w) => R(w).bottom))), route: Math.round(R(el.querySelector('.sb-route')).bottom) };
      }, B);
      check(`${tag}: at the end of the board nothing is hidden behind the bar`, end.wordsBottom <= end.dockTop + 1 && end.route <= end.dockTop + 1, JSON.stringify(end));
    }

    // 4. At the largest size: the detail switch, and the way on from the end of an ending.
    if (w === 1440) {
      const withDetail = steps.findIndex((s) => s.detail);
      await press(`${B} .sb-chip[data-i="${withDetail}"]`);
      const dv = () => page.locator(`${B} .jr-detail`).isVisible();
      const off = !(await dv());
      await page.locator('.bar-detail').click();
      await page.waitForTimeout(200);
      const on = await dv();
      await toBoard();
      const m = await measure(page, false);
      check(`${tag}: a panel's technical detail shows only with the detail switch, and still fits`, off && on && m.under >= -1 && !m.overlap.length && !m.cut.length, JSON.stringify({ off, on, under: m.under, overlap: m.overlap, cut: m.cut }));
      await page.locator('.bar-detail').click();
      await press(`${B} .sb-chip[data-i="${endingSteps(E2).at(-1)}"]`);
      await page.click(`${B} .sb-next`);
      await settle(page);
      check(`${tag}: "Carry on" at the end of an ending goes on to the next section`, await inView(page, `#s${ji + 2}`));
    }
    check(`${tag}: no page errors`, problems.length === 0, problems.slice(0, 3).join(' | '));
    await context.close();
  }

  // Reduced motion: a change of panel is instant.
  {
    const { page, context, problems } = await open(url, { reduced: true });
    await page.evaluate((B) => document.querySelector(B).scrollIntoView({ block: 'start' }), B);
    await page.waitForTimeout(300);
    await page.click(`${B} .sb-next`);
    const now = await page.evaluate((B) => ({ pic: getComputedStyle(document.querySelector(B + ' .sb-pic > *')).opacity, env: getComputedStyle(document.querySelector(B + ' .sb-place.is-here .sb-env')).opacity, i: document.querySelector(B).dataset.step }), B);
    check('storyboard, reduced motion: the next panel and the envelope are there at once, with no movement', now.i === String(shared[1]) && now.pic === '1' && now.env === '1', JSON.stringify(now));
    check('storyboard, reduced motion: no page errors', problems.length === 0, problems.slice(0, 3).join(' | '));
    await context.close();
  }

  // Lists served by the test itself, whatever guide/media/ holds: an empty list (every panel keeps
  // its stand-in) and a planted one (the panels it names show the image, answered by the test and
  // never written to disk; the others keep their stand-in). Any other picture file is refused.
  for (const [kind, planted] of [['empty list', []], ['planted pictures', [`${steps[0].picture}.png`, `${steps[forkAt].picture}.webp`]]]) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await context.route(new RegExp(`/media/${id}/present\\.json`), (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ pictures: planted }) }));
    await context.route(new RegExp(`/media/${id}/[\\w-]+\\.(png|webp|jpe?g|avif)$`), (r) => {
      const name = r.request().url().split('/').pop();
      return planted.includes(name) ? r.fulfill({ contentType: 'image/png', body: SB_PNG }) : r.fulfill({ status: 404, body: '' });
    });
    const page = await context.newPage();
    const problems = [];
    const asked = [];
    page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
    page.on('console', (m) => m.type() === 'error' && problems.push('console: ' + m.text()));
    page.on('request', (r) => /\/media\/.+\.(png|webp|jpe?g|avif)$/i.test(r.url()) && asked.push(r.url().split('/').pop()));
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForSelector('html.is-ready', { timeout: 15000 });
    await page.evaluate((B) => document.querySelector(B).scrollIntoView({ block: 'start' }), B);
    await page.waitForTimeout(400);
    const seenPanels = [];
    for (let i = 0; i < steps.length; i++) {
      await page.click(`${B} .sb-chip[data-i="${i}"]`);
      await page.waitForTimeout(200);
      seenPanels.push(await look(page));
    }
    const want = (i) => planted.find((f) => f.startsWith(steps[i].picture + '.'));
    const right = seenPanels.every((s, i) => (want(i) ? s.img === `media/${id}/${want(i)}` && s.imgAlt === steps[i].alt && s.imgOk : !s.img && s.art === steps[i].alt));
    const elsewhere = await page.evaluate((folder) => [...document.images].map((i) => i.getAttribute('src') || '').filter((s) => s.includes(folder)), `media/${id}/`);
    check(`storyboard, ${kind}: ${planted.length ? 'a listed picture is shown as the image, with its description; every other panel keeps its stand-in' : 'every panel shows its drawn stand-in, with its description'}`, right, JSON.stringify(seenPanels.map((s) => s.img || 'drawn')));
    check(`storyboard, ${kind}: no picture element on the page points at a file not on the list, and none is asked for`, elsewhere.every((src) => planted.some((f) => src === `media/${id}/${f}`)) && asked.every((f) => planted.includes(f)), [...asked, ...elsewhere].slice(0, 4).join(' '));
    check(`storyboard, ${kind}: no page errors`, problems.length === 0, problems.slice(0, 3).join(' | '));
    await context.close();
  }
}

// ---------- the starter kit: the plan's download link and the text the page shows ----------
// The busiest answers with the detail on: the link names the kit file for these answers, the
// server gives that file, every part of the starter rules on screen is in it, exactly and in order,
// the parts and the file name each top-level key once, and every checklist item on screen is the
// first line of the kit's item file, in the kit's order.
async function testKit(id, lesson, url) {
  const si = lesson.sections.findIndex((x) => x.type === 'situation');
  const P = `#s${lesson.sections.findIndex((x) => x.type === 'plan') + 1}`;
  const file = JSON.parse(await readFile(resolve(root, 'guide/lessons', lesson.sections[si].data), 'utf8'));
  const sit = file.situation;
  const a = SETUP_BUSIEST;
  const key = sit.questions.map((q) => `${q.id}=${[].concat(a[q.id]).join(',')}`).join('&');
  const { page, context, problems } = await open(`${url}&${key}&detail=1`);
  const got = await page.evaluate(async (P) => {
    const sec = document.querySelector(P);
    const words = (el) => {
      const c = el.cloneNode(true);
      c.querySelectorAll('.src').forEach((x) => x.remove());
      return c.textContent.replace(/⁠/g, '').replace(/\s+/g, ' ').trim();
    };
    const href = sec.querySelector('.pl-kit a[download]')?.getAttribute('href') || '';
    const res = href ? await fetch(href) : null;
    const index = await (await fetch('kit/index.json')).json();
    return { href, status: res ? res.status : 0, policy: res ? await res.text() : '', parts: [...sec.querySelectorAll('.pb-y code')].map((c) => c.textContent), items: [...sec.querySelectorAll('.ck-item .ck-text')].map(words), index };
  }, P);
  check('kit: the plan\'s "Download this policy" link names the kit file for these answers', got.href === policyPath(sit, resolveRules(file, a).policy) && got.href === `kit/${got.index.combinations[key]?.policy}`, got.href);
  let at = 0;
  const inOrder = got.parts.length > 0 && got.parts.every((t) => {
    const i = got.policy.indexOf(t + '\n', at);
    if (i < 0) return false;
    at = i + t.length;
    return true;
  });
  check('kit: the linked file is served and holds every part of the starter rules on screen, in order', got.status === 200 && inOrder, `${got.status} ${got.parts.length} parts`);
  // the parts on screen, one after another, open each top-level key once (OpenShell refuses a
  // repeated key, PL2), and so does the file
  const tops = (s) => s.split('\n').map((l) => /^([A-Za-z0-9_.-]+):/.exec(l)).filter(Boolean).map((m) => m[1]);
  const once = (ks) => ks.length > 0 && new Set(ks).size === ks.length;
  const shown = tops(got.parts.join('\n'));
  check('kit: the starter rules on screen and in the file name each top-level key once', once(shown) && once(tops(got.policy)) && shown.includes('network_policies'), shown.join(' '));
  const hit = got.index.combinations[key];
  const ids = hit ? got.index.checklist.lists[hit.checklist].map((n) => got.index.checklist.items[n]) : [];
  const firstLines = await Promise.all(ids.map(async (ck) => (await readFile(resolve(root, 'guide/kit/checklist', `${ck}.md`), 'utf8')).split('\n')[0]));
  check('kit: the checklist on screen is the kit\'s checklist for these answers, item for item', got.items.length > 0 && JSON.stringify(got.items.map((t) => `- [ ] ${t}`)) === JSON.stringify(firstLines), `${got.items.length} on screen, ${firstLines.length} in the kit`);
  check('kit: no page errors', problems.length === 0, problems.slice(0, 3).join(' | '));
  await context.close();
}

// ---------- the situation and the plan ----------
// The setup leads the eye one step at a time: the start, one question, your system. At the four
// sizes the steps are walked by clicks, by keys and by taps, each with its own set of answers, and
// the plan at the end is compared with src/rules.js for those answers. On each step exactly one
// filled button is on screen, and it is the heaviest control there (PROMINENCE).
// the answers that draw the most boxes
const SETUP_BUSIEST = { where: 'kubernetes', who: 'team', meets: 'strangers', reach: ['model-api', 'code-host', 'registry', 'internal'], model: 'local', audit: 'yes' };
// two more sets, each different from the defaults on most questions
const SETUP_SETS = [
  SETUP_BUSIEST,
  { where: 'microvm', who: 'me', meets: 'strangers', reach: ['nothing'], model: 'local', audit: 'yes' },
  { where: 'podman', who: 'team', meets: 'own', reach: ['code-host', 'registry'], model: 'hosted', audit: 'no' },
];
// The controls of one section that are in the window, each with its weight: its fill and its
// border, each counted by its area times how far its colour stands from what is behind it
// (contrast ratio - 1). A filled button is a `.btn` that is not `.btn-quiet`.
const PROMINENCE = (S) => {
  const rgb = (c) => {
    let m = /^rgba?\(([^)]+)\)/.exec(c);
    if (m) {
      const v = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
      return [v[0], v[1], v[2], v.length > 3 ? v[3] : 1];
    }
    m = /^color\(srgb ([^)]+)\)/.exec(c);
    if (m) {
      const v = m[1].split(/[\s/]+/).filter(Boolean).map(Number);
      return [v[0] * 255, v[1] * 255, v[2] * 255, v.length > 3 ? v[3] : 1];
    }
    return [0, 0, 0, 0];
  };
  const over = (f, b) => [0, 1, 2].map((i) => f[i] * f[3] + b[i] * (1 - f[3])).concat(1);
  const lum = (c) => {
    const f = (x) => ((x /= 255) <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
    return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
  };
  const ratio = (a, b) => {
    const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
    return (x + 0.05) / (y + 0.05);
  };
  // the colour behind an element: the fills of its ancestors, laid from the page up
  const behind = (el) => {
    const chain = [];
    for (let e = el.parentElement; e; e = e.parentElement) chain.push(rgb(getComputedStyle(e).backgroundColor));
    let c = [255, 255, 255, 1];
    for (const f of chain.reverse()) if (f[3] > 0) c = over(f, c);
    return c;
  };
  const bar = document.querySelector('.bar').getBoundingClientRect().bottom;
  const shown = (e) => {
    const r = e.getBoundingClientRect();
    const cs = getComputedStyle(e);
    return e.offsetParent !== null && r.width > 0 && r.height > 0 && cs.visibility === 'visible' && Number(cs.opacity) > 0.05;
  };
  const inWindow = (e) => {
    const r = e.getBoundingClientRect();
    return r.bottom > bar + 1 && r.top < innerHeight - 1 && r.right > 0 && r.left < innerWidth;
  };
  const weigh = (e) => {
    const cs = getComputedStyle(e);
    const r = e.getBoundingClientRect();
    const back = behind(e);
    const fill = over(rgb(cs.backgroundColor), back);
    const edge = over(rgb(cs.borderTopColor), back);
    const border = ((parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.borderBottomWidth) || 0)) * r.width + ((parseFloat(cs.borderLeftWidth) || 0) + (parseFloat(cs.borderRightWidth) || 0)) * r.height;
    return Math.round(r.width * r.height * (ratio(fill, back) - 1) + border * (ratio(edge, back) - 1));
  };
  const primary = (e) => e.classList.contains('btn') && !e.classList.contains('btn-quiet') && !e.disabled;
  const all = [...document.querySelector(S).querySelectorAll('button, a[href], input, select, [role="radio"], [role="checkbox"]')].filter(shown);
  const name = (e) => [...e.classList].filter((c) => c !== 'btn').join('.') || e.tagName.toLowerCase();
  return {
    primaries: all.filter(primary).map(name),
    shown: all.filter(inWindow).map((e) => ({ name: name(e), w: weigh(e), primary: primary(e) })).sort((a, b) => b.w - a.w),
  };
};
async function testSetup(id, lesson, url) {
  const si = lesson.sections.findIndex((x) => x.type === 'situation');
  const pi = lesson.sections.findIndex((x) => x.type === 'plan');
  const file = JSON.parse(await readFile(resolve(root, 'guide/lessons', lesson.sections[si].data), 'utf8'));
  const threats = pi >= 0 ? JSON.parse(await readFile(resolve(root, 'guide/lessons', lesson.sections[pi].threats), 'utf8')) : null;
  const sit = file.situation;
  const qs = sit.questions;
  const S = `#s${si + 1}`;
  const P = `#s${pi + 1}`;
  const layerIds = lesson.parts.map((p) => p.id);
  const labelOf = (q, a) => [].concat(a[q.id]).map((c) => q.choices.find((x) => x.id === c).label).join(' + ');
  const drawnFor = (a) => [...resolveRules(file, a).nodes.values()].filter((n) => n.visible).map((n) => n.id).sort().join(',');

  // What is on screen, read the way a reader sees it.
  const look = (page) =>
    page.evaluate(({ S, P }) => {
      const txt = (sel) => (document.querySelector(sel)?.textContent || '').replace(/\s+/g, ' ').trim();
      const a = document.activeElement;
      return {
        url: location.search,
        step: [...document.querySelectorAll(S + ' .sit-step')].filter((e) => !e.hidden && e.offsetParent !== null).map((e) => e.dataset.step).join(','),
        focus: a ? [...a.classList].filter((c) => c !== 'btn' && c !== 'btn-quiet').join('.') || a.tagName : '',
        count: txt(S + ' .qz-count'),
        nodes: [...new Set([...document.querySelectorAll(S + ' .sit-plan [data-node]')].map((b) => b.dataset.node))].sort().join(','),
        inked: [...document.querySelectorAll(S + ' .sp-lay.is-changed')].map((b) => b.dataset.part),
        change: txt(S + ' .qz-change'),
        tabs: [...document.querySelectorAll(S + ' .sit-sum-a b')].map((b) => b.textContent.trim()),
        checked: [...document.querySelectorAll(S + ' .chip[aria-checked="true"]')].map((b) => b.dataset.id),
        answers: txt(P + ' .pl-answers'),
        checklist: document.querySelectorAll(P + ' .ck-item').length,
        risks: [...document.querySelectorAll(P + ' .rk')].map((r) => r.dataset.risk + ':' + [...r.classList].find((c) => c.startsWith('rk--')).slice(4)),
        why: [...document.querySelectorAll(P + ' .wy')].map((w) => w.dataset.rule),
        undef: document.body.innerText.includes('undefined'),
        scrollY: Math.round(scrollY),
        wide: document.documentElement.scrollWidth <= innerWidth + 1,
      };
    }, { S, P });
  // What step 2 shows: one card in the window, its parts apart, no text out of it, nothing of the
  // plan, the tour or the row of answers.
  const card = (page) =>
    page.evaluate((S) => {
      const R = (e) => e.getBoundingClientRect();
      const hit = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
      const shown = (e) => !!e && e.offsetParent !== null && R(e).width > 0 && R(e).height > 0;
      const p = document.querySelector(S + ' .qz-panel');
      const pr = R(p);
      const parts = [...p.querySelectorAll('.qz-top, .sit-pic, .qz-ask, .qz-chips, .qz-note, .qz-change, .qz-nav')].filter(shown);
      const over = [];
      for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) if (hit(R(parts[i]), R(parts[j]))) over.push(`${parts[i].className}/${parts[j].className}`);
      const out = [...p.querySelectorAll('*')].filter((e) => shown(e) && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && (R(e).left < pr.left - 1 || R(e).right > pr.right + 1)).map((e) => e.className || e.tagName);
      const cut = [...p.querySelectorAll('.chip, .qz-count, .btn')].filter((e) => shown(e) && e.scrollWidth > e.clientWidth + 1).map((e) => e.className);
      const bar = R(document.querySelector('.bar')).bottom;
      const ask = R(p.querySelector('.qz-ask'));
      return {
        top: Math.round(pr.top - bar),
        bottom: Math.round(innerHeight - pr.bottom),
        askIn: ask.top >= bar - 1 && ask.bottom <= innerHeight + 1,
        over,
        out,
        cut,
        // the words under the picture are one quiet line of text, not controls
        words: p.querySelectorAll('.sp-words button').length,
        others: [S + ' .sit-plan', S + ' .sit-tour', S + ' .sit-sum', S + ' .sit-read', S + ' .qz-tab', S + ' .sit-start'].filter((q) => [...document.querySelectorAll(q)].some(shown)),
      };
    }, S);
  // On a phone a step can be taller than the screen: the reader scrolls on to its button, and the
  // button is measured where the reader finds it.
  const prominent = async (page, mobile = false) => {
    if (mobile) {
      await page.evaluate((S) => [...document.querySelectorAll(S + ' .btn:not(.btn-quiet)')].find((b) => b.offsetParent !== null && getComputedStyle(b).visibility === 'visible')?.scrollIntoView({ block: 'nearest' }), S);
      await page.waitForTimeout(150);
    }
    const p = await page.evaluate(PROMINENCE, S);
    const top = p.shown[0];
    const ok = p.primaries.length === 1 && !!top && top.primary && top.name === p.primaries[0] && top.w >= 1.5 * ((p.shown[1] && p.shown[1].w) || 0);
    return { ok, p: { primaries: p.primaries, top: p.shown.slice(0, 3) } };
  };
  // Step 3: the answers and the whole plan in the window (on a wide screen), and nothing in the
  // plan overlapping, cut or smaller than 14px.
  const yours = (page) =>
    page.evaluate((S) => {
      const out = { overlap: [], cut: [], small: [], outside: [] };
      const R = (e) => e.getBoundingClientRect();
      const hit = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2;
      const shown = (e) => e.offsetParent && R(e).width > 0;
      const frame = document.querySelector(S + ' .sit-frame');
      const fr = R(frame);
      const boxes = [...document.querySelectorAll(S + ' .sit-plan .pn')].filter(shown);
      for (let i = 0; i < boxes.length; i++) {
        const a = R(boxes[i]);
        if (a.left < fr.left - 1 || a.right > fr.right + 1) out.outside.push(boxes[i].dataset.node);
        // every line of words in the box stays inside it (the hand-lettered flags sit on its edge by design)
        for (const t of boxes[i].querySelectorAll('*')) {
          if (!shown(t) || getComputedStyle(t).position === 'absolute' || t.closest('.pn-flag')) continue;
          const r = R(t);
          if (r.left < a.left - 1 || r.right > a.right + 1 || r.top < a.top - 1 || r.bottom > a.bottom + 1) out.cut.push(boxes[i].dataset.node + ':' + t.className);
        }
        for (let j = i + 1; j < boxes.length; j++) if (hit(a, R(boxes[j]))) out.overlap.push(boxes[i].dataset.node + '/' + boxes[j].dataset.node);
        for (const t of boxes[i].querySelectorAll('*')) {
          if (!shown(t) || ![...t.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
          if (parseFloat(getComputedStyle(t).fontSize) < 14) out.small.push(boxes[i].dataset.node + ':' + t.className);
        }
      }
      // zone names on their borders do not cover a box
      for (const lg of [...document.querySelectorAll(S + ' .sit-plan .pz-legend')].filter(shown)) for (const b of boxes) if (hit(R(lg), R(b))) out.overlap.push('legend ' + lg.dataset.node + '/' + b.dataset.node);
      // the answers above: no two overlap, none runs out of the window or out of itself
      const sum = [...document.querySelectorAll(S + ' .sit-sum-a')];
      for (let i = 0; i < sum.length; i++) {
        if (R(sum[i]).right > innerWidth + 1 || sum[i].scrollWidth > sum[i].clientWidth + 1) out.cut.push('answer ' + (i + 1));
        for (let j = i + 1; j < sum.length; j++) if (hit(R(sum[i]), R(sum[j]))) out.overlap.push(`answer ${i + 1}/${j + 1}`);
      }
      const bar = R(document.querySelector('.bar')).bottom;
      const fig = document.querySelector(S + ' .sit-fig');
      const head = document.querySelector(S + ' .sit-sum');
      return {
        ...out,
        mode: document.querySelector(S + ' .sit-plan').dataset.mode,
        frameScrolls: frame.scrollHeight > frame.clientHeight + 1,
        fig: [Math.round(R(fig).top - bar), Math.round(innerHeight - R(fig).bottom)],
        sum: [Math.round(R(head).top - bar), Math.round(innerHeight - R(head).bottom)],
        boxes: boxes.length,
      };
    }, S);
  const tabTo = async (page, sel, max = 16) => {
    for (let k = 0; k < max; k++) {
      if (await page.evaluate((sel) => !!document.activeElement && document.activeElement.matches(sel), sel)) return true;
      await page.keyboard.press('Tab');
    }
    return page.evaluate((sel) => !!document.activeElement && document.activeElement.matches(sel), sel);
  };
  const isOn = async (page, c) => (await page.getAttribute(`${S} .chip[data-id="${c}"]`, 'aria-checked')) === 'true';
  const toStep1 = async (page) => {
    await page.evaluate((S) => document.querySelector(S).scrollIntoView({ block: 'start' }), S);
    await page.waitForTimeout(800);
  };

  // Walk the six questions from the start button to "your system", the way `how` says, giving the
  // answers `a`. Each new question must take the focus at its heading; the first and a middle one
  // are measured.
  async function walk(page, a, how, tag, mobile) {
    const bad = [];
    const press = async (sel) => {
      if (how === 'tap') await page.locator(sel).tap();
      else if (how === 'click') await page.click(sel);
      else {
        if (!(await tabTo(page, sel))) bad.push(`no Tab reaches ${sel}`);
        await page.keyboard.press('Enter');
      }
      await page.waitForTimeout(150);
    };
    if (how === 'keys') await page.focus(`${S} .sit-go`);
    await press(`${S} .sit-go`);
    await page.waitForTimeout(800);
    for (let i = 0; i < qs.length; i++) {
      const q = qs[i];
      const want = [].concat(a[q.id]);
      const l = await look(page);
      if (l.step !== 'ask' || l.count.indexOf(`Question ${i + 1} of ${qs.length}`) !== 0 || l.focus !== 'qz-ask') bad.push(`question ${i + 1}: ${JSON.stringify({ step: l.step, count: l.count, focus: l.focus })}`);
      if (i === 0 || i === 3) {
        const c = await card(page);
        const pr = await prominent(page, mobile);
        const fits = mobile ? c.askIn : c.top >= -1 && c.bottom >= -1;
        check(`setup ${tag}, step 2 (question ${i + 1}): one card, ${mobile ? 'its question in view' : 'the whole of it in the window'}, its parts apart, no text cut or outside it; no plan, tour or row of answers`, fits && !c.over.length && !c.out.length && !c.cut.length && !c.others.length && !c.words, JSON.stringify(c));
        check(`setup ${tag}, step 2 (question ${i + 1}): exactly one filled button, and it is the heaviest control in the window`, pr.ok, JSON.stringify(pr.p));
      }
      if (how === 'keys') {
        // Tab from the heading into the choices; the arrow keys pick in a single question, the
        // space bar ticks in a multiple one
        if (!(await tabTo(page, `${S} .chip`, 4))) bad.push(`question ${i + 1}: Tab from the heading does not reach a choice`);
        if (!q.multi) {
          for (let k = 0; k < q.choices.length && !(await isOn(page, want[0])); k++) {
            await page.keyboard.press('ArrowDown');
            await page.waitForTimeout(120);
          }
        } else {
          for (const c of q.choices) {
            await tabTo(page, `${S} .chip[data-id="${c.id}"]`, 3);
            if (want.includes(c.id) !== (await isOn(page, c.id))) {
              await page.keyboard.press('Space');
              await page.waitForTimeout(120);
            }
          }
        }
      } else {
        for (const c of q.multi ? q.choices.map((x) => x.id) : want) {
          if (want.includes(c) === (await isOn(page, c))) continue;
          if (how === 'tap') await page.locator(`${S} .chip[data-id="${c}"]`).tap();
          else await page.click(`${S} .chip[data-id="${c}"]`);
          await page.waitForTimeout(120);
        }
      }
      const got = (await look(page)).checked;
      if (got.join() !== want.join()) bad.push(`question ${i + 1}: chose ${got} not ${want}`);
      await press(i < qs.length - 1 ? `${S} .qz-next` : `${S} .qz-done`);
      await page.waitForTimeout(700);
    }
    return bad;
  }
  // Step 3 for the answers `a`: the address, the row of answers, the plan as src/rules.js draws it,
  // the plan section below, and the risks with their levels.
  async function atYours(page, a, tag, what) {
    const l = await look(page);
    const rb = resolveRules(file, a);
    check(`setup ${tag}: ${what} reaches "your system", its heading has the focus, and the address holds the answers`, l.step === 'yours' && l.focus === 'sit-sum-h' && qs.every((q) => (new URLSearchParams(l.url).get(q.id) || [].concat(sit.default[q.id]).join(',')) === [].concat(a[q.id]).join(',')), JSON.stringify({ step: l.step, focus: l.focus, url: l.url }));
    check(`setup ${tag}: ${what}: the row of answers, the plan of the whole system and the plan section are those src/rules.js gives for these answers`, l.tabs.join('|') === qs.map((q) => labelOf(q, a)).join('|') && l.nodes === drawnFor(a) && qs.every((q) => l.answers.includes(labelOf(q, a))) && l.checklist === rb.checklist.length, JSON.stringify({ tabs: l.tabs, nodes: l.nodes.split(',').length, want: drawnFor(a).split(',').length, checklist: [l.checklist, rb.checklist.length] }));
    if (threats) {
      const rank = (r) => ['higher', 'same', 'lower'].indexOf(r.split(':')[1]);
      const sorted = l.risks.every((r, i, all) => !i || rank(all[i - 1]) <= rank(r));
      check(`setup ${tag}: ${what}: all ${threats.items.length} risks are listed with this setup's level, higher first`, l.risks.length === threats.items.length && sorted && l.risks.every((r) => r.split(':')[1] === (rb.level.get(r.split(':')[0]) || 'same')), l.risks.join(' '));
    }
    return l;
  }

  // the size, how the questions are answered there, and which set of answers
  const MODES = [
    [1440, 900, 'click', 0],
    [1366, 650, 'keys', 1],
    [1280, 580, 'click', 2],
    [390, 844, 'tap', 2],
  ];
  for (const [w, hgt, how, set] of MODES) {
    const mobile = how === 'tap';
    const tag = mobile ? '390 x 844' : `${w} x ${hgt}`;
    const { page, context, problems } = await open(url, { mobile });
    if (!mobile) await page.setViewportSize({ width: w, height: hgt });
    await page.waitForTimeout(300);

    // ----- step 1: the start picture, its sentence and one button, the button in view on arrival
    await toStep1(page);
    const s1 = await look(page);
    const go = await page.evaluate((S) => {
      const r = document.querySelector(S + ' .sit-go').getBoundingClientRect();
      const bar = document.querySelector('.bar').getBoundingClientRect().bottom;
      return { inView: r.top >= bar - 1 && r.bottom <= innerHeight + 1, text: document.querySelector(S + ' .sit-go').textContent.trim() };
    }, S);
    if (mobile) {
      await page.evaluate((S) => document.querySelector(S + ' .sit-start').scrollIntoView({ block: 'start' }), S);
      await page.waitForTimeout(400);
      go.inView = await page.evaluate((S) => document.querySelector(S + ' .sit-go').getBoundingClientRect().bottom <= innerHeight + 1, S);
    }
    check(`setup ${tag}, step 1: only the start is shown, and "${go.text}" is ${mobile ? 'on the same screen as the start picture' : 'in the window when the section is reached'}`, s1.step === 'start' && /^Start the \w+ questions/.test(go.text) && go.inView, JSON.stringify([s1.step, go]));
    let pr = await prominent(page);
    check(`setup ${tag}, step 1: exactly one filled button, and it is the heaviest control in the window`, pr.ok, JSON.stringify(pr.p));

    // ----- the first answer, at each size: the address, the inked layers, the one line on what
    // changed in the plan, and the plan section below
    {
      if (mobile) await page.locator(`${S} .sit-go`).tap();
      else await page.click(`${S} .sit-go`);
      await page.waitForTimeout(800);
      const before = await look(page);
      check(`setup ${tag}: "Start" opens question 1 with the default answer chosen and the focus on its heading`, before.step === 'ask' && before.checked.join() === [].concat(sit.default[qs[0].id]).join() && before.focus === 'qz-ask' && !before.change, JSON.stringify(before));
      const q0 = qs[0];
      const pickId = q0.choices[q0.choices.length - 1].id;
      if (mobile) await page.locator(`${S} .chip[data-id="${pickId}"]`).tap();
      else await page.click(`${S} .chip[data-id="${pickId}"]`);
      await page.waitForTimeout(400);
      const after = await look(page);
      const a1 = { ...sit.default, [q0.id]: pickId };
      const r0 = resolveRules(file, sit.default);
      const r1 = resolveRules(file, a1);
      const d = diffRules(r0, r1, layerIds);
      check(`setup ${tag}: choosing an answer puts it in the address`, new URLSearchParams(after.url).get(q0.id) === pickId, after.url);
      check(`setup ${tag}: the line under the picture inks the layers the answer changed`, after.inked.sort().join() === [...d.layers].sort().join(), `${after.inked} vs ${[...d.layers]}`);
      const named = d.items.filter((it) => it.type !== 'rebuilt').slice(0, 3).map((it) => {
        const n = (it.type === 'gone' ? r0 : r1).nodes.get(it.id);
        return it.type === 'relabel' ? r1.edges.find((e) => e.id === it.id).label : it.type === 'renamed' ? n.name : shortName(n.name);
      });
      check(`setup ${tag}: one short line says what the answer changed in the plan, from the change list`, /^Your plan now:/.test(after.change) && named.every((n) => after.change.includes(n)), `${after.change.slice(0, 160)} | want ${named.join(' / ')}`);
      const chosen = q0.choices.find((c) => c.id === pickId).label;
      check(`setup ${tag}: the plan section below changes with it`, after.answers.includes(chosen) && after.checklist === r1.checklist.length && after.why.join() !== before.why.join(), `${after.checklist} vs ${r1.checklist.length}`);
      if (!mobile) {
        // an arrow key picks the next answer to question 2, and the focus stays on the answer
        await page.click(`${S} .qz-next`);
        await page.waitForTimeout(700);
        const q1 = qs[1];
        const on = [].concat(sit.default[q1.id])[0];
        await page.focus(`${S} .chip[data-id="${on}"]`);
        await page.keyboard.press('ArrowRight');
        await page.waitForTimeout(300);
        const next1 = q1.choices[(q1.choices.findIndex((c) => c.id === on) + 1) % q1.choices.length].id;
        check(`setup ${tag}: an arrow key picks the next answer to question 2 and keeps the focus on it`, new URLSearchParams(page.url().split('?')[1]).get(q1.id) === next1 && (await page.evaluate((id) => document.activeElement?.dataset?.id === id, next1)), page.url());
        // Back goes to question 1, and Back again to the start
        await page.click(`${S} .qz-back`);
        await page.waitForTimeout(600);
        const b1 = await look(page);
        await page.click(`${S} .qz-back`);
        await page.waitForTimeout(600);
        const b0 = await look(page);
        check(`setup ${tag}: Back goes to the question before, and from question 1 to the start`, b1.step === 'ask' && b1.count.startsWith('Question 1 of') && b0.step === 'start' && b0.focus === 'sit-go', JSON.stringify([b1.count, b0.step, b0.focus]));
      }
    }

    // ----- the six questions, by clicks, keys or taps, with this size's set of answers
    await page.goto(url);
    await page.waitForSelector('html.is-ready');
    await page.waitForTimeout(500);
    await toStep1(page);
    const a = SETUP_SETS[set];
    const bad = await walk(page, a, how, tag, mobile);
    const by = how === 'tap' ? 'taps' : how;
    check(`setup ${tag}: answering the six questions by ${by} moves one question at a time, each taking the focus at its heading`, !bad.length, bad.slice(0, 3).join(' || '));
    await page.waitForTimeout(400);
    const l3 = await atYours(page, a, tag, `answering by ${by}`);
    pr = await prominent(page);
    check(`setup ${tag}, step 3: exactly one filled button ("Take the tour"), and it is the heaviest control in the window`, pr.ok && pr.p.primaries[0] === 'tour-go', JSON.stringify(pr.p));
    const m = await yours(page);
    if (!mobile) check(`setup ${tag}, step 3: the answers and the whole plan are inside the window, below the header`, m.fig[0] >= -1 && m.fig[1] >= -1 && m.sum[0] >= -1, JSON.stringify([m.fig, m.sum]));
    check(`setup ${tag}, step 3: no box of the plan overlaps another or leaves its frame, and no answer overlaps another${m.frameScrolls ? ' (the plan scrolls in its frame)' : ''}`, !m.overlap.length && !m.outside.length, JSON.stringify([m.overlap.slice(0, 4), m.outside]));
    check(`setup ${tag}, step 3: no text in the plan or the answers is cut off`, !m.cut.length, m.cut.slice(0, 5).join(' '));
    check(`setup ${tag}, step 3: every word inside a box is 14px or more`, !m.small.length, m.small.slice(0, 4).join(' '));
    if (set === 0) {
      check(`setup ${tag}: no line of the plan says "undefined"`, !l3.undef);
      const tech = await page.evaluate((re) => ({ codes: [...document.querySelectorAll('.sec code')].filter((c) => c.offsetParent).length, text: (document.body.innerText.match(new RegExp(re)) || [''])[0] }), SHOWN_TECHNICAL.source);
      check(`setup ${tag}: in the busiest setup, nothing technical is on screen at the first depth`, !tech.codes && !tech.text, JSON.stringify(tech));
    }

    // ----- change one answer from the row of answers: its question, then back to your system
    const i2 = 1;
    const q2 = qs[i2];
    const other = q2.choices.find((x) => ![].concat(a[q2.id]).includes(x.id)).id;
    const b = { ...a, [q2.id]: other };
    {
      const sel = `${S} .sit-sum-a[data-i="${i2}"]`;
      if (mobile) await page.locator(sel).tap();
      else await page.click(sel);
      await page.waitForTimeout(800);
      const l = await look(page);
      const c = await card(page);
      const p2 = await prominent(page, mobile);
      if (mobile) await page.locator(`${S} .chip[data-id="${other}"]`).tap();
      else await page.click(`${S} .chip[data-id="${other}"]`);
      await page.waitForTimeout(300);
      if (mobile) await page.locator(`${S} .qz-done`).tap();
      else await page.click(`${S} .qz-done`);
      await page.waitForTimeout(800);
      check(`setup ${tag}: an answer in the row opens its question (focus on the heading, one filled button: "See my system")`, l.step === 'ask' && l.count.startsWith(`Question ${i2 + 1} of`) && l.focus === 'qz-ask' && c.askIn && p2.ok && p2.p.primaries[0] === 'qz-done', JSON.stringify([l.step, l.count, l.focus, p2.p]));
      await atYours(page, b, tag, 'changing an answer from the row, then "See my system",');
    }

    // ----- the address round-trips: a shared link opens at your system, without moving the page
    {
      const there = page.url();
      const mine = await look(page);
      const again = await context.newPage();
      const errs = [];
      again.on('pageerror', (e) => errs.push(e.message));
      await again.goto(there);
      await again.waitForSelector('html.is-ready');
      await again.waitForTimeout(500);
      const back = await look(again);
      check(`setup ${tag}: a shared link opens at "your system" with every answer, the plan and the plan section restored`, back.step === 'yours' && back.scrollY < 5 && back.tabs.join('|') === mine.tabs.join('|') && back.nodes === drawnFor(b) && back.answers === mine.answers && back.checklist === mine.checklist && !errs.length, JSON.stringify({ step: back.step, y: back.scrollY, tabs: back.tabs, errs }));
      await again.close();
    }

    if (!mobile && set === 0) {
      // ----- the detail: the starter rules as text, with each part explained; the plan still fits
      const rb = resolveRules(file, b);
      const pol = `${P} .pb-y`;
      check(`setup ${tag}: at the first depth the starter rules are said in words, not shown as text`, (await page.locator(`${P} .pb-lead`).count()) > 0 && !(await page.locator(pol).first().isVisible()));
      await page.locator('.bar-detail').click();
      await page.waitForTimeout(300);
      check(`setup ${tag}: with the detail on, the rules file is shown with every part explained`, (await page.locator(pol).first().isVisible()) && (await page.locator(`${P} .pb-toks dt`).count()) >= rb.policy.length);
      await page.evaluate((S) => document.querySelector(S + ' .sit-yours').scrollIntoView({ block: 'start' }), S);
      await page.waitForTimeout(500);
      const md = await yours(page);
      check(`setup ${tag}, detail on: nothing in the plan overlaps or is cut`, !md.overlap.length && !md.cut.length && !md.outside.length, JSON.stringify([md.overlap.slice(0, 3), md.cut.slice(0, 3)]));
      await page.locator('.bar-detail').click();
      await page.waitForTimeout(300);
    }

    // ----- on a phone, a tap on a place in the plan reads it out beneath it
    if (mobile) {
      const tile = page.locator(`${S} .sit-plan .nt`).first();
      await tile.scrollIntoViewIfNeeded();
      await tile.tap();
      await page.waitForTimeout(300);
      check('setup mobile: the plan is drawn as nested tiles, and tapping a place in it reads it out beneath it', (await page.locator(`${S} .sit-read.is-pinned`).count()) === 1 && m.mode === 'nested', m.mode);
    }

    // ----- start again: the defaults, the start, and its button has the focus
    if (mobile) await page.locator(`${S} .q-reset`).tap();
    else await page.click(`${S} .q-reset`);
    await page.waitForTimeout(800);
    const r = await look(page);
    check(`setup ${tag}: "Start again" goes back to the start with the default answers, and out of the address`, r.step === 'start' && r.focus === 'sit-go' && qs.every((q) => !new URLSearchParams(r.url).has(q.id)), JSON.stringify([r.step, r.focus, r.url]));
    check(`setup ${tag}: no sideways scroll at any step`, r.wide && l3.wide && s1.wide);
    check(`setup ${tag}: no page errors`, problems.length === 0, problems.slice(0, 3).join(' | '));
    await context.close();
  }

  // a shared link with ids nobody knows is cleaned, not obeyed
  {
    const { page, context, problems } = await open(`${url}&where=floppy&reach=registry,warp,model-api&audit=<b>`);
    const a = await look(page);
    const p = new URLSearchParams(a.url);
    check('setup: unknown answers in the address are dropped and the defaults kept', a.step === 'yours' && p.get('where') === null && a.tabs[0] === labelOf(qs[0], sit.default) && a.tabs[qs.findIndex((x) => x.id === 'reach')] === labelOf(qs.find((x) => x.id === 'reach'), { reach: ['model-api', 'registry'] }), JSON.stringify(a.tabs));
    check('setup (address): no page errors', problems.length === 0, problems.slice(0, 3).join(' | '));
    await context.close();
  }
}

// ---------- the setup under the pointer: the plan holds still, and the reading changes once ----------
// The author saw a box of the plan blink while the pointer rested on it. The reading under the plan
// grew, so the plan's frame grew shorter and the reading came up under the pointer; the pointer had
// "left" the box, the reading went back to its resting text, the frame grew again, and round it went,
// every frame. Here, on "your system" (step 3), every box and zone name is pointed at and held for
// 1.5 s, the pointer is moved from box to neighbouring box, and the answers, the whole plan and the
// reading are looked for on one screen. The reading is watched from outside (a MutationObserver), not
// through the page's code. A link with the answers opens the section at step 3.
async function testSetupHover(id, lesson, url) {
  const si = lesson.sections.findIndex((x) => x.type === 'situation');
  const S = `#s${si + 1}`;
  const file = JSON.parse(await readFile(resolve(root, 'guide/lessons', lesson.sections[si].data), 'utf8'));
  const qs = file.situation.questions;
  const addr = (a) => qs.map((q) => `${q.id}=${[].concat(a[q.id]).join(',')}`).join('&');
  const toSit = async (page) => {
    await page.evaluate((sel) => document.querySelector(sel).scrollIntoView({ block: 'start' }), `${S} .sit-yours`);
    await page.waitForTimeout(600);
  };
  const atStep3 = `${url}&${addr(file.situation.default)}`;
  // the reading's text after every change of it
  const watch = (page) =>
    page.evaluate((S) => {
      const read = document.querySelector(S + ' .sit-read');
      window.__reads = [];
      new MutationObserver(() => window.__reads.push(read.textContent.replace(/\s+/g, ' ').trim())).observe(read, { childList: true, subtree: true, characterData: true });
    }, S);
  const readText = (page) => page.evaluate((S) => document.querySelector(S + ' .sit-read').textContent.replace(/\s+/g, ' ').trim(), S);
  // What is on one screen at once: the answers, every box and zone name of the plan, inside its
  // frame with nothing scrolled, and the reading; and nothing of one runs into another.
  const together = (page) =>
    page.evaluate((S) => {
      const R = (e) => e.getBoundingClientRect();
      const top = R(document.querySelector('.bar')).bottom;
      const inView = (e) => {
        const r = R(e);
        return r.width > 0 && r.height > 0 && r.top >= top - 1 && r.bottom <= innerHeight + 1 && r.left >= -1 && r.right <= innerWidth + 1;
      };
      const hit = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
      const frame = document.querySelector(S + ' .sit-frame');
      const fr = R(frame);
      const inFrame = (e) => {
        const r = R(e);
        return r.top >= fr.top - 1 && r.bottom <= fr.bottom + 1 && r.left >= fr.left - 1 && r.right <= fr.right + 1;
      };
      const plan = [...document.querySelectorAll(S + ' .sit-plan [data-node]')];
      const read = document.querySelector(S + ' .sit-read');
      const q = document.querySelector(S + ' .sit-sum');
      const words = [...document.querySelectorAll(S + ' .sit-plan .pn-name')];
      // how big a box's words look on screen, after any scaling of the plan
      const looks = words.length ? Math.min(...words.map((w) => (parseFloat(getComputedStyle(w).fontSize) * R(w).height) / (w.offsetHeight || 1))) : 0;
      const over = [];
      for (const [a, b] of [[read, frame], [read, q], [frame, q]]) if (a && b && hit(R(a), R(b))) over.push(`${a.className.split(' ')[0]}/${b.className.split(' ')[0]}`);
      return {
        answers: inView(q),
        planOut: plan.filter((b) => !inView(b) || !inFrame(b)).map((b) => b.dataset.node),
        planScrolled: frame.scrollTop,
        read: inView(read),
        over,
        // a line of the reading that runs out of it sideways
        cut: [...read.querySelectorAll('p, li, h4, b, code')].filter((t) => t.offsetParent && R(t).right > R(read).right + 1).map((t) => t.className || t.tagName),
        looks: Math.round(looks * 10) / 10,
      };
    }, S);

  for (const [w, hgt] of [[1440, 900], [1366, 650], [1280, 580], [1024, 768]]) {
    const tag = `${w} x ${hgt}`;
    const wide = w >= 1100;
    const { page, context, problems } = await open(atStep3);
    await page.setViewportSize({ width: w, height: hgt });
    await page.waitForTimeout(300);
    await toSit(page);

    // ----- one screen: the answers, the whole plan and the reading
    if (wide) {
      for (const [name, answers] of [['default answers', null], ['busiest answers', SETUP_BUSIEST]]) {
        if (answers) {
          await page.goto(`${url}&${addr(answers)}`);
          await page.waitForSelector('html.is-ready');
          await page.waitForTimeout(600);
          await toSit(page);
        }
        const t = await together(page);
        check(`setup hover ${tag}, ${name}: the answers, the whole plan (every box, none scrolled away) and the reading are on screen together, none over another (box words look ${t.looks}px)`, t.answers && !t.planOut.length && !t.planScrolled && t.read && !t.over.length && !t.cut.length, JSON.stringify(t));
      }
      await page.goto(atStep3);
      await page.waitForSelector('html.is-ready');
      await page.waitForTimeout(600);
      await toSit(page);
    }

    // ----- point at each box and zone name, and hold still for 1.5 s
    await watch(page);
    const rest = await readText(page);
    const targets = await page.evaluate((S) => [...document.querySelectorAll(S + ' .sit-plan [data-node]')].map((b) => `${S} .sit-plan [data-node="${b.dataset.node}"]`), S);
    const bad = [];
    for (const sel of targets) {
      await page.mouse.move(2, hgt - 2);
      await page.waitForTimeout(220);
      // below 1100 px the plan is in the page: a reader scrolls to the box first
      await page.evaluate((sel) => document.querySelector(sel).scrollIntoView({ block: 'nearest' }), sel);
      await page.waitForTimeout(150);
      const p = await page.evaluate((sel) => {
        const b = document.querySelector(sel).getBoundingClientRect();
        return { x: b.left + Math.min(b.width / 2, 30), y: b.top + Math.min(b.height / 2, 14) };
      }, sel);
      await page.evaluate((sel) => {
        window.__reads.length = 0;
        window.__rects = [];
        const el = document.querySelector(sel);
        const end = performance.now() + 1650;
        const f = () => {
          const r = el.getBoundingClientRect();
          window.__rects.push([r.left, r.top, r.width, r.height]);
          if (performance.now() < end) requestAnimationFrame(f);
        };
        requestAnimationFrame(f);
      }, sel);
      await page.mouse.move(p.x, p.y);
      await page.waitForTimeout(1500);
      const got = await page.evaluate(({ sel, p, S }) => {
        const under = document.elementFromPoint(p.x, p.y);
        const read = document.querySelector(S + ' .sit-read');
        // a word of the reading that runs out of it sideways (a source mark's wider tap area is not text)
        const rr = read.getBoundingClientRect();
        const wide = Math.max(0, ...[...read.querySelectorAll('p, li, h4, b, code, .src')].filter((t) => t.offsetParent).map((t) => t.getBoundingClientRect().right - rr.right));
        return { reads: window.__reads.slice(), rects: window.__rects.slice(), under: !!under && document.querySelector(sel).contains(under), wide: Math.round(wide) };
      }, { sel, p, S });
      const spread = Math.max(...[0, 1, 2, 3].map((k) => Math.max(...got.rects.map((r) => r[k])) - Math.min(...got.rects.map((r) => r[k]))));
      if (got.reads.length !== 1 || got.reads[0] === rest || spread > 1 || !got.under || got.wide > 1) bad.push(`${sel.replace(S + ' ', '')}: ${got.reads.length} changes of the reading${got.reads.length > 1 ? ` (${got.reads.slice(0, 3).map((x) => x.slice(0, 22)).join(' / ')})` : ''}, moved ${spread.toFixed(1)}px, pointer still on it: ${got.under}, reading wider than its column by ${got.wide}px`);
    }
    check(`setup hover ${tag}: pointing at each of the ${targets.length} boxes and zone names and holding still for 1.5 s changes the reading exactly once and moves nothing`, !bad.length, `${bad.length} bad: ${bad.slice(0, 3).join(' || ')}`);

    // ----- from box to neighbouring box: the resting text never shows in between
    const pairs = await page.evaluate((S) => {
      const boxes = [...document.querySelectorAll(S + ' .sit-plan .pn')];
      const c = (b) => {
        const r = b.getBoundingClientRect();
        return [r.left + r.width / 2, r.top + Math.min(r.height / 2, 14)];
      };
      const out = [];
      for (const a of boxes) {
        let best = null;
        for (const b of boxes) if (b !== a && (!best || Math.hypot(c(b)[0] - c(a)[0], c(b)[1] - c(a)[1]) < Math.hypot(c(best)[0] - c(a)[0], c(best)[1] - c(a)[1]))) best = b;
        if (best) out.push([a.dataset.node, best.dataset.node]);
      }
      return out;
    }, S);
    const flash = [];
    for (const [a, b] of pairs) {
      const at = async (n) => {
        await page.evaluate((sel) => document.querySelector(sel).scrollIntoView({ block: 'nearest' }), `${S} .sit-plan [data-node="${n}"]`);
        return page.evaluate((sel) => {
          const r = document.querySelector(sel).getBoundingClientRect();
          return [r.left + Math.min(r.width / 2, 30), r.top + Math.min(r.height / 2, 14)];
        }, `${S} .sit-plan [data-node="${n}"]`);
      };
      const pa = await at(a);
      await page.mouse.move(...pa);
      await page.waitForTimeout(200);
      const pb = await at(b);
      await page.evaluate(() => (window.__reads.length = 0));
      await page.mouse.move(...pb, { steps: 6 });
      await page.waitForTimeout(300);
      const seen = await page.evaluate(() => window.__reads.slice());
      if (seen.includes(rest)) flash.push(`${a} -> ${b}`);
    }
    check(`setup hover ${tag}: moving the pointer from each box to its nearest neighbour never shows the resting text in between (${pairs.length} moves)`, !flash.length, flash.slice(0, 4).join(', '));

    if (wide) {
      // ----- a click pins a box; the pointer leaving does not take it away; Esc does
      const first = targets[0];
      await page.mouse.move(2, hgt - 2);
      await page.waitForTimeout(220);
      await page.click(first);
      await page.mouse.move(2, hgt - 2);
      await page.waitForTimeout(400);
      const pinned = await page.evaluate((S) => document.querySelector(S + ' .sit-read').classList.contains('is-pinned'), S);
      const pinText = await readText(page);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(250);
      check(`setup hover ${tag}: a click pins a box's reading, the pointer leaving keeps it, Esc lets it go`, pinned && pinText !== rest && (await readText(page)) === rest, JSON.stringify([pinned, pinText.slice(0, 40)]));
      // ----- the keys: a box that takes the focus is read out
      await page.focus(targets[1]);
      await page.waitForTimeout(250);
      const focused = await readText(page);
      await page.evaluate(() => document.activeElement.blur());
      await page.waitForTimeout(300);
      check(`setup hover ${tag}: a box that takes the keyboard focus is read out, and the reading rests again when the focus leaves`, focused !== rest && (await readText(page)) === rest, focused.slice(0, 50));
    }
    check(`setup hover ${tag}: no page errors`, problems.length === 0, problems.slice(0, 3).join(' | '));
    await context.close();
  }
}

// ---------- round 2 pictures: the setup's start and reading path, a picture per question, the
// phrase's slim column, the loop's room, and where the eight-layer stack is still drawn ----------
// A picture is the generated file when guide/media/<id>/present.json lists it, and a drawing until
// then. The planted list below is served by the test itself (a route), so no image file is written.
const SLOT_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
// ---------- what a fresh-reader test found (2026-12-15) ----------
// Three made-up readers: Mei (an agent that answers customer emails and keeps an online
// spreadsheet, on her laptop), Sam (a team on a cluster, code host and registry) and Ravi (a team
// on one machine, strangers' content). Each check below is one finding of that test.
const READERS = {
  mei: { where: 'docker', who: 'me', meets: 'own', reach: ['model-api', 'online'], model: 'hosted', audit: 'no' },
  sam: { where: 'kubernetes', who: 'team', meets: 'own', reach: ['model-api', 'code-host', 'registry'], model: 'hosted', audit: 'yes' },
  ravi: { where: 'docker', who: 'team', meets: 'strangers', reach: ['model-api', 'code-host', 'registry'], model: 'hosted', audit: 'yes' },
};
async function testReader(id, lesson, url) {
  const ix = (type) => lesson.sections.findIndex((x) => x.type === type);
  const si = ix('situation');
  const file = JSON.parse(await readFile(resolve(root, 'guide/lessons', lesson.sections[si].data), 'utf8'));
  const sit = file.situation;
  const S = `#s${si + 1}`;
  const P = `#s${ix('plan') + 1}`;
  const keyOf = (a) => sit.questions.map((q) => `${q.id}=${[].concat(a[q.id]).join(',')}`).join('&');
  const reach = sit.questions.find((q) => q.id === 'reach');
  const others = reach.choices.filter((c) => c.others).map((c) => c.id);

  // 1. the six questions: a choice for email, documents or online services; a place that brings in
  // what others wrote rates goal hijack not lower, whatever the third answer says, and the third
  // question's card says so; the first question says what to pick if unsure
  const online = reach.choices.find((c) => /email/i.test(c.label) && /online/i.test(c.label));
  check('reader: question 4 offers "Email, documents or online services", with a note of its own', !!online && online.note && online.note.length > 40 && online.note !== reach.choices[0].note, online ? online.label : 'none');
  check('reader: a code host, a package registry and online services are each marked as bringing in what others wrote', ['code-host', 'registry'].every((x) => others.includes(x)) && online && others.includes(online.id), others.join(' '));
  for (const [who, a] of Object.entries(READERS)) {
    const lv = resolveRules(file, a).level.get('ASI01');
    check(`reader: ${who}'s answers rate goal hijack (ASI01) ${lv}, not lower`, lv && lv !== 'lower', lv);
  }
  {
    const { page, context, problems } = await open(`${url}&${keyOf(READERS.mei)}`);
    // the first answer in the row opens question 1; Next walks on to the others
    let at = -1;
    const card = async (i) => {
      if (at < 0) await page.locator(`${S} .sit-sum-a[data-i="0"]`).click(), (at = 0);
      for (; at < i; at++) {
        await page.waitForTimeout(250);
        await page.locator(`${S} .qz-next`).click();
      }
      await page.waitForTimeout(300);
      return page.evaluate((S) => ({ chips: [...document.querySelectorAll(S + ' .qz-chips .chip')].map((c) => c.textContent.replace(/\s+/g, ' ').trim()), hint: (document.querySelector(S + ' .qz-hint')?.textContent || '').replace(/\s+/g, ' ').trim(), shown: !!document.querySelector(S + ' .qz-hint')?.offsetParent }), S);
    };
    const q1 = await card(0);
    check('reader: question 1 says, in one plain line on its card, what to pick if unsure, and why', q1.shown && /not sure/i.test(q1.hint) && /laptop/i.test(q1.hint) && /docker/i.test(q1.hint), q1.hint);
    const q3 = await card(2);
    check('reader: question 3\'s card says a code host, a registry or online services means content others wrote, whatever is picked', q3.shown && /code host/i.test(q3.hint) && /registry/i.test(q3.hint) && /online/i.test(q3.hint) && /whatever/i.test(q3.hint), q3.hint);
    const q4 = await card(3);
    check('reader: question 4\'s card shows the email, documents or online services choice', q4.chips.some((c) => /email, documents or online services/i.test(c)), q4.chips.join(' | '));
    const plan = await page.evaluate((P) => ({ asi01: document.querySelector(P + ' .rk[data-risk="ASI01"]')?.className || '', why: [...document.querySelectorAll(P + ' .wy')].map((w) => w.dataset.rule) }), P);
    check('reader: Mei\'s plan rates goal hijack higher and names the online service among its reasons', /rk--higher/.test(plan.asi01) && plan.why.includes('reach-online'), `${plan.asi01} ${plan.why.join(' ')}`);
    check('reader: the cards and the plan for Mei open with no page errors', problems.length === 0, problems.slice(0, 3).join(' | '));
    await context.close();
  }
  {
    const { page, context, problems } = await open(`${url}&${keyOf(READERS.sam)}`);
    const why = await page.evaluate((P) => [...document.querySelectorAll(P + ' .wy')].map((w) => ({ id: w.dataset.rule, say: w.querySelector('.wy-say').textContent })), P);
    const own = why.find((w) => w.id === 'meets-others-anyway');
    check('reader: Sam\'s plan says, in its reasons, that a code host or registry counts as strangers\' content though he chose his own', !!own && /strangers/i.test(own.say) && !why.some((w) => w.id === 'meets-own'), why.map((w) => w.id).join(' '));
    // the zone names stand clear of every box (3 pixels at least), on the cluster too, at each size
    const legends = [];
    for (const [w, hgt] of SIZES.filter(([w]) => w > 500)) {
      await page.setViewportSize({ width: w, height: hgt });
      await page.waitForTimeout(500);
      const at = await page.evaluate((S) => {
        const R = (e) => e.getBoundingClientRect();
        const hit = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > -3 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > -3;
        const boxes = [...document.querySelectorAll(S + ' .sit-plan .pn')];
        return [...document.querySelectorAll(S + ' .sit-plan .pz-legend')].flatMap((lg) => boxes.filter((b) => hit(R(lg), R(b))).map((b) => `${lg.textContent.trim().slice(0, 40)} / ${b.dataset.node}`));
      }, S);
      legends.push(...at.map((x) => `${w}x${hgt}: ${x}`));
    }
    check('reader: on Sam\'s plan no zone\'s name touches a box at 1440 x 900, 1366 x 650 or 1280 x 580 ("On the cluster, outside the room" stands clear)', !legends.length, legends.join(' | '));
    check('reader: Sam\'s plan opens with no page errors', problems.length === 0, problems.slice(0, 3).join(' | '));
    await context.close();
  }

  // 2. the plan: the five checks that matter most first, the rest folded under one control; one
  // recommendation for the first answer
  {
    const a = READERS.ravi;
    const res = resolveRules(file, a);
    const ranked = rankChecklist(res);
    const { page, context, problems } = await open(`${url}&${keyOf(a)}`);
    const read = () =>
      page.evaluate((P) => {
        const sec = document.querySelector(P);
        const vis = (e) => !!e.offsetParent;
        const more = sec.querySelector('.ck-more');
        return {
          shown: [...sec.querySelectorAll('.ck-item')].filter(vis).map((e) => e.id.replace(/^ck-/, '')),
          all: [...sec.querySelectorAll('.ck-item')].map((e) => e.id.replace(/^ck-/, '')),
          more: more ? { text: more.textContent.trim(), expanded: more.getAttribute('aria-expanded'), primary: !more.classList.contains('btn-quiet') } : null,
          height: Math.round(sec.getBoundingClientRect().height),
          href: sec.querySelector('.pl-kit a[download]')?.getAttribute('href') || '',
        };
      }, P);
    const before = await read();
    check(`reader: Ravi's plan shows the ${FIRST_CHECKS} checks that rank first for his answers, in rank order`, JSON.stringify(before.shown) === JSON.stringify(ranked.slice(0, FIRST_CHECKS)) && JSON.stringify(before.all) === JSON.stringify(ranked), before.shown.join(' '));
    check(`reader: the rest are folded under one plain "Show all ${ranked.length} checks"`, !!before.more && before.more.text === `Show all ${ranked.length} checks` && before.more.expanded === 'false' && !before.more.primary, JSON.stringify(before.more));
    if (before.more) await page.locator(`${P} .ck-more`).click();
    await page.waitForTimeout(200);
    const after = await read();
    check('reader: pressing it shows every check, and says it can fold them again', !!after.more && after.shown.length === ranked.length && after.more.expanded === 'true' && /first five/i.test(after.more.text), JSON.stringify(after.more));
    const st = await page.evaluate(async (h) => (await fetch(h)).status, after.href);
    check('reader: the kit download link still answers', st === 200, `${after.href} ${st}`);
    const advice = res.checklist.map((x) => sit.checklist[x].advises && sit.checklist[x].advises.where).filter(Boolean).map((w) => [].concat(w).join('+'));
    check('reader: Ravi gets one recommendation for the first answer, the small virtual machine', advice.length > 0 && new Set(advice).size === 1 && advice[0] === 'microvm' && !res.checklist.includes('ck-team-one-machine'), advice.join(' '));
    const why = await page.evaluate((P) => [...document.querySelectorAll(P + ' .wy-say')].map((w) => w.textContent).join(' '), P);
    check('reader: the plan says in one line that strangers\' content counts for more than team size', /strangers' content counts for more than team size/.test(why), '');
    console.log(`  (the plan for Ravi, folded: ${before.height} px at 1440 x 900)`);
    check('reader: the plan for Ravi opens with no page errors', problems.length === 0, problems.slice(0, 3).join(' | '));
    await context.close();
  }

  // 3. the tour on a wide screen: from the top of the section, every lit box comes into the
  // window, and the reading column stays in view
  for (const [w, hgt] of [[1440, 900], [1366, 650], [1280, 580]]) {
    for (const who of ['mei', 'sam']) {
      const { page, context, problems } = await open(`${url}&${keyOf(READERS[who])}`);
      await page.setViewportSize({ width: w, height: hgt });
      await page.waitForTimeout(300);
      await page.evaluate((S) => document.querySelector(S).scrollIntoView({ block: 'start' }), S);
      await page.waitForTimeout(300);
      const n = await page.evaluate((S) => document.querySelectorAll(S + ' .sit-plan .pn[data-tour], ' + S + ' .sit-plan .pn').length, S);
      const bad = [];
      await page.locator(`${S} .tour-go`).click();
      for (let k = 0; k < 14; k++) {
        await page.waitForTimeout(900);
        const t = await page.evaluate((S) => {
          const R = (e) => e.getBoundingClientRect();
          const top = R(document.querySelector('.bar')).bottom;
          const lit = document.querySelector(S + ' .sit-plan .pn.is-tour');
          const read = R(document.querySelector(S + ' .sit-read'));
          const stage = R(document.querySelector(S + ' .sit-stage'));
          const b = lit ? R(lit) : null;
          return { on: !!lit, node: lit?.dataset.node, inWin: !!b && b.top >= top - 1 && b.bottom <= innerHeight + 1, inStage: !!b && b.top >= stage.top - 1 && b.bottom <= stage.bottom + 1, read: read.top >= top - 1 && read.top < innerHeight - 120, last: /Done/.test(document.querySelector(S + ' .tour-next').textContent) };
        }, S);
        if (!t.on) break;
        if (!t.inWin || !t.inStage || !t.read) bad.push(`${k + 1} ${t.node} ${JSON.stringify(t)}`);
        if (t.last) break;
        await page.locator(`${S} .tour-next`).click();
      }
      check(`reader: tour ${w} x ${hgt}, ${who}'s answers, started from the top of the section: every lit box is in the window, the reading column too`, !bad.length && n > 0, bad.slice(0, 2).join(' || '));
      if (problems.length) check(`reader: tour ${w} x ${hgt} no page errors`, false, problems.slice(0, 3).join(' | '));
      await context.close();
    }
  }

  // 4. the report: the made-up example is the first button, and the page says where the Inspector
  // comes from, in the report section and in "where this goes further"
  {
    const { page, context, problems } = await open(url);
    const R = `#s${ix('report') + 1}`;
    const F = `#s${ix('further') + 1}`;
    const got = await page.evaluate(({ R, F }) => {
      const btns = [...document.querySelectorAll(R + ' .yr-btns .btn')];
      const link = (S) => {
        const a = document.querySelector(S + ' .get-it a');
        return a ? { href: a.getAttribute('href'), line: a.closest('.get-it').textContent.replace(/\s+/g, ' ').trim() } : null;
      };
      return { first: btns[0] ? [...btns[0].classList].join(' ') : '', pick: document.querySelector(R + ' .yr-pick')?.className || '', report: link(R), further: link(F) };
    }, { R, F });
    check('reader: the report section\'s first, filled button is "Try a made-up example"; choosing a file is the quiet one', /yr-example/.test(got.first) && !/btn-quiet/.test(got.first) && /btn-quiet/.test(got.pick), JSON.stringify(got));
    const URL = 'https://github.com/beese54/nvidia-openshell-architecture-lesson/tree/main/watch';
    for (const [name, g] of [['report', got.report], ['further', got.further]]) check(`reader: the ${name} section says the Inspector is a separate program, on your own computer, its report kept there, with a link to it`, !!g && g.href === URL && /separate program/i.test(g.line) && /your own computer/i.test(g.line) && /never leaves/i.test(g.line), JSON.stringify(g));
    // 5. the boundary is one picture, the floor; the journey says nothing about the author's machine
    const words = await page.evaluate(() => document.body.innerText);
    const wallish = words.match(/[^.]*\b(wall around the agent|microVM wall|kind of wall|wall: container|The room's wall)[^.]*/gi) || [];
    check('reader: the boundary is the floor everywhere: no "wall around the agent", "kind of wall" or "the room\'s wall"', !wallish.length, wallish.slice(0, 2).join(' | '));
    const jtext = lesson.sections[ix('journey')].steps.map((s) => s.text).join(' ');
    check('reader: the journey no longer says "the author\'s machine showed"', !/author's machine showed/.test(jtext) && !/author's machine showed/.test(words), '');
    check('reader: the report and further sections open with no page errors', problems.length === 0, problems.slice(0, 3).join(' | '));
    await context.close();
  }

  // 5. the journey's Next is on the first screen when the journey is reached, on a short window
  {
    const { page, context } = await open(url);
    const bad = [];
    for (const [w, hgt] of [[1440, 900], [1366, 650], [1280, 580]]) {
      await page.setViewportSize({ width: w, height: hgt });
      await page.waitForTimeout(300);
      const J = `#s${ix('journey') + 1}`;
      await page.evaluate((J) => document.querySelector(J).scrollIntoView({ block: 'start' }), J);
      await page.waitForTimeout(500);
      const r = await page.evaluate((J) => {
        const b = document.querySelector(J + ' .sb-next').getBoundingClientRect();
        return { bottom: Math.round(b.bottom), h: innerHeight };
      }, J);
      if (r.bottom > r.h) bad.push(`${w}x${hgt}: Next ends at ${r.bottom} of ${r.h}`);
    }
    check('reader: the journey\'s Next is on the first screen on arrival at 1440 x 900, 1366 x 650 and 1280 x 580', !bad.length, bad.join(' | '));
    await context.close();
  }

  // 5. on a phone the threat map names each risk, not only its number
  {
    const T = `#s${ix('threatMap') + 1}`;
    const threats = JSON.parse(await readFile(resolve(root, 'guide/lessons', lesson.sections[ix('threatMap')].threats), 'utf8'));
    const { page, context, problems } = await open(url, { mobile: true });
    await page.evaluate((T) => document.querySelector(T).scrollIntoView({ block: 'start' }), T);
    await page.waitForTimeout(500);
    const keys = await page.evaluate((T) => [...document.querySelectorAll(T + ' .tm-key')].filter((k) => k.offsetParent && k.getBoundingClientRect().width > 0).map((k) => k.textContent.replace(/\s+/g, ' ').trim()), T);
    const want = threats.items.map((x, i) => `${String(i + 1).padStart(2, '0')}${x.short}`);
    check('reader: on a phone the threat map lists all ten risks by short name under the ring', JSON.stringify(keys.map((k) => k.replace(/\s/g, ''))) === JSON.stringify(want.map((k) => k.replace(/\s/g, ''))), keys.slice(0, 3).join(' | '));
    if (keys.length) {
      await page.locator(`${T} .tm-key`).nth(4).tap();
      await page.waitForTimeout(300);
      const now = await page.evaluate((T) => ({ risk: document.querySelector(T + ' .tm-panel').dataset.risk, pressed: document.querySelector(T + ' .tm-key[aria-pressed="true"]')?.dataset.risk, cap: document.querySelector(T + ' .tm-cap').textContent }), T);
      check('reader: tapping a name picks that risk, and the caption names it', now.risk === threats.items[4].id && now.pressed === now.risk && now.cap.includes(threats.items[4].short), JSON.stringify(now));
    }
    check('reader: the phone threat map opens with no page errors', problems.length === 0, problems.slice(0, 3).join(' | '));
    await context.close();
  }
}

async function testPictures(id, lesson, url) {
  const si = lesson.sections.findIndex((x) => x.type === 'situation');
  const mi = lesson.sections.findIndex((x) => x.type === 'mnemonic');
  const li = lesson.sections.findIndex((x) => x.type === 'loop');
  const S = `#s${si + 1}`;
  const M = `#s${mi + 1}`;
  const L = `#s${li + 1}`;
  const file = si >= 0 ? JSON.parse(await readFile(resolve(root, 'guide/lessons', lesson.sections[si].data), 'utf8')) : null;
  const sit = file && file.situation;
  const layerIds = lesson.parts.map((p) => p.id);
  // the layers a question concerns: those another answer to it would draw differently, the other answers as they are
  const concernsOf = (answers, q) => {
    const now = resolveRules(file, answers);
    const out = new Set();
    const cur = [].concat(answers[q.id]);
    for (const c of q.choices) {
      let v = c.id;
      if (q.multi) {
        v = c.exclusive ? [c.id] : cur.includes(c.id) ? cur.filter((x) => x !== c.id) : [...cur.filter((x) => !q.choices.find((y) => y.id === x)?.exclusive), c.id];
        if (!v.length || JSON.stringify(v) === JSON.stringify(cur)) continue;
      } else if (c.id === answers[q.id]) continue;
      for (const l of diffRules(now, resolveRules(file, { ...answers, [q.id]: v }), layerIds).layers) out.add(l);
    }
    return layerIds.filter((l) => out.has(l));
  };
  // the reading path for the default answers: the first drawn node of each stop
  const res0 = sit ? resolveRules(file, sit.default) : null;
  const stops = sit && sit.start ? sit.start.path.map((st) => st.nodes.find((n) => res0.nodes.get(n)?.visible)).filter(Boolean) : [];
  // The round-2 plan keeps the stack in the hero, the explorer and the threat map's rings. The
  // recap's pocket card also draws it, small; that card is not in the plan's table and round 2
  // does not change it, so it is named here, on its own, for the author to decide.
  const stackTypes = new Set(['hero', 'explorer', 'threatMap', 'recap']);
  // the pictures saved so far (tools/link-media.mjs writes the list); a listed one shows its file
  let saved = [];
  try {
    saved = JSON.parse(await readFile(resolve(root, 'guide/media', id, 'present.json'), 'utf8')).pictures || [];
  } catch {}
  const isSaved = (name) => saved.some((f) => f.replace(/\.[a-z]+$/, '') === name);
  // a link with the default answers opens the setup at "your system" (step 3)
  const atStep3 = sit ? `${url}&${sit.questions.map((q) => `${q.id}=${[].concat(sit.default[q.id]).join(',')}`).join('&')}` : url;

  // Read the setup's start, its path and the question in hand, the way a reader sees them.
  const readSetup = (page) =>
    page.evaluate(({ S, stops }) => {
      const R = (e) => e.getBoundingClientRect();
      const hit = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2;
      const shown = (e) => !!e && e.offsetParent !== null && R(e).width > 0 && R(e).height > 0;
      const plan = document.querySelector(S + ' .sit-plan');
      const mark = plan.querySelector('.tour-start');
      // "Start here" is said once in the section, and no line or number marks a path across the boxes
      const starts = [...document.querySelectorAll(S + ' *')].filter((e) => shown(e) && /^\s*start here\s*$/i.test(e.textContent) && ![...e.children].some((c) => /start here/i.test(c.textContent))).length;
      const lines = plan.querySelectorAll('.ptour, .ptour-line, .tour-dot, .tour-line').length + plan.querySelectorAll('.tour-n').length;
      // no "Start here" or tour number covers a word of any box, a layer tag or a zone's name
      const words = [...plan.querySelectorAll('.pn-name, .pn-sub, .lb, .pz-legend > span, .pn-ours, .pn-gap, .pn-via')].filter(shown);
      // (the words themselves, line by line, not the boxes they sit in)
      const inked = (e) => {
        const rg = document.createRange();
        rg.selectNodeContents(e);
        return [...rg.getClientRects()].filter((r) => r.width > 0);
      };
      const covers = [];
      for (const m of [...plan.querySelectorAll('.tour-n, .tour-start')].filter(shown)) for (const w of words) if (inked(w).some((r) => hit(R(m), r))) covers.push(`${m.textContent}/${w.textContent.slice(0, 14)}`);
      const startEl = document.querySelector(S + ' .sit-start');
      const slot = startEl && startEl.querySelector('.slot');
      const say = startEl && startEl.querySelector('.sit-start-say');
      const frame = document.querySelector(S + ' .sit-frame');
      const inFrame = (e) => {
        if (!shown(e)) return false;
        const r = R(e);
        const f = frame && getComputedStyle(frame).overflowY !== 'visible' ? R(frame) : { top: -1e9, bottom: 1e9, left: -1e9, right: 1e9 };
        const bar = document.querySelector('.bar').getBoundingClientRect().bottom;
        return r.top >= Math.max(f.top, bar) - 1 && r.bottom <= Math.min(f.bottom, innerHeight) + 1 && r.left >= f.left - 1 && r.right <= f.right + 1;
      };
      const pic = document.querySelector(S + ' .sit-pic .slot');
      return {
        mode: plan.dataset.mode,
        starts,
        lines,
        markOn: mark ? mark.closest('[data-node]').dataset.node : '',
        markShown: inFrame(mark),
        markText: mark ? mark.textContent.trim() : '',
        legend: (document.querySelector(S + ' .sit-legend-w') || {}).textContent || '',
        legendShown: shown(document.querySelector(S + ' .sit-legend-w')),
        covers,
        start: slot ? { name: slot.dataset.picture, shown: shown(slot), say: say.textContent.trim(), apart: !hit(R(slot), R(say)), alt: (slot.querySelector('[role="img"]') || slot.querySelector('img') || {}).getAttribute?.('aria-label') || slot.querySelector('img')?.alt || '' } : null,
        pic: pic ? { name: pic.dataset.picture, shown: shown(pic), standIn: pic.dataset.standIn, alt: pic.querySelector('[role="img"]')?.getAttribute('aria-label') || pic.querySelector('img')?.alt || '', ratio: R(pic).width / R(pic).height } : null,
        lays: [...document.querySelectorAll(S + ' .sp-lay')].map((b) => b.dataset.part),
        laysShown: [...document.querySelectorAll(S + ' .sp-lay')].every(shown),
        none: !!document.querySelector(S + ' .sp-none'),
      };
    }, { S, stops });
  // Every image on the page that points into the picture folder, and whether it loaded.
  const images = (page) =>
    page.evaluate((folder) => [...document.images].filter((i) => (i.getAttribute('src') || '').includes(folder)).map((i) => ({ src: i.getAttribute('src'), ok: i.complete && i.naturalWidth > 0 })), `media/${id}/`);
  // Where the eight-layer stack is drawn: as plates, or as the threat map's rings.
  const stackSections = (page) =>
    page.evaluate((n) => [...document.querySelectorAll('.sec')].filter((s) => s.querySelectorAll('.plates-plate').length >= n || s.querySelector('.rg')).map((s) => s.dataset.type), lesson.parts.length);

  for (const [w, hgt, mobile] of [[1440, 900, false], [1366, 650, false], [1280, 580, false], [390, 844, true]]) {
    const tag = mobile ? '390 x 844' : `${w} x ${hgt}`;
    const { page, context, problems } = await open(url, { mobile });
    if (!mobile) await page.setViewportSize({ width: w, height: hgt });
    await page.waitForTimeout(300);

    // ----- the eight-layer stack: only in the hero, the explorer and the threat map's rings
    const where = await stackSections(page);
    check(`pictures ${tag}: the eight-layer stack is drawn only in the hero, the explorer, the threat map's rings and the recap's pocket card (${where.length} places; none in the phrase, the journey, the setup or the loop)`, where.length === stackTypes.size && where.every((t) => stackTypes.has(t)), where.join(', '));

    // ----- with the list as saved: every image that points into the picture folder names a file on
    // the list. (Whether it has loaded is not asked: the phrase's images load lazily, when they
    // come near the window. Each listed file is fetched once, below.)
    const imgs0 = await images(page);
    const onList = (src) => saved.some((f) => src === `media/${id}/${f}`);
    check(`pictures ${tag}: with the saved list (${saved.length} pictures), every image in the picture folder is one on the list`, imgs0.every((i) => onList(i.src)), JSON.stringify(imgs0.filter((i) => !onList(i.src)).slice(0, 3)));
    if (w === 1440) {
      // each file on the list is there: answered with 200 and an image type
      const missing = [];
      for (const f of saved) {
        const r = await page.request.get(`${base}media/${id}/${f}`);
        if (r.status() !== 200 || !/^image\//.test(r.headers()['content-type'] || '')) missing.push(`${f} ${r.status()} ${r.headers()['content-type']}`);
      }
      check(`pictures: each of the ${saved.length} pictures on the saved list is there (200, an image type)`, !missing.length, missing.slice(0, 3).join(' | '));
    }
    check(`pictures ${tag}: the old note "the layers it concerns are inked here" is nowhere on the page`, !(await page.evaluate(() => /inked\s+here/i.test(document.body.textContent))));

    if (sit && sit.start) {
      // ----- the start, before the first question
      await page.evaluate((sel) => document.querySelector(sel).scrollIntoView({ block: 'start' }), `${S} .sit-start`);
      await page.waitForTimeout(400);
      let s = await readSetup(page);
      check(`setup start ${tag}: before the first question, its picture (or stand-in) and one sentence, apart`, s.start && s.start.name === sit.start.picture && s.start.shown && s.start.say === sit.start.say && s.start.apart && s.start.alt === sit.start.alt, JSON.stringify(s.start));
      if (isSaved(sit.start.picture)) {
        const c = await cropOf(page, `${S} .sit-start .slot img`);
        check(`setup start ${tag}: the saved start picture is cropped only in its empty margins`, c.length === 1 && c[0].ok, JSON.stringify(c));
      }
      // ----- "Start here" and the numbered path, on the plan of step 3
      await page.goto(atStep3);
      await page.waitForSelector('html.is-ready', { timeout: 15000 });
      await page.waitForTimeout(500);
      await page.evaluate((sel) => document.querySelector(sel).scrollIntoView({ block: 'start' }), `${S} .sit-yours`);
      await page.waitForTimeout(500);
      if (mobile) {
        await page.evaluate((sel) => document.querySelector(sel).closest('[data-node]').scrollIntoView({ block: 'center' }), `${S} .sit-plan .tour-start`);
        await page.waitForTimeout(400);
      }
      s = await readSetup(page);
      check(`setup start ${tag}: "Start here" is on ${stops[0]}, in view, and said once in the section`, s.markOn === stops[0] && s.markShown && /start here/i.test(s.markText) && s.starts === 1, JSON.stringify([s.markOn, s.markShown, s.markText, s.starts]));
      check(`setup start ${tag}: no reading-path line and no numbers cross the plan before the tour`, s.lines === 0, String(s.lines));
      check(`setup start ${tag}: "Take the tour" has its one-line legend`, s.legend.trim() === sit.start.legend && s.legendShown, s.legend);
      check(`setup start ${tag}: "Start here" covers no word in the plan`, !s.covers.length, s.covers.slice(0, 4).join(' | '));

      // ----- the tour: one box at a time, in the data's order, by click or tap, keys, and back
      const tour = () =>
        page.evaluate((S) => {
          const R = (e) => e.getBoundingClientRect();
          const bar = document.querySelector(S + ' .sit-tour');
          const lit = [...document.querySelectorAll(S + ' .sit-plan .pn.is-tour')];
          const n = lit[0] && lit[0].querySelector('.tour-n');
          const others = [...document.querySelectorAll(S + ' .sit-plan .pn:not(.is-tour)')].map((b) => Number(getComputedStyle(b).opacity));
          const ns = n ? getComputedStyle(n) : null;
          const lb = document.querySelector(S + ' .sit-plan .lb');
          // the pieces of the bar stand apart and none is cut
          const parts = [...bar.querySelectorAll('.tour-on > *')].filter((e) => e.offsetParent !== null);
          const hit = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
          const over = [];
          for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) if (hit(R(parts[i]), R(parts[j]))) over.push(`${parts[i].className}/${parts[j].className}`);
          const cut = parts.filter((e) => e.scrollWidth > e.clientWidth + 1 || R(e).right > innerWidth + 1).map((e) => e.className);
          const box = lit[0] ? R(lit[0]) : null;
          const top = R(document.querySelector('.bar')).bottom;
          const frame = document.querySelector(S + ' .sit-frame');
          const fr = getComputedStyle(frame).overflowY !== 'visible' ? R(frame) : { top: -1e9, bottom: 1e9 };
          const barR = R(bar);
          const low = Math.min(innerHeight, fr.bottom, barR.top > box?.top ? barR.top : 1e9);
          return {
            on: bar.classList.contains('is-on'),
            lit: lit.map((b) => b.dataset.node),
            num: n ? n.textContent : '',
            round: !!ns && ns.borderRadius === '50%' && ns.transform === 'none' && (!lb || getComputedStyle(lb).transform !== 'none'),
            dim: others.length ? Math.max(...others) : 0,
            cap: (bar.querySelector('.tour-cap') || {}).textContent || '',
            inView: !!box && box.top >= Math.max(top, fr.top) - 1 && box.bottom <= low + 1,
            over,
            cut,
          };
        }, S);
      const capOf = (k) => `${k + 1} of ${stops.length}: ${sit.start.path.find((st) => st.nodes.includes(stops[k])).say}`;
      const tPress = async (sel) => {
        if (mobile) await page.locator(sel).tap();
        else await page.click(sel);
        await page.waitForTimeout(450);
      };
      const tBad = [];
      const tSeen = [];
      const tLook = async (k, how) => {
        const t = await tour();
        tSeen.push(t.lit.join('+'));
        const ok = t.on && t.lit.length === 1 && t.lit[0] === stops[k] && t.num === String(k + 1) && t.cap.trim() === capOf(k) && t.round && t.dim < 0.5 && t.inView && !t.over.length && !t.cut.length;
        if (!ok) tBad.push(`${how} ${k + 1}: ${JSON.stringify(t)}`);
      };
      await tPress(`${S} .tour-go`);
      await tLook(0, 'start');
      for (let k = 1; k < stops.length; k++) {
        await tPress(`${S} .tour-next`);
        await tLook(k, mobile ? 'tap' : 'click');
      }
      check(`setup tour ${tag}: ${mobile ? 'tapping' : 'clicking'} Next lights exactly one box at a time, in the data's order, with its step in a plain circle, its "k of ${stops.length}" caption, the rest dimmed, the lit box in view`, !tBad.length && tSeen.join() === stops.join(), tBad.slice(0, 2).join(' || ') || tSeen.join());
      tBad.length = 0;
      await tPress(`${S} .tour-back`);
      await tLook(stops.length - 2, 'back');
      if (!mobile) {
        await page.locator(`${S} .tour-next`).focus();
        await page.keyboard.press('ArrowRight');
        await page.waitForTimeout(400);
        await tLook(stops.length - 1, 'key right');
        for (let k = stops.length - 2; k >= 0; k--) {
          await page.keyboard.press('ArrowLeft');
          await page.waitForTimeout(450);
          await tLook(k, 'key left');
        }
        await page.keyboard.press('ArrowRight');
        await page.waitForTimeout(450);
        await tLook(1, 'key right');
      }
      check(`setup tour ${tag}: Back${mobile ? '' : ' and the arrow keys'} step back${mobile ? '' : ' and forward'} one box at a time`, !tBad.length, tBad.slice(0, 2).join(' || '));
      if (!mobile) {
        await page.keyboard.press('Escape');
        await page.waitForTimeout(450);
      } else await tPress(`${S} .tour-end`);
      const off = await tour();
      check(`setup tour ${tag}: ${mobile ? '"End the tour"' : 'Esc'} ends it: no box lit, nothing dimmed`, !off.on && !off.lit.length && off.dim > 0.95, JSON.stringify(off));

      // ----- a picture per question, with the layers it concerns written under it: the first
      // answer in the row of answers opens question 1, and Next walks on
      const bad = [];
      for (let i = 0; i < sit.questions.length; i++) {
        const q = sit.questions[i];
        await page.locator(i ? `${S} .qz-next, ${S} .qz-done` : `${S} .sit-sum-a[data-i="0"]`).first().click();
        await page.waitForTimeout(250);
        const r = await readSetup(page);
        const want = concernsOf(sit.default, q);
        const ok = r.pic && r.pic.name === q.picture && r.pic.shown && r.pic.standIn === (isSaved(q.picture) ? 'no' : 'yes') && r.pic.alt === q.alt && r.lays.join() === want.join() && r.laysShown && (want.length > 0 || r.none);
        if (!ok) bad.push(`${q.id}: ${JSON.stringify({ pic: r.pic, lays: r.lays, want })}`);
        // on a phone the picture is above the question: a wide crop, but only as wide as the
        // generated pictures allow (5 to 3)
        if (mobile && i === 0) check(`setup ${tag}: the question's picture is a wide crop (at least 1.6 to 1)`, r.pic && r.pic.ratio >= 1.6, JSON.stringify(r.pic && r.pic.ratio));
        if (isSaved(q.picture)) for (const c of await cropOf(page, `${S} .sit-pic .slot img`)) if (!c.ok) bad.push(`${q.id} crop ${JSON.stringify(c)}`);
      }
      check(`setup ${tag}: each of the ${sit.questions.length} questions shows its own picture (or its stand-in, described for screen readers) and the layers it concerns`, !bad.length, bad.slice(0, 2).join(' || '));
      // the words under the picture are one quiet line that names the layers, not a row of controls
      // (the plan of step 3 reads a layer out)
      await page.locator(`${S} .qz-back`).click();
      for (let k = 0; k < sit.questions.length - 1; k++) {
        if ((await page.locator(`${S} .qz-count`).textContent()).startsWith('Question 1 of')) break;
        await page.locator(`${S} .qz-back`).click();
        await page.waitForTimeout(150);
      }
      const first = concernsOf(sit.default, sit.questions[0])[0];
      if (first) {
        const line = await page.evaluate((S) => ({ text: document.querySelector(S + ' .sp-words').textContent.replace(/\s+/g, ' '), controls: document.querySelectorAll(S + ' .sp-words button, ' + S + ' .sp-words a').length }), S);
        const part = lesson.parts.find((p) => p.id === first);
        check(`setup ${tag}: the layers a question concerns are one quiet line of words under its picture, not controls`, line.text.includes(part.name) && !line.controls, JSON.stringify(line));
      }
    }

    // ----- the phrase: the pictures carry the order; a slim column, no stack
    if (mi >= 0) {
      await page.evaluate((sel) => document.querySelector(sel).scrollIntoView({ block: 'start' }), M);
      await page.waitForTimeout(500);
      const ph = await page.evaluate(({ M, n }) => {
        const R = (e) => e.getBoundingClientRect();
        const shown = (e) => !!e && e.offsetParent !== null && R(e).width > 0;
        const root = document.querySelector(M);
        const rows = [...root.querySelectorAll('.mo')];
        const cards = [...root.querySelectorAll('.mn-card')];
        // nothing runs out of its card, and no two cards overlap
        const cut = [];
        for (const c of cards) {
          const cr = R(c);
          for (const t of c.querySelectorAll('.mn-word, .mn-for, .mn-why, .mn-pic')) if (shown(t) && (R(t).right > cr.right + 1 || R(t).left < cr.left - 1 || R(t).bottom > cr.bottom + 1)) cut.push(t.className);
        }
        const over = [];
        for (let i = 0; i < cards.length; i++) for (let j = i + 1; j < cards.length; j++) {
          const a = R(cards[i]);
          const b = R(cards[j]);
          if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2) over.push(`${i}/${j}`);
        }
        return {
          plates: root.querySelectorAll('.plates-plate').length,
          axis: root.querySelectorAll('.mn-axis').length,
          rowsShown: rows.length ? rows.every(shown) : false,
          rows: rows.map((r) => `${r.querySelector('.mo-w').textContent}:${r.querySelector('.mo-p').textContent}`),
          upward: rows.length > 1 && R(rows[0]).top > R(rows[rows.length - 1]).top,
          rowsApart: rows.every((r, i) => !i || Math.abs(R(r).top - R(rows[i - 1]).top) >= R(r).height - 1),
          pics: cards.filter((c) => shown(c.querySelector('.pic'))).length,
          // the picture is the main thing in the card: its width, the card's, and the picture above the word
          picW: cards.map((c) => Math.round(R(c.querySelector('.mn-pic')).width)),
          cardW: cards.map((c) => Math.round(R(c).width)),
          picFirst: cards.every((c) => R(c.querySelector('.mn-pic')).bottom <= R(c.querySelector('.mn-word')).top + 1),
          // the first four cards stand level: no staircase
          tops: Math.max(...cards.slice(0, 4).map((c) => R(c).top)) - Math.min(...cards.slice(0, 4).map((c) => R(c).top)) <= 2 ? 1 : 2,
          cut,
          over,
          wide: document.documentElement.scrollWidth <= innerWidth + 1,
        };
      }, { M, n: lesson.parts.length });
      const wantRows = lesson.mnemonic.words.map((wd) => `${wd.word}:${lesson.parts.find((p) => p.id === wd.part).name}`);
      check(`phrase ${tag}: no layer stack and no staircase; every card shows its picture`, ph.plates === 0 && ph.axis === 0 && ph.pics === lesson.parts.length && (mobile || ph.tops === 1), JSON.stringify({ plates: ph.plates, axis: ph.axis, pics: ph.pics, tops: ph.tops }));
      if (!mobile) check(`phrase ${tag}: a slim column lists the ${lesson.parts.length} words and their layers in order, layer 1 at the bottom`, ph.rowsShown && ph.rows.join('|') === wantRows.join('|') && ph.upward && ph.rowsApart, JSON.stringify(ph.rows.slice(0, 3)));
      check(`phrase ${tag}: no card overlaps another, no text runs out of its card, no sideways scroll`, !ph.cut.length && !ph.over.length && ph.wide, JSON.stringify([ph.cut.slice(0, 3), ph.over.slice(0, 3)]));
      check(
        `phrase ${tag}: the picture is on top of each card, ${mobile ? 'the full width of its card' : 'at least 160 px wide'}`,
        ph.picFirst && (mobile ? ph.picW.every((pw, i) => Math.abs(pw - ph.cardW[i]) <= 2) : Math.min(...ph.picW) >= 160),
        JSON.stringify({ first: ph.picFirst, pic: ph.picW, card: ph.cardW }),
      );
      const saw = lesson.mnemonic.words.filter((wd) => isSaved(wd.picture)).length;
      if (saw) {
        const crops = await cropOf(page, `${M} .mn-card .pic-img`);
        check(`phrase ${tag}: the ${saw} saved pictures show, each cropped only in its empty margins`, crops.length === saw && crops.every((c) => c.ok), JSON.stringify(crops.filter((c) => !c.ok).slice(0, 2)));
      }
      const active = () => page.evaluate((M) => ({
        card: [...document.querySelectorAll(M + ' .mn-item')].findIndex((e) => e.classList.contains('is-read')),
        word: [...document.querySelectorAll(M + ' .mn-w')].findIndex((e) => e.classList.contains('is-read')),
        row: [...document.querySelectorAll(M + ' .mo')].findIndex((e) => e.classList.contains('is-read')),
      }), M);
      if (!mobile) {
        await page.locator(`${M} .mo`).nth(2).hover();
        await page.waitForTimeout(350);
        let a = await active();
        check(`phrase ${tag}: pointing at a line of the column makes that word the active one, on its card and in the phrase`, a.card === 2 && a.word === 2 && a.row === 2, JSON.stringify(a));
        await page.locator(`${M} .mn-card`).nth(5).hover();
        await page.waitForTimeout(350);
        a = await active();
        check(`phrase ${tag}: pointing at a card marks its line in the column`, a.card === 5 && a.row === 5, JSON.stringify(a));
        await page.mouse.move(2, 2);
        await page.locator(`${M} .mn-card`).nth(3).focus();
        // a source mark inside a card takes a Tab of its own; the next card comes after it
        for (let k = 0; k < 4; k++) {
          await page.keyboard.press('Tab');
          if (await page.evaluate((M) => [...document.querySelectorAll(M + ' .mn-card')].indexOf(document.activeElement) === 4, M)) break;
        }
        await page.waitForTimeout(300);
        a = await active();
        check(`phrase ${tag}: the Tab key moves the active word to the next card, and the column follows`, a.card === 4 && a.row === 4 && a.word === 4, JSON.stringify(a));
        await page.locator(`${M} .mo`).nth(6).click();
        await page.waitForTimeout(300);
        a = await active();
        const focused = await page.evaluate((M) => [...document.querySelectorAll(M + ' .mn-card')].indexOf(document.activeElement), M);
        check(`phrase ${tag}: pressing a line of the column moves to its card`, a.card === 6 && focused === 6, JSON.stringify([a, focused]));
        await page.click(`${M} .mn-test`);
        await page.waitForTimeout(400);
        const hid = await page.evaluate((M) => [...document.querySelectorAll(M + ' .mo-p')].every((e) => getComputedStyle(e).visibility === 'hidden'), M);
        check(`phrase ${tag}: "Test me" also hides the layers in the column`, hid);
        await page.click(`${M} .mn-test`);
      } else {
        const card = page.locator(`${M} .mn-card`).nth(5);
        await card.scrollIntoViewIfNeeded();
        await page.waitForTimeout(700); // the section settles into place before the finger lands
        await card.tap();
        await page.waitForTimeout(350);
        const a = await active();
        check(`phrase ${tag}: a tap on a card makes its word the active one`, a.card === 5 && a.word === 5, JSON.stringify(a));
      }
    }

    // ----- the loop: the room from the cast, no stack
    if (li >= 0) {
      const sec = lesson.sections[li];
      await page.evaluate((sel) => document.querySelector(sel + ' .lp-map').scrollIntoView({ block: 'center' }), L);
      await page.waitForTimeout(400);
      const lp = await page.evaluate((L) => {
        const R = (e) => e.getBoundingClientRect();
        const slot = document.querySelector(L + ' .lp-room .slot');
        const zone = document.querySelector(L + ' .lp-zone[data-where="inside"]');
        const z = R(zone);
        const r = slot ? R(slot) : null;
        return { plates: document.querySelectorAll(L + ' .plates-plate').length, name: slot?.dataset.picture, alt: slot?.querySelector('[role="img"]')?.getAttribute('aria-label') || slot?.querySelector('img')?.alt || '', inside: !!r && r.width > 40 && r.left >= z.left && r.right <= z.right && r.top >= z.top && r.bottom <= z.bottom };
      }, L);
      check(`loop ${tag}: the room is the cast's room (a cutaway with the robot), described for screen readers, and no stack`, lp.plates === 0 && lp.name === ((sec.room && sec.room.picture) || 'cast-room') && lp.alt === ((sec.room && sec.room.alt) || sec.zones.inside) && lp.inside, JSON.stringify(lp));
    }
    check(`pictures ${tag}: no page errors`, problems.length === 0, problems.slice(0, 3).join(' | '));
    await context.close();
  }

  // ----- an empty picture list, served by the test: every picture is its drawn stand-in, and no
  // picture file is asked for, whatever guide/media/ holds
  {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const asked = [];
    await context.route(`**/media/${id}/present.json`, (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ pictures: [] }) }));
    await context.route(new RegExp(`/media/${id}/[\\w-]+\\.(png|webp|jpe?g|avif)$`), (r) => {
      asked.push(r.request().url().split('/').pop());
      return r.fulfill({ status: 404, body: '' });
    });
    const page = await context.newPage();
    const problems = [];
    page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
    page.on('console', (m) => m.type() === 'error' && !/^Failed to load resource/.test(m.text()) && problems.push('console: ' + m.text()));
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForSelector('html.is-ready', { timeout: 15000 });
    // pass every section, so that lazy images would be asked for if any pointed at a file
    await page.evaluate(async () => {
      for (const s of document.querySelectorAll('.sec')) {
        s.scrollIntoView();
        await new Promise((r) => setTimeout(r, 60));
      }
    });
    await page.waitForTimeout(400);
    const got = await page.evaluate(({ S, M, folder }) => ({
      imgs: [...document.images].map((i) => i.getAttribute('src') || '').filter((s) => s.includes(folder)),
      slots: [...document.querySelectorAll('.slot')].filter((s) => s.dataset.standIn !== 'yes').map((s) => s.dataset.picture),
      cards: [...document.querySelectorAll(M + ' .mn-card')].filter((c) => !c.querySelector('.pic-svg')).length,
      start: document.querySelector(S + ' .sit-start .slot')?.dataset.standIn || 'yes',
    }), { S, M, folder: `media/${id}/` });
    check('pictures (empty list, served by the test): every picture is its drawn stand-in, and no image points into the picture folder', !got.imgs.length && !got.slots.length && !got.cards && got.start === 'yes', JSON.stringify(got));
    check('pictures (empty list): no picture file is asked for, and no page errors', !asked.length && !problems.length, [...asked, ...problems].slice(0, 3).join(' | '));
    await context.close();
  }

  // ----- a planted picture list, served by the test: the generated pictures show in their slots
  {
    const planted = [sit && sit.start ? `${sit.start.picture}.png` : null, sit ? `${sit.questions[0].picture}.png` : null, `${(li >= 0 && lesson.sections[li].room && lesson.sections[li].room.picture) || 'cast-room'}.webp`].filter(Boolean);
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await context.route(`**/media/${id}/present.json`, (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ pictures: planted }) }));
    await context.route(new RegExp(`/media/${id}/[\\w-]+\\.(png|webp)$`), (r) => (planted.some((p) => r.request().url().endsWith('/' + p)) ? r.fulfill({ contentType: 'image/png', body: SLOT_PNG }) : r.fulfill({ status: 404, body: '' })));
    const page = await context.newPage();
    const problems = [];
    page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
    page.on('console', (m) => m.type() === 'error' && problems.push('console: ' + m.text()));
    page.on('response', (r) => r.status() >= 400 && !/favicon\.ico$/.test(r.url()) && problems.push(`http ${r.status()} ${r.url()}`));
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForSelector('html.is-ready', { timeout: 15000 });
    await page.waitForTimeout(800);
    if (sit) {
      await page.locator(`${S} .sit-go`).click();
      await page.waitForTimeout(500);
    }
    const got = await page.evaluate(({ S, L }) => {
      const at = (sel) => {
        const slot = document.querySelector(sel);
        const img = slot && slot.querySelector('img.pic-img');
        return slot ? { standIn: slot.dataset.standIn, src: img ? img.getAttribute('src') : '', loaded: !!img && img.complete && img.naturalWidth > 0, alt: img ? img.alt : '', drawingHidden: slot.querySelector('svg').getAttribute('aria-hidden') === 'true' } : null;
      };
      return { startBand: at(S + ' .sit-start .slot'), q1: at(S + ' .sit-pic .slot'), room: at(L + ' .lp-room .slot') };
    }, { S, L });
    const okSlot = (g, name, alt) => g && g.standIn === 'no' && g.src === `media/${id}/${name}` && g.loaded && g.alt === alt && g.drawingHidden;
    if (sit && sit.start) check('pictures: with a planted list, the start picture shows the saved file', okSlot(got.startBand, planted[0], sit.start.alt), JSON.stringify(got.startBand));
    if (sit) check('pictures: with a planted list, question 1 shows its saved picture, and only the listed ones are asked for', okSlot(got.q1, planted[1], sit.questions[0].alt), JSON.stringify(got.q1));
    if (li >= 0) check('pictures: with a planted list, the loop shows the saved room picture', okSlot(got.room, planted[planted.length - 1], (lesson.sections[li].room || {}).alt || ''), JSON.stringify(got.room));
    if (sit) {
      await page.locator(`${S} .qz-next`).click();
      await page.waitForTimeout(250);
      const q2 = await page.evaluate((S) => ({ standIn: document.querySelector(S + ' .sit-pic .slot').dataset.standIn, imgs: document.querySelectorAll(S + ' .sit-pic img').length }), S);
      check('pictures: a question whose picture is not on the list keeps its stand-in', q2.standIn === 'yes' && q2.imgs === 0, JSON.stringify(q2));
    }
    check('pictures (planted list): no page errors and no request for a file that is not there', problems.length === 0, problems.slice(0, 3).join(' | '));
    await context.close();
  }
}

try {
  const ids = only ? [only] : JSON.parse(await readFile(resolve(root, 'guide/lessons/index.json'), 'utf8'));

  // Library page
  if (part('basics')) {
    console.log('\nlibrary');
    const lib = await open(base);
    check('library lists every lesson', (await lib.page.locator('a.lib-card').count()) === JSON.parse(await readFile(resolve(root, 'guide/lessons/index.json'), 'utf8')).length);
    await lib.page.locator('a.lib-card').first().click();
    await lib.page.waitForSelector('.lesson h1', { timeout: 10000 });
    check('a library card opens its lesson', /\?lesson=/.test(lib.page.url()));
    check('library: no page errors', lib.problems.length === 0, lib.problems.slice(0, 3).join(' | '));
    await lib.context.close();
  }

  for (const id of ids) await testLesson(id);
} catch (err) {
  failures++;
  console.log('  FAIL  the self-test itself stopped: ' + err.message);
} finally {
  await browser.close();
  server.kill();
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
