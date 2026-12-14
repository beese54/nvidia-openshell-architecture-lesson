// Page engine entry.
//
//   index.html                 the library: every lesson listed in lessons/index.json
//   index.html?lesson=<id>     one lesson, drawn from lessons/<id>.json
//
// A lesson is an ordered list of sections. Each section type has one module in src/sections/
// that turns its data into DOM. Nothing here knows about any particular topic.
//
// Two depths. The header holds one switch, "Show the detail" (?detail=1 in the address). Any
// section, part or item may carry a `detail` field: it is drawn inside an element marked .d2,
// which is shown only when the switch is on. A `forMe` field is drawn as one line, "What this
// means for me", at the end of its section or item. A section module may load data files of its
// own before it is drawn (`load`), and may say it draws its own forMe line (`ownsForMe`).

import { esc, h, pad2, rich } from './markup.js';
import { initNotes } from './notes.js';
import { initCites } from './cite.js';
import { depth } from './state.js';
import { renderLibrary } from './library.js';
import { PICTURE_DEFS } from './picturelib.js';
import hero from './sections/hero.js';
import bigPicture from './sections/bigpicture.js';
import mnemonic from './sections/mnemonic.js';
import explorer from './sections/explorer.js';
import journey from './sections/journey.js';
import decoder from './sections/decoder.js';
import twoPlaces from './sections/twoplaces.js';
import compare from './sections/compare.js';
import recall from './sections/recall.js';
import recap from './sections/recap.js';
import situation from './sections/situation.js';
import plan from './sections/plan.js';
import threatMap from './sections/threatmap.js';
import loop from './sections/loop.js';
import further from './sections/further.js';
import weakMap from './sections/weakmap.js';
import report from './sections/report.js';
import { loadMedia } from './media.js';

const SECTIONS = Object.fromEntries([hero, bigPicture, mnemonic, explorer, journey, decoder, twoPlaces, compare, recall, recap, situation, plan, threatMap, loop, further, weakMap, report].map((s) => [s.type, s]));
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

async function getJson(path) {
  const res = await fetch(path, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${path}: ${res.status} ${res.statusText}`);
  return res.json();
}

// A section marked "hold" is written but not yet shown: the reader is meant to find its answer
// out for themselves first. Nothing on the page counts it or links to it until the mark is removed.
function released(lesson) {
  return { ...lesson, sections: (lesson.sections || []).filter((s) => !s.hold) };
}

// Hatch patterns and other shared <defs> for the mnemonic pictures, once per page.
function injectPictureDefs() {
  if (!PICTURE_DEFS || document.getElementById('picture-defs')) return;
  const holder = document.createElement('div');
  holder.innerHTML = `<svg id="picture-defs" width="0" height="0" aria-hidden="true" focusable="false" style="position:absolute"><defs>${PICTURE_DEFS}</defs></svg>`;
  document.body.prepend(holder.firstElementChild);
}

async function boot() {
  const app = document.getElementById('app');
  injectPictureDefs();
  const id = new URLSearchParams(location.search).get('lesson');
  try {
    if (id !== null && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) throw new Error('That lesson name is not valid.');
    const ids = await getJson('lessons/index.json');
    const library = (await Promise.all(ids.map((x) => getJson(`lessons/${x}.json`)))).map(released);
    if (!id) {
      document.title = 'Visual lessons';
      renderLibrary(app, library);
    } else {
      const lesson = library.find((l) => l.id === id) || released(await getJson(`lessons/${id}.json`));
      await renderLesson(app, lesson, library);
    }
    document.documentElement.classList.add('is-ready');
  } catch (err) {
    console.error(err);
    app.innerHTML = `<div class="fail">
      <h1>This lesson could not be opened</h1>
      <p>${esc(err.message)}</p>
      <p>The page has to be served over http, not opened as a file. From the project folder run <code>npm run serve</code>, then open <code>http://127.0.0.1:5173/</code>.</p>
      <p><a href="./">Back to all lessons</a></p>
    </div>`;
  }
}

async function renderLesson(app, lesson, library) {
  document.title = `${lesson.meta.title} · Visual lessons`;
  document.documentElement.dataset.shape = lesson.shape;
  const partById = new Map(lesson.parts.map((p) => [p.id, p]));
  const sections = lesson.sections.filter((s) => SECTIONS[s.type]);
  // Generated pictures beyond the phrase's words: only a lesson that says it has a picture folder asks for its list.
  if (lesson.meta.pictures) await loadMedia(lesson.id);
  const ctxBase = { lesson, partById, library, reducedMotion, getJson: (p) => getJson(`lessons/${p}`) };
  // Data files a section needs, fetched before anything is drawn so a section is never half-built.
  const loaded = await Promise.all(sections.map((s) => (SECTIONS[s.type].load ? SECTIONS[s.type].load(s, ctxBase) : null)));
  // A lesson with two sections of one type can give each its own short name for the rail.
  const labels = sections.map((s) => s.label || SECTIONS[s.type].label(ctxBase));

  const page = h(`<div class="lesson has-focus">
    <header class="bar">
      <a class="bar-home" href="./"><span aria-hidden="true">←</span> All lessons</a>
      <p class="bar-title"><span>${esc(lesson.meta.kicker)}</span> ${esc(lesson.meta.title)}</p>
      <div class="bar-end">
        <button type="button" class="bar-detail" aria-pressed="${depth.on}" aria-label="Show the detail: commands, file names and settings"><i aria-hidden="true"></i><span class="bar-detail-w">Show the </span>detail</button>
        <p class="bar-count" aria-hidden="true"><b>01</b> / ${pad2(sections.length)}</p>
      </div>
    </header>
    <nav class="rail" aria-label="Sections of this lesson">
      <ol>
        ${sections.map((s, i) => `<li><a href="#s${i + 1}" data-i="${i}"><span class="rail-dot"></span><span class="rail-label">${esc(labels[i])}</span></a></li>`).join('')}
      </ol>
    </nav>
    <main class="sections"></main>
    <footer class="foot">
      <p>${esc(lesson.meta.kicker)} · ${esc(lesson.meta.title)}</p>
      <p>Drawn in code from one file<span class="d2">, <code>lessons/${esc(lesson.id)}.json</code></span>. Set in Bricolage Grotesque and IBM Plex.</p>
    </footer>
  </div>`);
  const main = page.querySelector('.sections');
  const wrappers = [];
  app.replaceChildren(page);

  function goTo(i) {
    const target = wrappers[i];
    if (!target) return;
    target.scrollIntoView({ behavior: reducedMotion.matches ? 'auto' : 'smooth', block: 'start' });
    // Move keyboard focus with the scroll, so Tab carries on from the new section.
    const heading = target.querySelector('h1, h2');
    if (heading) {
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
  }

  sections.forEach((section, i) => {
    const mod = SECTIONS[section.type];
    const ctx = { ...ctxBase, index: i, data: loaded[i], goNext: () => goTo(i + 1), goTo };
    const isHero = section.type === 'hero';
    const wrap = h(`<section class="sec sec-${esc(section.type.toLowerCase())}" id="s${i + 1}" data-type="${esc(section.type)}" aria-labelledby="s${i + 1}-h">
      <div class="sec-inner">
        ${
          isHero
            ? ''
            : `<header class="sec-head">
                <p class="eyebrow"><span>${pad2(i + 1)}</span>${esc(labels[i])}</p>
                <h2 id="s${i + 1}-h">${esc(section.title)}</h2>
                ${section.body && section.type !== 'bigPicture' ? `<p class="sec-body">${rich(section.body, lesson)}</p>` : ''}
              </header>`
        }
        <div class="sec-content"></div>
        ${section.detail ? `<div class="sec-detail d2"><p class="tag">The detail</p><p>${rich(section.detail, lesson)}</p></div>` : ''}
        ${section.forMe && !mod.ownsForMe ? `<p class="forme"><span class="forme-h">What this means for me</span> ${rich(section.forMe, lesson)}</p>` : ''}
        ${
          i < sections.length - 1 && !isHero
            ? `<footer class="sec-foot"><button type="button" class="next-cue"><span>Next</span><b>${esc(labels[i + 1])}</b><i aria-hidden="true">↓</i></button></footer>`
            : ''
        }
      </div>
    </section>`);
    wrap.querySelector('.sec-content').appendChild(mod.render(section, ctx));
    const cue = wrap.querySelector('.next-cue');
    if (cue) cue.addEventListener('click', () => goTo(i + 1));
    if (i > 0) wrap.classList.add('js-reveal');
    main.appendChild(wrap);
    wrappers.push(wrap);
    // mount() runs with the section already in the page, so drawings can measure themselves.
    mod.mount?.(wrap, section, ctx);
  });

  initNotes(lesson);
  initCites('data/claims.json');
  const detailBtn = page.querySelector('.bar-detail');
  detailBtn.addEventListener('click', () => depth.toggle());
  depth.subscribe((on) => detailBtn.setAttribute('aria-pressed', String(on)));

  // Rail: follow the section that is on screen, and reveal each section the first time it is seen.
  const links = [...page.querySelectorAll('.rail a')];
  const count = page.querySelector('.bar-count b');
  links.forEach((a) =>
    a.addEventListener('click', (e) => {
      e.preventDefault();
      goTo(Number(a.dataset.i));
    }),
  );
  const seen = new IntersectionObserver(
    (entries) => {
      // A section taller than the window can never be 18% in view: for it, filling
      // a good part of the window is enough.
      for (const en of entries) if (en.isIntersecting && (en.intersectionRatio >= 0.18 || en.intersectionRect.height >= innerHeight * 0.4)) en.target.classList.add('in-view');
    },
    { threshold: [0, 0.05, 0.1, 0.18] },
  );
  wrappers.forEach((w) => seen.observe(w));

  let current = -1;
  let reading = -1;
  function track() {
    const mid = innerHeight * 0.45;
    let now = 0;
    wrappers.forEach((w, i) => {
      if (w.getBoundingClientRect().top <= mid) now = i;
    });
    // Reading focus: the section a third of the way down the window is the one being read. It
    // is at full strength and the others step back. (The rail changes a little earlier.)
    const line = innerHeight * 0.33;
    let read = 0;
    wrappers.forEach((w, i) => {
      if (w.getBoundingClientRect().top <= line) read = i;
    });
    if (read !== reading) {
      reading = read;
      wrappers.forEach((w, i) => w.classList.toggle('is-current', i === read));
    }
    if (now === current) return;
    current = now;
    links.forEach((a, i) => {
      a.classList.toggle('is-now', i === now);
      a.classList.toggle('is-done', i < now);
      if (i === now) a.setAttribute('aria-current', 'true');
      else a.removeAttribute('aria-current');
    });

    count.textContent = pad2(now + 1);
    page.dataset.section = sections[now].type;
    page.classList.toggle('is-past-hero', now > 0);
  }
  addEventListener('scroll', track, { passive: true });
  addEventListener('resize', track);
  track();
}

boot();
