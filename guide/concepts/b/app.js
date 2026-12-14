// Concept B, the floor plan. One picture carried from the hero to the reader's own setup.
// All lesson text and every number comes from the data files, fetched here at run time.

import { esc } from '../../src/markup.js';
import { figureChrome, cap } from '../../src/figure.js';
import { resolveState, diffStates, createPlan, miniPlan, because, subIsPlain } from './plan.js';

const app = document.getElementById('app');
const get = (p) => fetch(p).then((r) => { if (!r.ok) throw new Error(`${p}: ${r.status}`); return r.json(); });

let lesson, data, threats;
try {
  [lesson, data, threats] = await Promise.all([
    get('../../lessons/openshell-safe-room.json'),
    get('../../lessons/parts/situation.json'),
    get('../../lessons/parts/threats.json'),
  ]);
} catch (err) {
  app.innerHTML = `<div class="fail"><h1>The lesson did not load</h1><p>${esc(err.message)}</p><p>Open this page through a local server, for example <code>node tools/serve.mjs</code>.</p></div>`;
  throw err;
}
const sit = data.situation;
const topo = data.topology;
const parts = new Map(lesson.parts.map((p) => [p.id, p]));
const glossary = new Map(Object.entries(lesson.glossary || {}).map(([k, v]) => [k.toLowerCase(), { term: k, meaning: v }]));
const risks = new Map(threats.items.map((r) => [r.id, r]));
const narrow = matchMedia('(max-width: 860px)');
const still = matchMedia('(prefers-reduced-motion: reduce)');

// The evidence rows are large, so they load after the page is up.
let claims = null;
const claimsReady = get('../../data/claims.json').then((c) => { claims = c.rows; tintMarks(); }).catch(() => { claims = {}; });

// ------------------------------------------------------------------ text
const doesNot = (p) => (p.facts.find((x) => /not stop/i.test(x.label)) || {}).value || '';
const inRoom = (p) => (p.facts.find((x) => /in the room/i.test(x.label)) || {}).value || '';
const firstSentence = (t) => (t.match(/^.*?[.!?](?:\s*\{\{[^}]+\}\})?(?=\s|$)/) || [t])[0];
const lastSentence = (t) => t.split(/(?<=[.!?])\s+/).pop();

function mark(ids, gap = false) {
  ids = (ids || []).filter(Boolean);
  if (!ids.length) return '';
  const label = gap ? 'A gap in the docs' : ids.length === 1 ? 'Source' : `${ids.length} sources`;
  return `<button type="button" class="src${gap ? ' src--gap' : ''}" data-ids="${esc(ids.join(','))}" aria-label="${label}: show">${gap ? '?' : ids.length}</button>`;
}
function rich(text) {
  return esc(text)
    .replace(/\s*\{\{([^}]+)\}\}/g, (_, ids) => `&#8239;${mark(ids.split(',').map((s) => s.trim()))}`)
    .replace(/\[\[([^\]]+)\]\]/g, (_, inner) => {
      const [shown, key = shown] = inner.split('|');
      const entry = glossary.get(key.trim().toLowerCase());
      return entry ? `<button type="button" class="term" data-term="${esc(entry.term)}">${shown}</button>` : shown;
    })
    .replace(/`([^`]+)`/g, '<code>$1</code>');
}
const STATUS = { verified: 'checked against its source', inferred: 'our own reasoning', unverified: 'not confirmed', withdrawn: 'withdrawn' };
function tintMarks(root = document) {
  if (!claims) return;
  for (const el of root.querySelectorAll('.src:not([data-tint])')) {
    el.dataset.tint = '1';
    const rows = el.dataset.ids.split(',').map((id) => claims[id]).filter(Boolean);
    if (rows.some((r) => r.status === 'inferred')) el.classList.add('src--ours');
    if (rows.some((r) => r.status === 'unverified')) el.classList.add('src--gap');
  }
}
function srcHtml(el) {
  const ids = el.dataset.ids.split(',');
  const gap = el.classList.contains('src--gap') && el.textContent === '?';
  const head = gap ? 'What the docs leave open' : ids.length > 1 ? `${ids.length} sources for this` : 'The source for this';
  if (!claims) return `<span class="note-term">${head}</span><span class="note-text">Fetching the evidence rows.</span>`;
  return `<span class="note-term">${head}</span><ol class="srcl">${ids.map((id) => {
    const r = claims[id];
    if (!r) return `<li><p class="srcl-c">No row with the id ${esc(id)} was found.</p></li>`;
    return `<li class="st-${esc(r.status)}"><p class="srcl-h"><span class="bdg">${esc(r.badge)}</span><span class="srcl-st">${STATUS[r.status] || esc(r.status)}</span></p><p class="srcl-c">${esc(r.claim).replace(/`([^`]+)`/g, '<code>$1</code>')}</p></li>`;
  }).join('')}</ol>`;
}

// ------------------------------------------------------------------ floating notes
function makePop(cls) {
  const el = document.createElement('div');
  el.className = `note b-pop ${cls}`;
  el.hidden = true;
  document.body.appendChild(el);
  const pop = {
    el, anchor: null, pinned: false,
    show(anchor, html, pin = false) {
      pop.anchor = anchor; pop.pinned = pin;
      el.innerHTML = html; el.hidden = false;
      el.classList.toggle('is-pinned', pin);
      tintMarks(el);
      pop.place();
    },
    hide() { pop.anchor = null; pop.pinned = false; el.hidden = true; },
    place() {
      if (!pop.anchor || !pop.anchor.isConnected) return;
      const r = pop.anchor.getBoundingClientRect();
      const gap = 10, margin = 10;
      el.style.left = '0px'; el.style.top = '0px'; el.style.maxHeight = '';
      const w = el.offsetWidth;
      let hgt = el.offsetHeight;
      let left = Math.max(margin, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - margin));
      const roomBelow = innerHeight - r.bottom - gap - margin;
      const roomAbove = r.top - gap - margin;
      const below = hgt <= roomBelow || roomBelow >= roomAbove;
      const room = Math.max(120, below ? roomBelow : roomAbove);
      el.classList.toggle('is-scroll', hgt > room);
      if (hgt > room) { el.style.maxHeight = `${room}px`; hgt = room; }
      const top = below ? r.bottom + gap : r.top - gap - hgt;
      el.style.left = `${Math.round(left + scrollX)}px`;
      el.style.top = `${Math.round(top + scrollY)}px`;
      el.dataset.side = below ? 'below' : 'above';
      el.style.setProperty('--arrow-x', `${Math.round(Math.max(14, Math.min(w - 14, r.left + r.width / 2 - left)))}px`);
    },
  };
  return pop;
}
const tip = makePop('b-tip');
const card = makePop('b-card');
const src = makePop('b-src');
card.el.tabIndex = -1;

const noteTarget = (t) => (t instanceof Element ? t.closest('.src, .term, .tok') : null);
function noteHtml(el) {
  if (el.classList.contains('src')) return srcHtml(el);
  if (el.classList.contains('term')) {
    const entry = glossary.get((el.dataset.term || '').toLowerCase());
    return entry ? `<span class="note-term">${esc(entry.term)}</span><span class="note-text">${rich(entry.meaning)}</span>` : '';
  }
  return `<span class="note-term">${el.dataset.yours ? 'An example: put your own here' : 'What this line means'}</span><span class="note-text">${esc(el.dataset.means)}</span>`;
}
document.addEventListener('pointerover', (e) => {
  if (e.pointerType !== 'mouse' || src.pinned) return;
  const t = noteTarget(e.target);
  if (t && !src.el.contains(t)) src.show(t, noteHtml(t), false);
});
document.addEventListener('pointerout', (e) => {
  if (e.pointerType !== 'mouse' || src.pinned) return;
  if (noteTarget(e.target)) src.hide();
});
document.addEventListener('focusin', (e) => {
  const t = noteTarget(e.target);
  if (t && !src.pinned && t.matches(':focus-visible') && !src.el.contains(t)) src.show(t, noteHtml(t), false);
});
document.addEventListener('focusout', (e) => { if (noteTarget(e.target) && !src.pinned) src.hide(); });
document.addEventListener('click', (e) => {
  const t = noteTarget(e.target);
  if (t && !src.el.contains(t)) {
    e.preventDefault();
    if (src.pinned && src.anchor === t) src.hide(); else src.show(t, noteHtml(t), true);
    return;
  }
  if (src.el.contains(e.target)) return;
  if (src.pinned) { src.hide(); if (card.el.contains(e.target)) return; }
  if (card.pinned && !card.el.contains(e.target) && !(e.target instanceof Element && e.target.closest('[data-node], [data-edge]'))) card.hide();
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (!src.el.hidden) { const a = src.anchor; src.hide(); if (a && a.isConnected) a.focus(); } else if (!card.el.hidden) { const a = card.anchor; card.hide(); if (a && a.isConnected) a.focus(); } else tip.hide();
});
const replace = () => { tip.place(); card.place(); src.place(); };
addEventListener('resize', replace);
addEventListener('scroll', replace, { passive: true });

// ------------------------------------------------------------------ what a place says when asked
const STATUS_WORD = { checked: 'Checked on the way', allowed: 'Let through', blocked: 'Refused' };
function nodeTip(n) {
  const part = n.layer && parts.get(n.layer);
  return `<span class="note-term">${part ? `Layer ${part.n} · ${esc(part.name)}` : n.ours ? 'Our addition' : n.kind === 'chip' ? 'A place beyond the room' : 'On the plan'}</span><span class="note-text">${esc(n.name)}</span>${detail ? `<span class="b-tip-sub">${esc(n.sub)}</span>` : ''}<span class="b-tip-hint">Press it for what it stops and does not stop.</span>`;
}
function nodeCard(n, state) {
  const part = n.layer && parts.get(n.layer);
  const paths = state.edges.filter((e) => e.from === n.id || e.to === n.id);
  const other = (e) => state.nodeById.get(e.from === n.id ? e.to : e.from);
  return `<p class="note-term">${part ? `Layer ${part.n} of ${lesson.parts.length} · ${esc(part.name)}` : n.ours ? 'Our addition, not part of OpenShell' : n.kind === 'chip' ? 'A place beyond the room' : 'On the plan'}</p>
    <h4 class="cd-h">${esc(n.name)}${mark(n.rows)}</h4>
    ${subIsPlain(n) ? `<p class="cd-p">${esc(cap(n.sub))}.</p>` : `<p class="cd-sub d2"><span>Technical name</span>${esc(n.sub)}</p>`}
    ${n.gap ? `<p class="cd-gap"><b>A gap in the docs.</b> ${esc(firstGapSentence(n.gap.rule.say))}${mark(n.gap.rows, true)}</p>` : ''}
    ${part ? `<div class="cd-two"><div class="b-stops"><h5>What it stops</h5><p>${rich(part.stops)}</p></div><div class="b-not"><h5>What it does not stop</h5><p>${rich(doesNot(part))}</p></div></div>` : ''}
    ${paths.length ? `<h5 class="cd-ph">Paths to and from here</h5><ul class="cd-paths">${paths.map((e) => `<li class="is-${e.status}${e.ours ? ' is-ours' : ''}"><b>${e.from === n.id ? 'To' : 'From'} ${esc(shortName(other(e)))}</b> ${esc(e.label)}. <i>${STATUS_WORD[e.status]}${e.ours ? ', by our design' : ''}.</i>${mark(e.rows)}</li>`).join('')}</ul>` : ''}`;
}
const shortName = (n) => (n.name.includes(':') ? n.name.split(':')[0] : n.name).replace(/^The /, 'the ').replace(/^A /, 'a ');
const firstGapSentence = (t) => (t.split(/(?<=[.!?])\s+/).find((s) => /do(es)? not say|disagree|nothing was found|was not found/i.test(s)) || '');
function edgeTip(e, state) {
  return `<span class="note-term">A path · ${STATUS_WORD[e.status]}${e.ours ? ' · ours' : ''}</span><span class="note-text"><b>${esc(cap(shortName(state.nodeById.get(e.from))))} to ${esc(shortName(state.nodeById.get(e.to)))}:</b> ${esc(e.label)}.${mark(e.rows)}</span>`;
}
function planEvents(kind, item, el, type, state) {
  if (kind === 'node') {
    if (type === 'enter') { if (!(card.pinned && card.anchor === el)) tip.show(el, nodeTip(item)); }
    else if (type === 'leave') tip.hide();
    else {
      tip.hide();
      if (card.pinned && card.anchor === el) return card.hide();
      card.show(el, nodeCard(item, state), true);
    }
  } else if (type === 'enter') tip.show(el, edgeTip(item, state));
  else if (type === 'leave') tip.hide();
  else { card.show(el, edgeTip(item, state), true); }
}

// ------------------------------------------------------------------ answers, kept in the address
const order = sit.questions.map((q) => q.id);
function readAnswers() {
  const p = new URLSearchParams(location.search);
  const a = {};
  for (const q of sit.questions) {
    const raw = p.get(q.id);
    const ids = q.choices.map((c) => c.id);
    if (q.multi) {
      let got = raw ? raw.split(',').filter((x) => ids.includes(x)) : [];
      const excl = got.find((x) => q.choices.find((c) => c.id === x).exclusive);
      if (excl) got = [excl];
      a[q.id] = got.length ? ids.filter((x) => got.includes(x)) : [...sit.default[q.id]];
    } else a[q.id] = ids.includes(raw) ? raw : sit.default[q.id];
  }
  return a;
}
function writeAddress() {
  const bits = order.map((id) => `${id}=${[].concat(answers[id]).join(',')}`);
  if (detail) bits.push('detail=1');
  history.replaceState(null, '', `?${bits.join('&')}${location.hash}`);
}
let answers = readAnswers();
let detail = new URLSearchParams(location.search).get('detail') === '1';
let state = resolveState(data, answers);
let prev = null;
let changes = [];
let lastPick = null; // { q, label }
let cur = 0; // the open question

const choice = (q, id) => q.choices.find((c) => c.id === id);
function answerLabel(q) {
  const ids = [].concat(answers[q.id]);
  const first = choice(q, ids[0]).label;
  return ids.length === 1 ? first : ids.length === 2 ? `${first} + ${choice(q, ids[1]).label}` : `${first} + ${ids.length - 1} more`;
}

// ------------------------------------------------------------------ the page
const m = lesson.meta;
const mn = lesson.mnemonic;
const mnSec = lesson.sections.find((s) => s.type === 'mnemonic') || {};
const fence = parts.get('fence');
const arrow = '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M9 2v13M3.5 9.5 9 15l5.5-5.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

app.innerHTML = `
<header class="bar b-bar">
  <a class="bar-home" href="../../">&larr; All lessons</a>
  <p class="bar-title"><span>${esc(m.kicker)}</span>${esc(m.title)}</p>
  <button type="button" class="b-detail" aria-pressed="false"><i aria-hidden="true"></i><span>Show the detail</span></button>
</header>
<main>
<section class="sec sec-hero b-hero" id="hero" aria-labelledby="hero-h"><div class="sec-inner"><div class="hero">
  <div class="hero-txt">
    <div class="hero-top">
      <p class="kicker">${esc(m.kicker)}</p>
      <h1 id="hero-h">${esc(m.title)}</h1>
      <p class="promise">${esc(lastSentence(m.promise))}</p>
      <div class="hero-go">
        <a class="hero-cta" href="#mine">Draw the plan for my setup ${arrow}</a>
        <a class="b-link" href="#words">or meet the eight layers first</a>
      </div>
    </div>
    <div class="hero-keep">
      <p class="hero-keep-h">What the wall does not stop</p>
      <p class="b-keep">${rich(firstSentence(doesNot(fence)))}</p>
    </div>
  </div>
  <figure class="fig hero-fig b-fig">
    ${figureChrome(1, 'The room, seen from above')}
    <div class="b-hero-plan" id="hero-plan"></div>
    <figcaption><b>Fig. 1</b>The building is your machine. The numbers are the ${lesson.parts.length} layers. <span class="b-step"><span class="key"></span>${esc(cap(lesson.traveller))}, step by step: <q id="hero-step"></q></span></figcaption>
  </figure>
</div></div></section>

<section class="sec b-words" id="words" aria-labelledby="words-h"><div class="sec-inner">
  <header class="sec-head">
    <p class="eyebrow"><span>02</span>${esc(mnSec.title || 'The mnemonic')}</p>
    <h2 id="words-h" class="b-phrase">${mn.words.map((w) => `<span class="mn-w"><b>${esc(w.word[0])}</b>${esc(w.word.slice(1))}</span>`).join(' ')}</h2>
    <p class="sec-body">${esc(mn.how)}</p>
  </header>
  <div class="b-wgrid">
    <ol class="b-wlist" role="tablist" aria-label="The ${lesson.parts.length} layers" aria-orientation="vertical">
      ${mn.words.map((w, i) => { const p = parts.get(w.part); return `<li><button type="button" role="tab" class="b-wtab" id="wt-${esc(p.id)}" data-part="${esc(p.id)}" aria-selected="false" aria-controls="wpanel" tabindex="-1"><span class="b-ww"><b>${esc(w.word[0])}</b>${esc(w.word.slice(1))}</span><span class="b-wn"><i>${p.n}</i>${esc(p.name)}</span></button></li>`; }).join('')}
    </ol>
    <figure class="fig b-wfig">
      ${figureChrome(2, 'Where each layer is')}
      <div class="b-words-plan" id="words-plan"></div>
    </figure>
    <div class="panel b-wpanel" id="wpanel" role="tabpanel" tabindex="-1"></div>
  </div>
</div></section>

<section class="sec b-mine" id="mine" aria-labelledby="mine-h"><div class="sec-inner">
  <div class="b-qcol">
    <header class="sec-head">
      <p class="eyebrow"><span>03</span>Your situation</p>
      <h2 id="mine-h">${cap(numberWord(sit.questions.length))} answers redraw the plan</h2>
    </header>
    <div class="qz" id="qz"></div>
  </div>
  <figure class="fig b-live">
    ${figureChrome(3, 'The plan for your answers')}
    <div class="b-live-plan" id="live-plan"></div>
    <div class="b-strip" id="strip" aria-live="polite"></div>
  </figure>
</div></section>

<section class="sec b-act" id="why" aria-labelledby="why-h"><div class="sec-inner">
  <header class="sec-head">
    <p class="eyebrow"><span>04</span>Your plan of action</p>
    <h2 id="why-h">Why your plan looks like this</h2>
    <div class="b-for" id="for"></div>
  </header>
  <div class="b-whys" id="whys"></div>
</div></section>

<section class="sec b-act" id="do" aria-labelledby="do-h"><div class="sec-inner">
  <header class="sec-head">
    <p class="eyebrow"><span>04</span>Your plan of action, continued</p>
    <h2 id="do-h">What to do, one line at a time</h2>
    <p class="sec-body" id="do-lead"></p>
  </header>
  <div class="b-dos" id="dos"></div>
  <div class="b-policy d2" id="policy"></div>
</div></section>

<section class="sec b-act" id="risks" aria-labelledby="risks-h"><div class="sec-inner">
  <header class="sec-head">
    <p class="eyebrow"><span>04</span>Your plan of action, last part</p>
    <h2 id="risks-h">What can still go wrong</h2>
    <p class="b-oursnote"><em class="hand">ours</em>${esc(threats.mappingNote)}</p>
  </header>
  <div class="b-risks" id="risklist"></div>
  <div class="b-rest" id="riskrest"></div>
  <p class="b-attr">${rich(threats.source.attribution)}</p>
</div></section>
</main>
<footer class="foot"><span>${esc(m.describes)}</span><span>Concept B · the floor plan · drawn from the lesson's data</span></footer>`;

function numberWord(n) { return ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'][n] || String(n); }

const $ = (s) => document.querySelector(s);

// ------------------------------------------------------------------ 1 hero
const heroPlan = createPlan($('#hero-plan'), { topo, parts, on: planEvents });
function drawHero() { heroPlan.update(resolveState(data, sit.default), { detail, changes: [] }); }
drawHero();

(function walk() {
  const out = $('#hero-step');
  const st = heroPlan.state;
  const layerOf = (id) => (st.nodeById.get(id) || {}).layer;
  const steps = [
    { e: st.edges.find((e) => e.request && e.status === 'blocked'), move: true },
    { e: st.edges.find((e) => e.request && e.status !== 'blocked' && layerOf(e.to) === 'guard'), move: true },
    ...st.edges.filter((e) => !e.ours && layerOf(e.to) === 'guard' && ['rulebook', 'keys'].includes(layerOf(e.from))).map((e) => ({ e, move: false })),
    { e: st.edges.find((e) => e.request && e.status !== 'blocked' && layerOf(e.from) === 'guard'), move: true },
    { e: st.edges.find((e) => layerOf(e.from) === 'guard' && layerOf(e.to) === 'witness'), move: false },
  ].filter((x) => x.e);
  const ask = steps.find((x) => x.move && x.e.status !== 'blocked');
  const say = (e) => { out.textContent = e.label; };
  if (ask) say(ask.e);
  if (still.matches || !steps.length) return;
  let seen = true;
  new IntersectionObserver(([en]) => { seen = en.isIntersecting; heroPlan.pause(!seen); }, { threshold: 0.2 }).observe($('#hero-plan'));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const frame = () => new Promise((r) => requestAnimationFrame(r));
  const lit = (e, on) => {
    for (const el of [heroPlan.edgeEl(e.id), heroPlan.nodeEl(e.from), heroPlan.nodeEl(e.to)]) if (el) el.classList.toggle('is-hit', on);
  };
  (async () => {
    await sleep(900);
    for (;;) {
      for (const step of steps) {
        while (!seen || document.hidden) await sleep(400);
        say(step.e);
        lit(step.e, true);
        if (step.move) {
          const p0 = heroPlan.route(step.e.id);
          const len = p0 ? p0.getTotalLength() : 0;
          const dur = Math.max(700, (len / 95) * 1000);
          const t0 = performance.now();
          for (;;) {
            const k = Math.min(1, (performance.now() - t0) / dur);
            const p = heroPlan.route(step.e.id);
            if (p) { const pt = p.getPointAtLength(p.getTotalLength() * (k < 0.5 ? 2 * k * k : 1 - 2 * (1 - k) * (1 - k))); heroPlan.dot(pt.x, pt.y); }
            if (k >= 1) break;
            await frame();
          }
          await sleep(step.e.status === 'blocked' ? 1500 : 900);
        } else await sleep(1700);
        lit(step.e, false);
      }
      await sleep(600);
    }
  })();
})();

// ------------------------------------------------------------------ 2 the eight words
const wordsPlan = createPlan($('#words-plan'), {
  topo, parts,
  on(kind, item, el, type) {
    if (kind !== 'node' || !item.layer) return;
    if (type === 'click' || (type === 'enter' && el.matches(':hover'))) pickWord(item.layer, false);
  },
});
let word = mn.words[3] ? mn.words[3].part : mn.words[0].part;
function pickWord(id, focus) {
  word = id;
  const p = parts.get(id);
  const w = mn.words.find((x) => x.part === id);
  for (const t of document.querySelectorAll('.b-wtab')) {
    const on = t.dataset.part === id;
    t.setAttribute('aria-selected', on);
    t.tabIndex = on ? 0 : -1;
    if (on && focus) t.focus();
  }
  const panel = $('#wpanel');
  panel.setAttribute('aria-labelledby', `wt-${id}`);
  panel.innerHTML = `
    <p class="p-meta"><span>Layer ${p.n} of ${lesson.parts.length}</span><b>On the plan: ${esc(inRoom(p))}</b></p>
    <h3 class="b-wname">${esc(p.name)}</h3>
    <p class="b-wshort">${rich(p.short)}</p>
    <p class="b-wtie"><b>&ldquo;${esc(w.word)}&rdquo;</b> ${rich(w.why)}</p>
    <div class="b-two">
      <div class="b-stops"><h4>What it stops</h4><p>${rich(p.stops)}</p></div>
      <div class="b-not"><h4>What it does not stop</h4><p>${rich(doesNot(p))}</p></div>
    </div>
    <div class="b-depth d2"><h4>The detail</h4><p>${rich(p.detail)}</p></div>`;
  tintMarks(panel);
  // On a narrow screen the card opens under the word that was chosen.
  const li = $(`#wt-${id}`).parentElement;
  if (narrow.matches) li.after(panel); else $('.b-wgrid').append(panel);
  wordsPlan.update(resolveState(data, sit.default), { detail: false, active: id, annotate: false, dot: false, still: true });
}
$('.b-wlist').addEventListener('click', (e) => { const t = e.target.closest('.b-wtab'); if (t) pickWord(t.dataset.part, false); });
$('.b-wlist').addEventListener('pointerover', (e) => { const t = e.target.closest('.b-wtab'); if (t && e.pointerType === 'mouse' && !narrow.matches && t.dataset.part !== word) pickWord(t.dataset.part, false); });
$('.b-wlist').addEventListener('keydown', (e) => {
  const i = mn.words.findIndex((x) => x.part === word);
  const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
  const to = e.key === 'Home' ? 0 : e.key === 'End' ? mn.words.length - 1 : step ? (i + step + mn.words.length) % mn.words.length : -1;
  if (to < 0) return;
  e.preventDefault();
  pickWord(mn.words[to].part, true);
});
narrow.addEventListener('change', () => pickWord(word, false));
pickWord(word, false);

// ------------------------------------------------------------------ 3 the questions and the live plan
const livePlan = createPlan($('#live-plan'), { topo, parts, on: planEvents });
const qz = $('#qz');

function renderQuiz(focusId) {
  const q = sit.questions[cur];
  const sel = [].concat(answers[q.id]);
  qz.innerHTML = `
    <div class="qz-panel" id="qp" role="tabpanel" aria-labelledby="qt-${esc(q.id)}">
      <p class="qz-count">Question ${cur + 1} of ${sit.questions.length}${q.multi ? ' · choose every one that applies' : ''}</p>
      <h3 class="qz-ask" id="qz-ask">${esc(q.ask)}</h3>
      <div class="qz-chips" role="${q.multi ? 'group' : 'radiogroup'}" aria-labelledby="qz-ask">
        ${q.choices.map((c, i) => { const on = sel.includes(c.id); const tab = q.multi ? 0 : (on ? 0 : -1); return `<button type="button" class="chip" role="${q.multi ? 'checkbox' : 'radio'}" aria-checked="${on}" data-id="${esc(c.id)}" data-i="${i}" tabindex="${tab}"><i aria-hidden="true"></i>${esc(c.label)}</button>`; }).join('')}
      </div>
      <p class="qz-note" id="qz-note"></p>
      <div class="qz-nav">
        <button type="button" class="btn btn-quiet qz-back"${cur ? '' : ' disabled'}>&larr; Back</button>
        ${cur < sit.questions.length - 1 ? '<button type="button" class="btn qz-next">Next question &rarr;</button>' : '<a class="btn qz-done" href="#why">See my plan of action &darr;</a>'}
      </div>
    </div>
    <p class="qz-yours" id="qz-yours">Your ${numberWord(sit.questions.length)} answers. Press one to change it.</p>
    <div class="qz-tabs" role="tablist" aria-labelledby="qz-yours">
      ${sit.questions.map((x, i) => `<button type="button" role="tab" class="qz-tab" id="qt-${esc(x.id)}" data-i="${i}" aria-selected="${i === cur}" aria-controls="qp" tabindex="${i === cur ? 0 : -1}" aria-label="Question ${i + 1}: ${esc(x.ask)} Your answer: ${esc(answerLabel(x))}"><i>${i + 1}</i><b>${esc(answerLabel(x))}</b></button>`).join('')}
    </div>`;
  showNote(sel[sel.length - 1]);
  if (focusId) { const el = qz.querySelector(focusId); if (el) el.focus(); }
}
function showNote(id) {
  const q = sit.questions[cur];
  const c = choice(q, id) || choice(q, [].concat(answers[q.id])[0]);
  $('#qz-note').innerHTML = `<b>${esc(c.label)}.</b> ${esc(c.note)}${mark(c.rows)}`;
  tintMarks($('#qz-note'));
}
function setAnswer(q, id) {
  const c = choice(q, id);
  let next;
  if (q.multi) {
    const now = [...answers[q.id]];
    const excl = q.choices.find((x) => x.exclusive);
    if (c.exclusive) next = [id];
    else if (now.includes(id)) { next = now.filter((x) => x !== id); if (!next.length) next = excl ? [excl.id] : now; } else next = [...now.filter((x) => !choice(q, x).exclusive), id];
    next = q.choices.map((x) => x.id).filter((x) => next.includes(x));
    if (next.join() === now.join()) return;
  } else {
    if (answers[q.id] === id) return;
    next = id;
  }
  const was = [].concat(answers[q.id]);
  answers = { ...answers, [q.id]: next };
  const removed = q.multi && was.includes(id) && !next.includes(id);
  lastPick = { q, label: c.label, removed, fellTo: removed && next.length === 1 && !was.includes(next[0]) ? choice(q, next[0]).label : '' };
  prev = state;
  state = resolveState(data, answers);
  changes = diffStates(prev, state);
  writeAddress();
  card.hide(); tip.hide(); src.hide();
  renderQuiz(`.chip[data-id="${id}"]`);
  renderLive();
  renderAction();
}
qz.addEventListener('click', (e) => {
  const t = e.target.closest('button, a');
  if (!t) return;
  if (t.classList.contains('chip')) return setAnswer(sit.questions[cur], t.dataset.id);
  if (t.classList.contains('qz-tab')) { cur = Number(t.dataset.i); return renderQuiz(`#qt-${sit.questions[cur].id}`); }
  if (t.classList.contains('qz-back') && cur) { cur--; return renderQuiz('.qz-next'); }
  if (t.classList.contains('qz-next')) { cur++; return renderQuiz(cur < sit.questions.length - 1 ? '.qz-next' : '.qz-done'); }
});
qz.addEventListener('keydown', (e) => {
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
  if (!step) return;
  const t = e.target;
  if (t.classList.contains('qz-tab')) {
    e.preventDefault();
    cur = (cur + step + sit.questions.length) % sit.questions.length;
    renderQuiz(`#qt-${sit.questions[cur].id}`);
  } else if (t.classList.contains('chip')) {
    e.preventDefault();
    const q = sit.questions[cur];
    const i = (Number(t.dataset.i) + step + q.choices.length) % q.choices.length;
    const id = q.choices[i].id;
    if (q.multi) { const el = qz.querySelector(`.chip[data-id="${id}"]`); el.focus(); showNote(id); } else setAnswer(q, id);
  }
});
// A pointer left resting on a chip must not take the note back while the keys are in use.
let keyed = 0;
qz.addEventListener('keydown', () => { keyed = performance.now(); }, true);
qz.addEventListener('pointerover', (e) => { const t = e.target.closest('.chip'); if (t && e.pointerType === 'mouse' && performance.now() - keyed > 600) showNote(t.dataset.id); });
qz.addEventListener('pointerout', (e) => { const t = e.target.closest('.chip'); if (t && e.pointerType === 'mouse') showNote([].concat(answers[sit.questions[cur].id]).slice(-1)[0]); });
qz.addEventListener('focusin', (e) => { const t = e.target.closest('.chip'); if (t) showNote(t.dataset.id); });

const changeLine = (c) => {
  const nm = c.node ? (c.node.name.includes(':') && c.type !== 'renamed' ? c.node.name.split(':')[0] : c.node.name) : '';
  if (c.type === 'new') return `<b>New</b> ${esc(nm)}${c.edge ? `<i>the path: ${esc(c.edge.label)}</i>` : ''}`;
  if (c.type === 'gone') return `<b>Gone</b> ${esc(nm)}`;
  if (c.type === 'moved') return `<b>Moved</b> ${esc(nm)}`;
  if (c.type === 'renamed') return `<b>Now reads</b> ${esc(c.node.name)}${subIsPlain(c.node) ? `<i>${esc(c.node.sub)}</i>` : ''}`;
  if (c.type === 'relabel') return `<b>Path now reads</b> ${esc(c.edge.label)}`;
  return '';
};
function renderLive() {
  livePlan.update(state, { detail, changes });
  const strip = $('#strip');
  if (!lastPick) {
    strip.innerHTML = `<p class="b-strip-h">This is the plan for the ${numberWord(sit.questions.length)} answers shown.</p><p class="b-strip-p">Change an answer. Whatever appears, moves or goes is marked in orange on the plan and listed here.</p>`;
    return;
  }
  const seen = changes.filter((c) => c.type !== 'rebuilt');
  const rebuilt = changes.filter((c) => c.type === 'rebuilt');
  const lines = seen.map(changeLine).filter(Boolean);
  const max = 4;
  const what = lastPick.removed ? `You took away <b>${esc(lastPick.label)}</b>${lastPick.fellTo ? `, which leaves <b>${esc(lastPick.fellTo)}</b>` : ''}.` : `You chose <b>${esc(lastPick.label)}</b>.`;
  strip.innerHTML = `<p class="b-strip-h">${what} ${lines.length ? '<span class="b-strip-on">On the plan:</span>' : rebuilt.length ? 'The plan keeps its shape. How it is built is what changed.' : 'Nothing moves on the plan. Your plan of action is what changed.'} <a href="#why">Why? &darr;</a></p>
    ${lines.length ? `<ul class="b-strip-l">${lines.slice(0, max).map((l) => `<li>${l}</li>`).join('')}${lines.length > max ? `<li class="more">and ${lines.length - max} more, in the plan of action</li>` : ''}</ul>` : ''}
    ${rebuilt.length ? `<p class="b-strip-p d2">Technical names that changed: ${rebuilt.map((c) => `${esc(shortName(c.node))} is now <code>${esc(c.node.sub)}</code>`).join('; ')}.</p>` : ''}`;
}

// ------------------------------------------------------------------ 4 the plan of action
const tagsFor = (rule) => {
  const b = because(sit, rule, answers);
  return b.length ? b.map((x) => `<span class="tagc">${esc(x.label)}</span>`).join('') : '<span class="tagc tagc--any">Whatever you choose</span>';
};
const touchedBy = (rule) => {
  const v = state.variants.find((x) => x.rule === rule);
  if (!v) return [];
  const ids = new Set([...(v.v.show || []), ...Object.keys(v.v.rename || {}), ...Object.keys(v.v.move || {})]);
  for (const id of Object.keys(v.v.edge || {})) { const e = state.edgeById.get(id); if (e) { ids.add(e.from); ids.add(e.to); } }
  return [...ids].filter((id) => state.nodeById.has(id));
};
function renderAction() {
  const was = prev ? new Set(prev.fired.map((r) => r.id)) : null;
  const wasItems = prev ? new Set(prev.checklist.map((x) => x.id)) : null;
  const isNew = (id) => was && !was.has(id);
  const newFlag = '<em class="b-new">new with your last answer</em>';

  $('#for').innerHTML = `<p class="b-for-h">Made for these answers</p><p class="b-for-l">${sit.questions.map((q, i) => `<a class="tagc" href="#mine" data-i="${i}"><i>${i + 1}</i>${esc(answerLabel(q))}</a>`).join('')}</p>
    <p class="b-for-a"><button type="button" class="btn btn-quiet b-copy">Copy the link to this setup</button><span class="b-copied" role="status"></span></p>`;

  // why: every fired rule that does not set a verdict (those are told under the risks)
  const whys = state.fired.filter((r) => !(r.set && r.set.verdict));
  $('#whys').innerHTML = whys.map((r) => {
    const hi = touchedBy(r);
    const v = state.variants.find((x) => x.rule === r);
    return `<article class="wy${r.ours ? ' is-ours' : ''}${r.gap ? ' is-gap' : ''}${isNew(r.id) ? ' is-new' : ''}" id="rule-${esc(r.id)}">
      <div class="wy-pic" title="${hi.length ? 'The places this answer touches, in orange' : 'This one does not change the picture'}">${miniPlan(topo, state, hi)}<span>${hi.length ? `${hi.length} ${hi.length === 1 ? 'place' : 'places'} on the plan` : 'no change on the plan'}</span></div>
      <div class="wy-body">
        <p class="wy-tags">${tagsFor(r)}${r.ours ? '<em class="hand">our reading</em>' : ''}${isNew(r.id) ? newFlag : ''}</p>
        <p class="wy-say">${esc(r.say)}${mark(r.rows)}</p>
        ${r.gap ? `<p class="b-gapline"><b>A gap in the docs</b>${mark(r.gap, true)}<span>The text above says what the docs leave open or where they disagree.</span></p>` : ''}
        ${v ? `<p class="wy-var d2"><span>In technical words</span>${esc(v.v.why)}${mark(v.v.rows)}</p>` : ''}
      </div></article>`;
  }).join('');

  // the checklist, under the answer that asked for it
  const groups = [];
  for (const it of state.checklist) {
    let g = groups.find((x) => x.rule === it.rule);
    if (!g) groups.push((g = { rule: it.rule, items: [] }));
    g.items.push(it);
  }
  let n = 0;
  $('#do-lead').textContent = `${state.checklist.length} lines for your answers. Press a line to read why it is on the list.`;
  $('#dos').innerHTML = groups.map((g) => `<section class="dg"><h3 class="dg-h">${tagsFor(g.rule)}${g.rule.ours ? '<em class="hand">our advice</em>' : ''}</h3><ol class="dl">${g.items.map((it) => {
    const c = sit.checklist[it.id];
    n++;
    const fresh = wasItems && !wasItems.has(it.id);
    return `<li class="dl-i${c.ours ? ' is-ours' : ''}${c.gap ? ' is-gap' : ''}${fresh ? ' is-new' : ''}"><details><summary><span class="dl-n">${String(n).padStart(2, '0')}</span><span class="dl-box" aria-hidden="true"></span><span class="dl-t">${esc(c.text)}${c.ours ? '<em class="hand">ours</em>' : ''}${c.gap ? '<em class="b-gaptag">gap in the docs</em>' : ''}${fresh ? '<em class="b-new">new</em>' : ''}</span><span class="dl-why" aria-hidden="true">why</span></summary>
      <div class="dl-more"><p>${esc(c.why)}${mark(c.rows)}${c.gap ? mark(c.gap, true) : ''}</p>${c.detail ? `<p class="dl-detail d2"><span>The detail</span>${rich(c.detail)}</p>` : ''}</div></details></li>`;
  }).join('')}</ol></section>`).join('');

  // the starter rules file: second depth only
  $('#policy').innerHTML = `<h3 class="b-policy-h">The starter rules file for these answers</h3><p class="b-policy-p">Each underlined piece says what it means when you point at it, focus it or tap it. A piece underlined in orange is an example for you to replace.</p>
    <div class="pb-list">${state.policy.map(({ id }) => {
    const b = sit.policyBlocks[id];
    return `<div class="pb${b.ours ? ' is-ours' : ''}${b.gap ? ' is-gap' : ''}"><pre class="pb-y">${yamlHtml(b)}</pre><p class="pb-w">${b.ours ? '<em class="hand">our advice</em>' : ''}${esc(b.why)}${mark(b.rows)}${b.gap ? mark(b.gap, true) : ''}</p></div>`;
  }).join('')}</div>`;

  // the risks a rule speaks to for this setup, then the rest
  const mine = [...state.verdicts];
  $('#risklist').innerHTML = mine.map(([rid, v]) => {
    const r = risks.get(rid);
    if (!r) return '';
    return `<article class="rk${isNew(v.rule.id) ? ' is-new' : ''}" id="rule-${esc(v.rule.id)}">
      <div class="rk-a">
        <h3 class="rk-h">${esc(r.plain)}</h3>
        <p class="rk-v"><em class="hand">our verdict</em><b class="vw vw--${esc(v.word)}">${esc(v.word.replace(/-/g, ' '))}</b></p>
        <p class="rk-vm">${esc(threats.verdictWords[v.word])}</p>
        <p class="rk-id d2"><span>OWASP names it</span>${esc(r.id)} ${esc(r.title)}</p>
      </div>
      <div class="rk-b"><h4>For your answers</h4><p class="wy-tags">${tagsFor(v.rule)}${isNew(v.rule.id) ? newFlag : ''}</p><p>${esc(v.rule.say)}${mark(v.rule.rows)}</p></div>
      <div class="rk-c">
        ${r.verdictWhen ? `<div class="rk-when"><h4>The condition</h4><p>${rich(r.verdictWhen)}</p></div>` : ''}
        <div class="b-not"><h4>What still gets through</h4><p>${rich(r.doesNot)}</p></div>
        <div class="rk-d d2"><h4>The detail</h4><p>${rich(r.detail)}</p></div>
      </div></article>`;
  }).join('');
  const rest = threats.items.filter((r) => !state.verdicts.has(r.id));
  $('#riskrest').innerHTML = `<h3 class="b-rest-h">The other ${numberWord(rest.length)} risks keep the verdict the threat map gives them, whatever you answer</h3>
    <ul class="b-rest-l">${rest.map((r) => `<li><b class="vw vw--${esc(r.verdict)}">${esc(r.verdict.replace(/-/g, ' '))}</b><span>${esc(r.plain)}${r.verdictWhen ? ` <i>${rich(r.verdictWhen)}</i>` : ''}<em class="d2 rk-id2">${esc(r.id)} ${esc(r.title)}</em></span></li>`).join('')}</ul>`;
  tintMarks();
}
function yamlHtml(b) {
  const y = b.yaml;
  const spans = [];
  for (const t of b.tokens || []) {
    let at = y.indexOf(t.t);
    while (at >= 0 && spans.some((s) => at < s.z && s.a < at + t.t.length)) at = y.indexOf(t.t, at + 1);
    if (at >= 0) spans.push({ a: at, z: at + t.t.length, t });
  }
  spans.sort((p, q) => p.a - q.a);
  let out = '';
  let i = 0;
  for (const s of spans) {
    out += esc(y.slice(i, s.a));
    out += `<span tabindex="0" role="button" class="tok${s.t.yours ? ' is-yours' : ''}" data-means="${esc(s.t.means)}"${s.t.yours ? ' data-yours="1"' : ''}>${esc(y.slice(s.a, s.z))}</span>`;
    i = s.z;
  }
  return out + esc(y.slice(i));
}
document.addEventListener('click', (e) => {
  const t = e.target instanceof Element ? e.target : null;
  if (!t) return;
  const copy = t.closest('.b-copy');
  if (copy) {
    const done = (ok) => { const s = copy.parentElement.querySelector('.b-copied'); s.textContent = ok ? 'Copied. Anyone who opens it sees this plan.' : `Copy it from the address bar: ${location.href}`; };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(location.href).then(() => done(true), () => done(false)); else done(false);
  }
  const jump = t.closest('.b-for-l a');
  if (jump) { cur = Number(jump.dataset.i); renderQuiz(); }
});

// ------------------------------------------------------------------ the second depth
const detailBtn = $('.b-detail');
function setDetail(on) {
  detail = on;
  document.body.classList.toggle('is-detail', on);
  detailBtn.setAttribute('aria-pressed', on);
  detailBtn.querySelector('span').textContent = on ? 'Hide the detail' : 'Show the detail';
  drawHero();
  renderLive();
}
detailBtn.addEventListener('click', () => { setDetail(!detail); writeAddress(); });

renderQuiz();
setDetail(detail);
renderAction();
claimsReady.then(() => { if (!src.el.hidden && src.anchor) src.show(src.anchor, noteHtml(src.anchor), src.pinned); });
if (location.hash) requestAnimationFrame(() => { const el = document.getElementById(location.hash.slice(1)); if (el) el.scrollIntoView(); });
