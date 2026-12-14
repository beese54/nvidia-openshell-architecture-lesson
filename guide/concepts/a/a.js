// Concept A, "the stack". One figure carries the page: the eight layers drawn apart with one
// request passing through. It is the hero, it is the handle of the mnemonic, and it comes back
// beside the plan of the room, where each answer inks the layers it concerns.
//
// Every word of lesson text and every node, rule and verdict is fetched at run time from
//   guide/lessons/openshell-safe-room.json   guide/lessons/parts/situation.json
//   guide/lessons/parts/threats.json         guide/data/claims.json (inside marks.js)
// This file holds only the page's own furniture: headings, button labels and instructions.

import { createPlates } from '../../src/plates.js';
import { esc, h } from '../../src/markup.js';
import { initNotes } from '../../src/notes.js';
import { figureChrome, numberWord, cap } from '../../src/figure.js';
import { resolve, diff, layerState, layersOf, questionsOf, stopLayer, requestPath } from './rules.js';
import { initMarks, mark, text, bare, dress } from './marks.js';
import { createMiniStack } from './ministack.js';
import { createPlan, shortName } from './plan.js';

const SRC = {
  lesson: '../../lessons/openshell-safe-room.json',
  situation: '../../lessons/parts/situation.json',
  threats: '../../lessons/parts/threats.json',
  claims: '../../data/claims.json',
};
const app = document.getElementById('app');
const $ = (sel, root = document) => root.querySelector(sel);
const getJson = (url) => fetch(url).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${url}: ${r.status}`))));
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const ARROW = '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M9 2v13M3.5 9.5 9 15l5.5-5.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

let lesson, file, threats, sit, parts, partById;
const S = { answers: null, detail: false, res: null, prev: null, change: null, lastQ: null, pin: null, hover: null, ticked: new Set() };
const ui = {};

const lb = (n) => `<span class="lb" aria-hidden="true">${n}</span>`;
const oursTag = (label = 'our reading') => `<span class="ours-tag">${label}</span>`;
const gapTag = '<span class="gap-tag">the docs do not say</span>';
const t = (s) => text(s, lesson);
const numberOf = (layerId) => (partById.has(layerId) ? partById.get(layerId).n : null);
const notStop = (p) => p.facts.find((f) => /not/i.test(f.label)) || p.facts[1];

/* ================================================================== answers and the address */

function readAddress() {
  const p = new URLSearchParams(location.search);
  const a = structuredClone(sit.default);
  for (const q of sit.questions) {
    const raw = p.get(q.id);
    if (!raw) continue;
    const ids = raw.split(',').filter((id) => q.choices.some((c) => c.id === id));
    if (!ids.length) continue;
    if (!q.multi) a[q.id] = ids[0];
    else {
      const alone = ids.find((id) => q.choices.find((c) => c.id === id).exclusive);
      a[q.id] = alone ? [alone] : ids;
    }
  }
  S.detail = p.get('detail') === '1';
  return a;
}

function writeAddress() {
  const bits = sit.questions.map((q) => `${q.id}=${[].concat(S.answers[q.id]).join(',')}`);
  if (S.detail) bits.push('detail=1');
  history.replaceState(null, '', `?${bits.join('&')}${location.hash}`);
}

function choose(q, choiceId) {
  let next;
  if (!q.multi) {
    if (S.answers[q.id] === choiceId) return;
    next = choiceId;
  } else {
    const c = q.choices.find((x) => x.id === choiceId);
    const now = S.answers[q.id];
    if (c.exclusive) {
      if (now.length === 1 && now[0] === choiceId) return;
      next = [choiceId];
    } else {
      const normal = now.filter((id) => !q.choices.find((x) => x.id === id).exclusive);
      const set = normal.includes(choiceId) ? normal.filter((id) => id !== choiceId) : [...normal, choiceId];
      // an empty answer is not a valid one: with nothing left to reach, the answer is the choice that says so
      const alone = q.choices.find((x) => x.exclusive);
      if (!set.length && !alone) return;
      next = set.length ? q.choices.filter((x) => set.includes(x.id)).map((x) => x.id) : [alone.id];
    }
  }
  S.answers = { ...S.answers, [q.id]: next };
  S.prev = S.res;
  S.res = resolve(file, S.answers);
  S.change = diff(S.prev, S.res, parts.map((p) => p.id));
  S.lastQ = q.id;
  S.pin = null;
  S.hover = null;
  writeAddress();
  paint();
}

/* ================================================================== 1 hero */

function hero() {
  const m = lesson.meta;
  const n = parts.length;
  const el = h(`<section class="sec sec-hero" id="top" aria-labelledby="hero-h"><div class="sec-inner"><div class="sec-content">
    <div class="hero hero-stack a-hero">
      <div class="hero-txt">
        <div class="hero-top">
          <p class="kicker">${esc(m.kicker)}</p>
          <h1 id="hero-h" style="--fit:0.6">${esc(m.title)}</h1>
          <p class="promise">${esc(m.promise)}</p>
          <div class="hero-go">
            <a class="hero-cta" href="#situation">Fit it to my situation ${ARROW}</a>
            <a class="a-quiet" href="#layers">or meet the ${numberWord(n)} ${esc(lesson.partWord)}s first</a>
          </div>
          <p class="hero-meta a-meta"><span>${n} ${esc(lesson.partWord)}s</span><span>${sit.questions.length} questions</span><span>answered by tapping</span></p>
        </div>
      </div>
      <figure class="fig hero-fig">
        ${figureChrome(1, 'Drawn apart')}
        <div class="hero-object" data-mode="svg"></div>
        <p class="a-hand a-hand--in" hidden>the agent asks<br>for something</p>
        <p class="a-hand a-hand--out" hidden>what the rules allow still gets out</p>
        <figcaption><b>Fig. 1</b>The ${numberWord(n)} ${esc(lesson.partWord)}s around the agent's room, drawn apart. <span class="key"></span>${esc(cap(lesson.traveller))}, passing through each one.</figcaption>
      </figure>
    </div>
  </div></div></section>`);
  app.appendChild(el);
  const obj = $('.hero-object', el);
  createPlates(obj, lesson, { variant: 'hero' });
  // Two handwritten notes say what the moving dot is, at the place it starts and the place it leaves.
  const fig = $('.hero-fig', el);
  const place = () => {
    const axes = [...obj.querySelectorAll('.plates-axis--hot')];
    const arrow = obj.querySelector('.plates-arrow');
    const f = fig.getBoundingClientRect();
    const inN = $('.a-hand--in', el);
    const outN = $('.a-hand--out', el);
    if (!axes.length || !arrow || f.width < 520) {
      inN.hidden = true;
      outN.hidden = true;
      return;
    }
    let top = null;
    for (const a of axes) {
      const r = a.getBoundingClientRect();
      if (r.height > 2 && (!top || r.top < top.top)) top = r;
    }
    const ar = arrow.getBoundingClientRect();
    inN.hidden = false;
    outN.hidden = false;
    inN.style.right = `${Math.round(f.right - top.left + 20)}px`;
    inN.style.top = `${Math.round(top.top - f.top - 8)}px`;
    outN.style.left = `${Math.round(ar.right - f.left + 12)}px`;
    outN.style.top = `${Math.round(ar.bottom - f.top - 19)}px`;
  };
  let raf = 0;
  new ResizeObserver(() => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => requestAnimationFrame(place));
  }).observe(obj);
  setTimeout(place, 400);
  setTimeout(place, 1800);
}

/* ================================================================== 2 the mnemonic */

function mnemonic() {
  const mn = lesson.mnemonic;
  const sec = lesson.sections.find((s) => s.type === 'mnemonic') || {};
  // the phrase, with its own punctuation, each word a button
  let phrase = '';
  let pos = 0;
  for (const w of mn.words) {
    const at = mn.phrase.indexOf(w.word, pos);
    if (at < 0) continue;
    // the punctuation after a word stays on the word's line
    const tail = (/^[^\s\w]+/.exec(mn.phrase.slice(at + w.word.length)) || [''])[0];
    phrase += `${esc(mn.phrase.slice(pos, at))}<span class="amn-nb"><button type="button" class="amn-w" data-part="${esc(w.part)}" aria-pressed="false"><b>${esc(w.word[0])}</b>${esc(w.word.slice(1))}</button>${esc(tail)}</span>`;
    pos = at + w.word.length + tail.length;
  }
  phrase += esc(mn.phrase.slice(pos));
  const el = h(`<section class="sec sec-amn" id="layers" aria-labelledby="amn-h"><div class="sec-inner">
    <div class="amn">
      <figure class="fig amn-fig">
        ${figureChrome(2, 'Pick a layer')}
        <div class="amn-object"></div>
        <figcaption><b>Fig. 2</b>${esc(mn.direction)}</figcaption>
      </figure>
      <div class="amn-txt">
        <p class="eyebrow"><span>02</span>The ${numberWord(parts.length)} ${esc(lesson.partWord)}s</p>
        <h2 id="amn-h">${esc(sec.title || '')}</h2>
        <p class="amn-phrase" role="group" aria-label="The ${numberWord(parts.length)} words. Arrow keys move from word to word.">${phrase}</p>
        <p class="amn-how">${esc(mn.how)}</p>
        <div class="amn-card" aria-live="polite"></div>
      </div>
    </div>
  </div></section>`);
  app.appendChild(el);
  const card = $('.amn-card', el);
  const words = [...el.querySelectorAll('.amn-w')];
  const show = (id) => {
    const p = partById.get(id);
    const w = mn.words.find((x) => x.part === id);
    const not = notStop(p);
    for (const b of words) {
      const on = b.dataset.part === id;
      b.setAttribute('aria-pressed', String(on));
      b.tabIndex = on ? 0 : -1;
    }
    card.innerHTML = `<p class="amn-pair"><span class="amn-word"><b>${esc(w.word[0])}</b>${esc(w.word.slice(1))}</span><span class="amn-is">is for</span><span class="amn-layer">${lb(p.n)}${esc(p.name)}</span></p>
      <p class="amn-short">${t(p.short)}</p>
      <p class="amn-why">${t(w.why)}</p>
      <div class="two">
        <div class="two-cell two-yes"><h3>Stops</h3><p>${t(p.stops)}</p></div>
        <div class="two-cell two-no"><h3>${esc(not.label)}</h3><p>${t(not.value)}</p></div>
      </div>`;
    dress(card);
  };
  const plates = createPlates($('.amn-object', el), lesson, { variant: 'explorer', onSelect: (p) => show(p.id) });
  for (const [i, b] of words.entries()) {
    const go = () => plates.select(b.dataset.part);
    b.addEventListener('click', go);
    b.addEventListener('focus', go);
    b.addEventListener('pointerenter', (ev) => ev.pointerType === 'mouse' && go());
    b.addEventListener('keydown', (ev) => {
      let j = i;
      if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') j = Math.min(words.length - 1, i + 1);
      else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') j = Math.max(0, i - 1);
      else if (ev.key === 'Home') j = 0;
      else if (ev.key === 'End') j = words.length - 1;
      else return;
      ev.preventDefault();
      words[j].focus({ preventScroll: true });
    });
  }
  plates.select(parts[0].id);
}

/* ================================================================== 3 the situation */

function situation() {
  const qs = sit.questions;
  const el = h(`<section class="sec sec-sit" id="situation" aria-labelledby="sit-h"><div class="sec-inner">
    <div class="sit">
      <header class="sec-head sit-head">
        <p class="eyebrow"><span>03</span>Your situation</p>
        <h2 id="sit-h">${cap(numberWord(qs.length))} questions. The picture redraws for each answer.</h2>
      </header>
      <div class="sit-q" id="questions">
        ${qs.map((q, i) => `<div class="q" data-q="${q.id}" role="${q.multi ? 'group' : 'radiogroup'}" aria-labelledby="q-${q.id}">
          <p class="q-ask" id="q-${q.id}"><span class="q-n">${i + 1}</span><span>${esc(q.ask)}${q.multi ? ' <i>Choose any that apply.</i>' : ''}</span></p>
          <div class="q-chips">${q.choices.map((c) => `<button type="button" class="chip${q.multi ? ' chip--multi' : ''}" role="${q.multi ? 'checkbox' : 'radio'}" aria-checked="false" data-choice="${c.id}"><i aria-hidden="true"></i>${esc(c.label)}</button>`).join('')}</div>
          <p class="q-note"></p>
          <p class="q-effect" aria-live="polite"></p>
        </div>`).join('')}
        <p class="q-foot"><button type="button" class="btn btn-quiet q-copy">Copy a link to this setup</button><button type="button" class="q-reset">Start again</button></p>
      </div>
      <figure class="fig sit-fig" id="picture">
        ${figureChrome(3, 'Your setup')}
        <div class="sit-strip">
          <div class="sit-stack"></div>
          <div class="sit-change" aria-live="polite"></div>
        </div>
        <div class="sit-plan"></div>
        <div class="sit-read" aria-live="polite"></div>
      </figure>
    </div>
  </div></section>`);
  app.appendChild(el);
  ui.sit = el;
  ui.fig = $('.sit-fig', el);
  ui.read = $('.sit-read', el);
  ui.changeBox = $('.sit-change', el);

  for (const q of qs) {
    const box = $(`.q[data-q="${q.id}"]`, el);
    const chips = [...box.querySelectorAll('.chip')];
    const note = $('.q-note', box);
    const showNote = (id) => {
      const c = q.choices.find((x) => x.id === id);
      note.innerHTML = c ? `<b>${esc(c.label)}.</b> ${esc(c.note)}${c.rows ? mark(c.rows) : ''}` : '';
      dress(note);
    };
    box.noteFor = showNote;
    for (const [i, b] of chips.entries()) {
      b.addEventListener('click', () => {
        box.dataset.shown = b.dataset.choice;
        choose(q, b.dataset.choice);
      });
      b.addEventListener('pointerenter', (ev) => ev.pointerType === 'mouse' && showNote(b.dataset.choice));
      b.addEventListener('pointerleave', (ev) => ev.pointerType === 'mouse' && showNote(box.dataset.shown));
      b.addEventListener('focus', () => showNote(b.dataset.choice));
      b.addEventListener('keydown', (ev) => {
        let j = i;
        if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') j = (i + 1) % chips.length;
        else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') j = (i - 1 + chips.length) % chips.length;
        else if (ev.key === 'Home') j = 0;
        else if (ev.key === 'End') j = chips.length - 1;
        else return;
        ev.preventDefault();
        chips[j].focus({ preventScroll: true });
        // one answer only: moving to a choice picks it, as in any group of radio buttons
        if (!q.multi) chips[j].click();
      });
    }
  }
  $('.q-copy', el).addEventListener('click', async (ev) => {
    writeAddress();
    const b = ev.currentTarget;
    try {
      await navigator.clipboard.writeText(location.href);
      b.textContent = 'Link copied';
    } catch {
      b.textContent = 'Copy it from the address bar';
    }
    setTimeout(() => (b.textContent = 'Copy a link to this setup'), 2400);
  });
  $('.q-reset', el).addEventListener('click', () => {
    S.answers = structuredClone(sit.default);
    S.prev = null;
    S.change = null;
    S.lastQ = null;
    S.pin = null;
    S.res = resolve(file, S.answers);
    history.replaceState(null, '', location.pathname + location.hash);
    paint();
  });

  const narrow = matchMedia('(max-width: 1179px)');
  const roomy = matchMedia('(min-width: 1400px) and (min-height: 700px)');
  const stackSize = () => (narrow.matches ? 'strip' : roomy.matches ? 'wide' : 'side');
  ui.stack = createMiniStack($('.sit-stack', el), parts, {
    size: stackSize(),
    label: `The ${numberWord(parts.length)} ${lesson.partWord}s, for your answers. Arrow keys move up and down.`,
    onPick: (id, pin) => pick(id ? { layer: id } : null, pin),
  });
  for (const m of [narrow, roomy]) m.addEventListener('change', () => ui.stack.resize(stackSize()));
  ui.plan = createPlan($('.sit-plan', el), { numberOf, onPick: pick });
  // The figure stays beside the questions. Where it is taller than the window it stays by its
  // foot, so the reading under the picture is never the part that is cut.
  const stick = () => ui.fig.style.setProperty('--stick', `${Math.min(8, innerHeight - ui.fig.offsetHeight - 8)}px`);
  new ResizeObserver(stick).observe(ui.fig);
  addEventListener('resize', stick);
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && S.pin) {
      S.pin = null;
      showPick();
    }
  });
}

// The reader points at a layer, a box or a line (hover, focus) or pins it (click, tap).
function pick(sel, pin) {
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  if (pin) S.pin = sel && same(S.pin, sel) ? null : sel;
  else S.hover = sel;
  showPick();
  // a tap or a click asks to read: on a short window, bring the reading into view
  if (pin && S.pin && ui.plan.mode !== 'nested') {
    requestAnimationFrame(() => {
      if (ui.read.getBoundingClientRect().bottom > innerHeight) ui.read.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    });
  }
}

function showPick() {
  const sel = S.hover || S.pin;
  const node = sel && sel.node ? S.res.nodes.get(sel.node) : null;
  const layer = sel ? sel.layer || (node && node.layer) || null : null;
  ui.stack.mark(layer);
  ui.plan.mark(sel && sel.node && layer ? { layer } : sel);
  ui.read.innerHTML = readHtml(sel);
  ui.read.classList.toggle('is-pinned', !!S.pin && !S.hover);
  dress(ui.read);
  // on a narrow screen the reading sits under the tile that was tapped
  if (ui.plan.mode === 'nested') {
    const tile = S.pin && S.pin.node ? $(`.sit-plan [data-node="${S.pin.node}"]`, ui.fig) : null;
    if (tile && tile.classList.contains('nt')) tile.after(ui.read);
    else if (tile) tile.parentElement.querySelector('.nz-in').prepend(ui.read);
    else ui.fig.appendChild(ui.read);
  }
}

function readHtml(sel) {
  const res = S.res;
  if (!sel) return restHtml();
  if (sel.edge) {
    const e = res.edges.find((x) => x.id === sel.edge);
    if (!e) return restHtml();
    const said = [e.status === 'blocked' ? 'There is no way through here.' : e.status === 'checked' ? 'It is checked on the way.' : '', e.key ? 'The real key joins the request on this line, outside the room.' : ''].filter(Boolean).join(' ');
    return `<p class="rd-kicker">A line in the picture${e.ours ? oursTag('our addition') : ''}</p>
      <p class="rd-title">${esc(shortName(res.nodes.get(e.from).name))} <span aria-hidden="true">${e.kind === 'two' ? '⇄' : '→'}</span><span class="sr"> to </span> ${esc(shortName(res.nodes.get(e.to).name))}</p>
      <p class="rd-text">${esc(cap(e.label))}. ${said}${mark(e.rows)}</p>`;
  }
  const node = sel.node ? res.nodes.get(sel.node) : null;
  const layerId = sel.layer || (node && node.layer);
  if (layerId && partById.has(layerId)) {
    const p = partById.get(layerId);
    const st = layerState(res, layerId);
    const not = notStop(p);
    const mine = st.nodes.map((n) => `${esc(n.name)}${S.detail && n.sub ? ` <code>${esc(n.sub)}</code>` : ''}${n.gap ? gapTag + mark(n.gap, 'gap') : ''}`).join('<span class="rd-and"> and </span>');
    return `<p class="rd-kicker">${lb(p.n)}${esc(cap(lesson.partWord))} ${p.n} of ${parts.length} · ${esc(p.name)}${st.empty ? '<span class="rd-state">nothing in it for these answers</span>' : st.differs ? '<span class="rd-state">built differently for these answers</span>' : ''}</p>
      <p class="rd-title">${mine}${mark([...new Set(st.nodes.flatMap((n) => n.rows || []))])}</p>
      <div class="two two--tight">
        <div class="two-cell two-yes"><h3>Stops</h3><p>${t(p.stops)}</p></div>
        <div class="two-cell two-no"><h3>${esc(not.label)}</h3><p>${t(not.value)}</p></div>
      </div>`;
  }
  if (!node) return restHtml();
  const lines = res.edges.filter((e) => e.from === node.id || e.to === node.id);
  const plainSub = node.kind === 'box' || S.detail;
  return `<p class="rd-kicker">${node.kind === 'zone' ? 'A place in the picture' : 'In the picture'}${node.ours ? oursTag('our addition') : ''}${node.gap ? gapTag : ''}</p>
    <p class="rd-title">${esc(node.name)}${plainSub && node.sub ? `<span class="rd-sub${!node.layer && !node.ours && node.kind === 'box' ? ' rd-sub--plain' : ''}">${esc(node.sub)}</span>` : ''}${mark(node.rows)}${node.gap ? mark(node.gap, 'gap') : ''}</p>
    ${lines.length ? `<ul class="rd-lines">${lines.map((e) => {
      const out = e.from === node.id;
      const other = res.nodes.get(out ? e.to : e.from);
      return `<li><span class="rd-dir">${out ? 'to' : 'from'} ${esc(shortName(other.name))}</span>${esc(e.label)}${mark(e.rows)}</li>`;
    }).join('')}</ul>` : ''}`;
}

// Nothing is picked: say why the picture last changed, in the words of the rule that changed it.
function restHtml() {
  const c = S.change;
  const fresh = c ? c.rulesNew.filter((r) => !(r.set && r.set.verdict)) : [];
  if (!c || (!c.any && !fresh.length)) {
    return `<p class="rd-kicker">How to read it</p>
      <p class="rd-text">The stack on the left is the order a request meets the ${esc(lesson.partWord)}s. The plan on the right is where each one stands; the numbers match. Point at, tab to or tap a ${esc(lesson.partWord)}, a box or a line to read what it is and what it does not stop.</p>`;
  }
  const lead = fresh.find((r) => r.set && r.set.variant) || fresh[0];
  if (!lead) {
    return `<p class="rd-kicker">Why it changed</p><p class="rd-text">The picture moved because rules that applied before no longer do. <a href="#why">The plan below</a> lists every rule that applies now.</p>`;
  }
  const more = fresh.length - 1;
  return `<p class="rd-kicker">Why it changed${lead.ours ? oursTag() : ''}${lead.gap ? gapTag : ''}</p>
    <p class="rd-text">${t(lead.say)}${mark(lead.rows)}${lead.gap ? mark(lead.gap, 'gap') : ''}</p>
    <p class="rd-more"><a href="#why">${more > 0 ? `${cap(numberWord(more))} more ${more === 1 ? 'reason' : 'reasons'} and the checklist are in the plan below` : 'The checklist is in the plan below'}</a></p>`;
}

/* ================================================================== what changed, in words */

function changeBits() {
  const c = S.change;
  if (!c) return null;
  const layers = parts.filter((p) => c.layers.has(p.id)).reverse();
  const name = (id, from) => shortName(from.nodes.get(id).name);
  const fresh = c.appeared.filter((id) => !S.res.nodes.get(id).layer).map((id) => name(id, S.res));
  const gone = c.gone.filter((id) => !S.prev.nodes.get(id).layer).map((id) => name(id, S.prev));
  const moved = c.changed.filter((id) => !S.res.nodes.get(id).layer && S.res.nodes.get(id).kind !== 'zone').map((id) => name(id, S.res));
  return { layers, fresh, gone, moved, none: !layers.length && !fresh.length && !gone.length && !moved.length };
}

function paintChange() {
  const b = changeBits();
  const list = (title, items) => (items.length ? `<p class="ch-h">${title}</p><ul class="ch-list">${items.map((x) => `<li>${x}</li>`).join('')}</ul>` : '');
  if (!b) ui.changeBox.innerHTML = `<p class="a-hand ch-hand">answer a question:<br>the ${esc(lesson.partWord)}s it concerns<br>are inked here</p>`;
  else if (b.none) ui.changeBox.innerHTML = `<p class="ch-h">Your last answer</p><p class="ch-none">moved nothing in the picture. It changed the plan below.</p>`;
  else {
    ui.changeBox.innerHTML = `${list('Inked by your last answer', b.layers.map((p) => `${lb(p.n)}${esc(p.name)}`))}${list('New in the plan', b.fresh.map(esc))}${list('Changed in the plan', b.moved.map(esc))}${list('Gone from the plan', b.gone.map(esc))}`;
  }
  // the narrow strip has no room for words beside a plate, so the state of a plate is said here
  const odd = parts.map((p) => ({ p, st: layerState(S.res, p.id) })).filter((x) => x.st.empty || x.st.differs).reverse();
  if (odd.length) ui.changeBox.insertAdjacentHTML('beforeend', `<ul class="ch-list ch-state">${odd.map((x) => `<li>${lb(x.p.n)}${esc(x.p.name)}: <i>${x.st.empty ? 'nothing in it' : 'built differently'}</i></li>`).join('')}</ul>`);
  for (const q of sit.questions) {
    const eff = $(`.q[data-q="${q.id}"] .q-effect`, ui.sit);
    if (q.id !== S.lastQ || !b) {
      eff.innerHTML = '';
      continue;
    }
    const bitsOut = [
      b.layers.length ? `inked ${b.layers.map((p) => `<span class="q-lay">${lb(p.n)}<b>${esc(p.name)}</b></span>`).join(', ')}` : '',
      b.fresh.length ? `added <b>${b.fresh.map(esc).join('</b>, <b>')}</b>` : '',
      b.moved.length ? `changed <b>${b.moved.map(esc).join('</b>, <b>')}</b>` : '',
      b.gone.length ? `took away <b>${b.gone.map(esc).join('</b>, <b>')}</b>` : '',
    ].filter(Boolean);
    eff.innerHTML = b.none ? 'This answer moved nothing in the picture. <a href="#why">It changed the plan.</a>' : `In the picture, this answer ${bitsOut.join('; ')}. <a href="#why">Why?</a>`;
  }
}

/* ================================================================== 4 the plan */

function planSection() {
  const el = h(`<section class="sec sec-plan" id="plan" aria-labelledby="plan-h"><div class="sec-inner">
    <header class="sec-head">
      <p class="eyebrow"><span>04</span>The plan for your answers</p>
      <h2 id="plan-h">What to do, and what stays open, in the setup you described.</h2>
    </header>
    <div class="plan-top">
      <ul class="plan-answers" aria-label="Your answers"></ul>
      <p class="plan-tools">
        <a class="a-quiet" href="#situation">Change the answers</a>
        <button type="button" class="btn btn-quiet plan-detail" aria-pressed="false"><i aria-hidden="true"></i><span>Show the detail</span></button>
      </p>
    </div>
    <div class="plan-body"></div>
    <footer class="plan-foot"></footer>
  </div></section>`);
  app.appendChild(el);
  ui.planBody = $('.plan-body', el);
  ui.planAnswers = $('.plan-answers', el);
  ui.detailBtn = $('.plan-detail', el);
  ui.detailBtn.addEventListener('click', () => {
    S.detail = !S.detail;
    writeAddress();
    paint();
  });
  el.addEventListener('change', (ev) => {
    const box = ev.target.closest('input[data-ck]');
    if (!box) return;
    if (box.checked) S.ticked.add(box.dataset.ck);
    else S.ticked.delete(box.dataset.ck);
    paintCount();
  });
  const big = lesson.sections.find((s) => s.type === 'bigPicture');
  $('.plan-foot', el).innerHTML = `
    <p>${t(threats.source.attribution)}</p>
    <p>${esc(file.note)}</p>
    <p>${esc(lesson.meta.describes)} ${lesson.meta.sources.map((s) => `<a href="${esc(/^https?:/.test(s.url) ? s.url : '../../' + s.url)}" rel="noopener">${esc(s.label)}</a>`).join(' · ')}</p>`;
  ui.honest = big && big.note ? `<aside class="ours-block plan-honest">${oursTag('an honest note, and our own reading')}<p>${t(big.note.replace(/^An honest note, and our own reading:\s*/i, '').replace(/^./, (ch) => ch.toUpperCase()))}</p></aside>` : '';
}

function paintCount() {
  const n = S.res.checklist.length;
  const done = S.res.checklist.filter((id) => S.ticked.has(id)).length;
  const out = $('.ck-count', ui.planBody);
  if (out) out.textContent = `${done} of ${n} looked at`;
}

function sayHtml(r, cls = '') {
  const i = r.say.indexOf(',');
  const lead = i > 0 && i < 96 ? r.say.slice(0, i + 1) : '';
  const rest = lead ? r.say.slice(i + 1) : r.say;
  const layers = parts.filter((p) => layersOf(r, S.res).has(p.id));
  const isNew = S.change && S.change.rulesNew.includes(r);
  return `<li class="say${r.ours ? ' is-ours' : ''}${r.gap ? ' has-gap' : ''}${isNew ? ' is-new' : ''} ${cls}" id="say-${r.id}">
    <p class="say-tags">${layers.map((p) => `<span class="say-layer">${lb(p.n)}${esc(p.name)}</span>`).join('')}${r.ours ? oursTag() : ''}${r.gap ? gapTag : ''}${isNew ? '<span class="new-tag">new with your last answer</span>' : ''}</p>
    <p class="say-text">${lead ? `<b>${esc(lead)}</b>` : ''}${t(rest)}${mark(r.rows)}${r.gap ? mark(r.gap, 'gap') : ''}</p>
  </li>`;
}

function paintPlan() {
  const res = S.res;
  const qs = sit.questions;
  const labelOf = (q) => [].concat(S.answers[q.id]).map((id) => q.choices.find((c) => c.id === id).label);
  ui.planAnswers.innerHTML = qs.map((q, i) => `<li><span class="q-n">${i + 1}</span><span class="sr">${esc(q.ask)} </span>${labelOf(q).map(esc).join(' + ')}</li>`).join('');
  ui.detailBtn.setAttribute('aria-pressed', String(S.detail));
  $('span', ui.detailBtn).textContent = S.detail ? 'Hide the detail' : 'Show the detail';
  document.body.classList.toggle('is-detail', S.detail);

  // why the picture looks like this: every fired rule that does not set a verdict, grouped by the
  // last question it reads; rules that read no question come last
  const groups = new Map(qs.map((q) => [q.id, []]));
  groups.set('', []);
  for (const r of res.on) {
    if (r.set && r.set.verdict) continue;
    const read = questionsOf(r, qs);
    groups.get(read.length ? read[read.length - 1] : '').push(r);
  }
  const why = [...groups].filter(([, rules]) => rules.length).map(([qid, rules]) => {
    const q = qs.find((x) => x.id === qid);
    return `<div class="why-group">
      <p class="why-q">${q ? `<span class="q-n">${qs.indexOf(q) + 1}</span><span>${labelOf(q).map(esc).join(' + ')}</span>` : '<span class="q-n">∗</span><span>Whatever you choose</span>'}</p>
      <ul class="says">${rules.map((r) => sayHtml(r)).join('')}</ul>
    </div>`;
  }).join('');

  const ck = res.checklist.map((id) => {
    const c = sit.checklist[id];
    return `<li class="ck-item${c.ours ? ' is-ours' : ''}${c.gap ? ' has-gap' : ''}">
      <label><input type="checkbox" data-ck="${id}"${S.ticked.has(id) ? ' checked' : ''}><span class="ck-box" aria-hidden="true"></span><span class="ck-text">${t(c.text)}</span></label>
      <p class="ck-why">${c.ours ? oursTag('ours') : ''}${c.gap ? gapTag : ''}${t(c.why)}${mark(c.rows)}${c.gap ? mark(c.gap, 'gap') : ''}</p>
      ${S.detail && c.detail ? `<p class="ck-detail"><span class="tag">The detail</span>${t(c.detail)}</p>` : ''}
    </li>`;
  }).join('');

  const risks = threats.items.filter((x) => res.verdict.has(x.id)).map((x) => {
    const v = res.verdict.get(x.id);
    const words = Object.keys(threats.verdictWords);
    return `<li class="risk">
      <div class="risk-what">
        <p class="tag">${esc(x.id)} · ${esc(x.title)}</p>
        <h4>${t(x.plain)}</h4>
        <p class="risk-forme">${t(x.forMe)}</p>
      </div>
      <div class="risk-verdict">
        <p class="tag">What the room does about it</p>
        <ol class="scale" aria-label="The verdict is: ${esc(v.word.replace(/-/g, ' '))}">${words.map((w) => `<li${w === v.word ? ' class="is-on"' : ''}>${esc(w.replace(/-/g, ' '))}</li>`).join('')}</ol>
        <p class="risk-means">${esc(threats.verdictWords[v.word])}</p>
        <p class="risk-when"><b>The condition.</b> ${t(x.verdictWhen)}</p>
      </div>
      <div class="risk-mine ours-block${v.rule.gap ? ' has-gap' : ''}">
        ${oursTag('our reading, for your answers')}
        <p>${t(v.rule.say)}${mark(v.rule.rows)}${v.rule.gap ? mark(v.rule.gap, 'gap') : ''}</p>
      </div>
      <div class="two risk-two">
        <div class="two-cell two-yes"><h3>What the room does</h3><p>${t(x.does)}</p></div>
        <div class="two-cell two-no"><h3>What it does not do</h3><p>${t(x.doesNot)}</p></div>
      </div>
      ${S.detail ? `<div class="risk-detail">
        <p><span class="tag">Your part</span>${t(x.yours)}</p>
        <p><span class="tag">OWASP says</span>“${esc(x.owaspSays.text)}”${mark([x.owaspSays.ref])}</p>
        <p><span class="tag">The detail</span>${t(x.detail)}</p>
      </div>` : ''}
    </li>`;
  }).join('');

  const policy = S.detail ? `<section class="plan-block pol" aria-labelledby="pol-h">
      <h3 id="pol-h"><span class="tag">The detail</span>The starter rules file for these answers</h3>
      <p class="plan-lead">This is the text you would hand to OpenShell. A line marked <span class="yours-tag">yours</span> is an example to replace with your own.</p>
      <ol class="pol-blocks">${res.policy.map((id) => {
        const b = sit.policyBlocks[id];
        return `<li class="pol-block${b.ours ? ' is-ours' : ''}${b.gap ? ' has-gap' : ''}">
          <pre><code>${esc(b.yaml)}</code></pre>
          <dl>${b.tokens.map((k) => `<div><dt><code>${esc(k.t.split('\n').map((l) => l.trim()).join('\n'))}</code>${k.yours ? '<span class="yours-tag">yours</span>' : ''}</dt><dd>${t(k.means)}</dd></div>`).join('')}</dl>
          <p class="pol-why">${b.ours ? oursTag('our advice') : ''}${b.gap ? gapTag : ''}${t(b.why)}${mark(b.rows)}${b.gap ? mark(b.gap, 'gap') : ''}</p>
        </li>`;
      }).join('')}</ol>
    </section>` : '';

  ui.planBody.innerHTML = `
    ${ui.honest}
    <section class="plan-block" id="why" aria-labelledby="why-h">
      <h3 id="why-h">Why the picture looks like this</h3>
      <div class="why">${why}</div>
    </section>
    <section class="plan-block" aria-labelledby="ck-h">
      <h3 id="ck-h">Before you let it run <span class="ck-count"></span></h3>
      <p class="plan-lead">A finished list is not a promise that nothing can go wrong. It means the limits on this page are ones you chose.</p>
      <ol class="ck">${ck}</ol>
    </section>
    <section class="plan-block" aria-labelledby="risk-h">
      <h3 id="risk-h">The ${numberWord(res.verdict.size)} risks your answers touch most</h3>
      <p class="plan-lead ours-block">${oursTag('our mapping')}${esc(threats.mappingNote)}</p>
      <ol class="risks">${risks}</ol>
    </section>
    ${policy}`;
  paintCount();
  dress(ui.planBody);
}

/* ================================================================== paint */

function paint() {
  const res = S.res;
  for (const q of sit.questions) {
    const box = $(`.q[data-q="${q.id}"]`, ui.sit);
    const mine = [].concat(S.answers[q.id]);
    for (const b of box.querySelectorAll('.chip')) {
      const on = mine.includes(b.dataset.choice);
      b.setAttribute('aria-checked', String(on));
      // one tab stop for a group of radios, on the chosen one; every checkbox is its own stop
      b.tabIndex = q.multi || on ? 0 : -1;
    }
    // the note under the chips explains the answer that stands (for several, the one last tapped)
    if (!mine.includes(box.dataset.shown)) box.dataset.shown = mine[0];
    box.noteFor(box.dataset.shown);
  }
  const states = {};
  for (const p of parts) {
    const st = layerState(res, p.id);
    states[p.id] = { changed: !!(S.change && S.change.layers.has(p.id)), differs: st.differs, empty: st.empty };
  }
  ui.fig.appendChild(ui.read); // the plan is redrawn from nothing: keep the reading out of its way
  ui.stack.update({ states, stop: stopLayer(res) });
  ui.plan.update({ res, change: S.change, detail: S.detail, columns: file.topology.columns });
  paintChange();
  showPick();
  paintPlan();
  ui.fig.dataset.ways = String([...requestPath(res)].length);
}

/* ================================================================== start */

async function start() {
  try {
    [lesson, file, threats] = await Promise.all([getJson(SRC.lesson), getJson(SRC.situation), getJson(SRC.threats)]);
  } catch (err) {
    app.innerHTML = `<p class="a-fail">The lesson could not be loaded (${esc(err.message)}). This page reads its text and data from files beside it, so it needs to be opened through a web server.</p>`;
    return;
  }
  sit = file.situation;
  parts = lesson.parts;
  partById = new Map(parts.map((p) => [p.id, p]));
  document.title = `${lesson.meta.title} · the stack`;
  app.replaceChildren();
  initNotes(lesson);
  initMarks(SRC.claims);
  S.answers = readAddress();
  S.res = resolve(file, S.answers);
  hero();
  mnemonic();
  situation();
  planSection();
  paint();
  // a link from one section to another moves without a jump cut, unless motion is unwanted
  document.addEventListener('click', (ev) => {
    const a = ev.target.closest('a[href^="#"]');
    const to = a && document.getElementById(a.getAttribute('href').slice(1));
    if (!to) return;
    ev.preventDefault();
    to.scrollIntoView({ behavior: reduced.matches ? 'auto' : 'smooth', block: 'start' });
    history.replaceState(null, '', location.search + a.getAttribute('href'));
  });
  if (location.hash && document.getElementById(location.hash.slice(1))) document.getElementById(location.hash.slice(1)).scrollIntoView();
}

start();
