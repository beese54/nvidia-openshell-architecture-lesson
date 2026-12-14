// Concept C, "the room under pressure": the page.
//
// Four ideas, one per screen: the room with the ten risks around it (and the full account of the
// risk being read), the eight words, the room for the reader's own answers, and the plan.
// All lesson content is fetched by lib.js; the only words written here are headings and labels.

import { loadAll, initNote, esc, h, rich, srcMark, pad2, numberWord, cap, resolveSetup, diffSetups, readAnswers, writeAddress, questionsOf } from './lib.js';
import { createPressure, roomGlyph } from './ring.js';
import { createDiagram } from './diagram.js';

const app = document.getElementById('app');
const reduce = matchMedia('(prefers-reduced-motion: reduce)');

const VERDICT = { contains: 'Contains', limits: 'Limits', 'not-its-job': 'Not its job' };
// The handwritten line on the figure. Handwriting is this project's own voice throughout.
const THROUGH = { contains: 'held inside the room', limits: 'part of it still gets through', 'not-its-job': 'it passes: not the room’s job' };

const crop = '<span class="crop a" aria-hidden="true"></span><span class="crop b" aria-hidden="true"></span><span class="crop c" aria-hidden="true"></span><span class="crop d" aria-hidden="true"></span>';
const verdictTag = (word) => `<span class="vd vd--${esc(word)}"><i aria-hidden="true"></i>${esc(VERDICT[word] || word)}</span>`;
const ours = (text = 'our reading') => `<span class="ours">${esc(text)}</span>`;
const gapTag = '<span class="gap-tag">a gap in the docs</span>';

loadAll().then(start, (err) => {
  app.innerHTML = `<div class="fail"><h1>The lesson did not load</h1><p>${esc(err.message)}</p><p>Serve the repository with <code>node tools/serve.mjs</code> and open this page through it.</p></div>`;
});

function start(D) {
  const { lesson, sit, topo, threats } = D;
  const risks = threats.items;
  const parts = lesson.parts;
  const partById = new Map(parts.map((p) => [p.id, p]));
  const layers = new Map(parts.map((p, i) => [p.id, { n: p.n ?? i + 1, name: p.name }]));
  const riskById = new Map(risks.map((r) => [r.id, r]));
  const numOf = (r) => pad2(risks.indexOf(r) + 1);
  const params = new URLSearchParams(location.search);
  const state = {
    risk: riskById.has(params.get('risk')) ? params.get('risk') : risks[0].id,
    answers: readAnswers(sit),
    detail: params.get('detail') === '1',
    accDetail: false,
    layer: parts[0].id,
    sitRisk: null, // the risk held open on the situation figure
    sitHover: null,
    change: null,
    last: null, // { question, label } of the last answer given
  };
  let setup = resolveSetup(D, state.answers);
  const address = () => writeAddress(sit, state.answers, { detail: state.detail ? '1' : '', risk: state.risk === risks[0].id ? '' : state.risk });

  document.title = `${lesson.meta.title}: the room under pressure`;
  initNote();

  /* ================================================================ frame */
  app.innerHTML = '';
  const bar = h(`<header class="bar c-bar">
    <a class="bar-home" href="../../index.html?lesson=${esc(lesson.id)}">&larr; The full lesson</a>
    <p class="bar-title"><span>Concept C</span>The room under pressure</p>
    <nav class="c-nav" aria-label="On this page"><a href="#risks">Risks</a><a href="#words">Eight words</a><a href="#situation">Your situation</a><a href="#plan">Your plan</a></nav>
  </header>`);
  const main = h('<main></main>');
  app.append(bar, main);

  /* ================================================================ 1 hero */
  const hero = h(`<section class="sec sec-hero c-hero" id="risks" aria-labelledby="c-h1">
    <div class="sec-inner"><div class="c-hero-grid">
      <div class="c-hero-txt">
        <div class="c-hero-top">
          <p class="kicker">${esc(lesson.meta.kicker)}</p>
          <h1 id="c-h1">${esc(lesson.meta.title)}</h1>
          <p class="promise">${cap(numberWord(risks.length))} things can go wrong when an AI agent works for you; pick one to see which of the room&rsquo;s ${numberWord(parts.length)} layers answer it, and what still gets through.</p>
          <div class="hero-go">
            <a class="hero-cta" href="#situation">Fit it to my situation
              <svg viewBox="0 0 18 18" aria-hidden="true"><path d="M9 2v13M3.5 9.5 9 15l5.5-5.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
            </a>
            <a class="c-quiet" href="#words">or learn the ${numberWord(parts.length)} layers first</a>
          </div>
        </div>
        <div class="c-read" aria-live="polite"></div>
      </div>
      <figure class="fig hero-fig c-hero-fig">
        ${crop}<p class="figtag">Fig. 1<i>The room under pressure</i></p>
        <div class="c-press"></div>
        <ol class="c-legend" aria-label="The ${numberWord(risks.length)} risks by name">${risks.map((r, i) => `<li><button type="button" data-risk="${r.id}"><b>${pad2(i + 1)}</b>${esc(r.title)}</button></li>`).join('')}</ol>
        <figcaption><b>Fig. 1</b>The agent, the ${numberWord(parts.length)} layers around it, and ${numberWord(risks.length)} risks. The line thins in each layer that answers it; what reaches the middle still gets through. <span class="cap-ours">Handwriting is our own reading.</span> Risk titles: OWASP.</figcaption>
      </figure>
    </div></div>
  </section>`);
  main.append(hero);
  const read = hero.querySelector('.c-read');

  function renderRead(risk) {
    read.innerHTML = `<div class="c-read-h">
        <p class="c-read-v"><span class="tag">Risk ${numOf(risk)}/${risks.length}</span>${verdictTag(risk.verdict)}${ours()}</p>
        <p class="c-step"><button type="button" class="c-arrow" data-step="-1" aria-label="The risk before">&larr;</button><button type="button" class="c-arrow" data-step="1" aria-label="The next risk">&rarr;</button></p>
      </div>
      <p class="c-read-plain">${esc(risk.plain)}</p>
      <p class="c-read-name"><span>OWASP&rsquo;s name</span>${esc(risk.title)}</p>
      <p class="c-read-me">${esc(risk.forMe)}</p>
      <a class="c-more" href="#account">What the room does, and what still gets through <i aria-hidden="true">&darr;</i></a>`;
  }
  read.addEventListener('click', (e) => {
    const b = e.target.closest('[data-step]');
    if (!b) return;
    const i = risks.findIndex((r) => r.id === press.committed);
    press.commit(risks[(i + Number(b.dataset.step) + risks.length) % risks.length].id);
  });

  const heroFig = hero.querySelector('.c-hero-fig');
  const legend = hero.querySelector('.c-legend');
  legend.addEventListener('click', (e) => {
    const b = e.target.closest('[data-risk]');
    if (b) press.commit(b.dataset.risk);
  });
  const press = createPressure(hero.querySelector('.c-press'), {
    risks,
    parts,
    agent: (topo.nodes.find((n) => n.id === 'agent') || {}).name,
    initial: state.risk,
    label: `The ${numberWord(risks.length)} risks. Arrow keys move between them.`,
    note: (risk) => THROUGH[risk.verdict] || '',
    // The figure may use the height the window leaves under the bar, less the caption.
    maxHeight: () => (innerWidth <= 980 ? 560 : Math.max(320, innerHeight - 48 - 34 - heroFig.querySelector('figcaption').offsetHeight - 40)),
    onShow: (risk) => {
      renderRead(risk);
      for (const b of legend.querySelectorAll('button')) b.classList.toggle('is-shown', b.dataset.risk === risk.id);
    },
    onCommit: (risk) => {
      state.risk = risk.id;
      renderAccount();
      address();
    },
  });
  addEventListener('resize', () => press.rebuild());

  /* ================================================================ 1b the account */
  const account = h(`<section class="sec c-account" id="account" aria-labelledby="c-acc-h">
    <div class="sec-inner">
      <div class="sec-head">
        <p class="eyebrow"><span>01</span>The risk you picked</p>
        <h2 id="c-acc-h">What the room does about it, and what still gets through</h2>
      </div>
      <div class="c-tabs" role="group" aria-label="Pick a risk"></div>
      <div class="c-acc" aria-live="polite"></div>
      <p class="c-credit">${rich(threats.source.attribution)}</p>
    </div>
  </section>`);
  main.append(account);
  const tabs = account.querySelector('.c-tabs');
  const acc = account.querySelector('.c-acc');
  tabs.innerHTML = risks.map((r) => `<button type="button" class="c-tab" data-risk="${r.id}" aria-pressed="false"><span class="press-n">${numOf(r)}</span><span class="c-tab-t">${esc(r.title)}</span></button>`).join('');
  tabs.addEventListener('click', (e) => {
    const b = e.target.closest('.c-tab');
    if (b) press.commit(b.dataset.risk);
  });
  tabs.addEventListener('keydown', (e) => {
    const b = e.target.closest('.c-tab');
    if (!b) return;
    const i = risks.findIndex((r) => r.id === b.dataset.risk);
    const j = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? i + 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? risks.length - 1 : -2;
    if (j === -2) return;
    e.preventDefault();
    const next = risks[(j + risks.length) % risks.length];
    press.commit(next.id);
    tabs.querySelector(`[data-risk="${next.id}"]`).focus();
  });

  function renderAccount() {
    const risk = riskById.get(state.risk);
    for (const b of tabs.children) {
      const on = b.dataset.risk === risk.id;
      b.setAttribute('aria-pressed', String(on));
      b.tabIndex = on ? 0 : -1;
    }
    const names = parts.filter((p) => risk.layers.includes(p.id)).map((p) => `<span class="lay"><i>${layers.get(p.id).n}</i>${esc(p.name)}</span>`).join('');
    const inc = risk.incident;
    acc.innerHTML = `<header class="c-acc-top">
        <p class="c-acc-n">${numOf(risk)}</p>
        <div><p class="c-acc-plain">${esc(risk.plain)}</p>
        <p class="c-read-name"><span>OWASP&rsquo;s name</span>${esc(risk.id)} &middot; ${esc(risk.title)}</p></div>
      </header>
      <div class="c-two">
        <section class="c-col c-col--does"><h3>What the room does</h3><p>${rich(risk.does)}</p>
          <p class="c-lays"><span class="tag">Layers that answer it</span>${names}${ours('the mapping is ours')}</p></section>
        <section class="c-col c-col--not"><h3>What still gets through</h3><p>${rich(risk.doesNot)}</p></section>
      </div>
      <div class="c-three">
        <section><h3>The verdict</h3>
          <p class="c-vline">${verdictTag(risk.verdict)}${ours()}</p>
          <p>${esc(threats.verdictWords[risk.verdict] || '')}</p>
          ${risk.verdictWhen ? `<p class="c-cond"><span class="tag">It holds only on this condition</span>${rich(risk.verdictWhen)}</p>` : ''}</section>
        <section><h3>What stays with you</h3><p>${rich(risk.yours)}</p></section>
        <section><h3>What OWASP asks for</h3><blockquote>&ldquo;${esc(risk.owaspSays.text)}&rdquo;${srcMark([risk.owaspSays.ref])}</blockquote><p class="c-quote-by">Quoted from the ${esc(threats.source.name)}.</p></section>
      </div>
      <div class="c-deep">
        <button type="button" class="ex-more" aria-expanded="${state.accDetail}" aria-controls="c-deep-in">${state.accDetail ? 'Hide the detail' : 'Show the detail'}<span class="c-more-hint">${inc ? 'settings, commands and a real case' : 'settings and commands'}</span><i aria-hidden="true"></i></button>
        <div class="c-deep-in" id="c-deep-in"${state.accDetail ? '' : ' hidden'}>
          <section><h3>The technical detail</h3><p>${rich(risk.detail)}</p></section>
          ${inc ? `<section><h3>A real case: ${esc(inc.name)}</h3><p>${rich(inc.text)}</p><p class="c-cond"><span class="tag">Would a room have stopped it?</span>${rich(inc.wouldNotHaveStopped)}</p></section>` : ''}
        </div>
      </div>`;
  }
  acc.addEventListener('click', (e) => {
    if (!e.target.closest('.ex-more')) return;
    state.accDetail = !state.accDetail;
    renderAccount();
    acc.querySelector('.ex-more').focus();
  });

  /* ================================================================ 2 the eight words */
  const mn = lesson.mnemonic;
  const mnSec = lesson.sections.find((s) => s.type === 'mnemonic') || {};
  const lead = (w) => `<b>${esc(w[0])}</b>${esc(w.slice(1))}`;
  const phrase = mn.phrase.replace(/[A-Za-z]+/g, (w) => `<span class="mn-w">${lead(w)}</span>`);
  const words = h(`<section class="sec c-words" id="words" aria-labelledby="c-words-h">
    <div class="sec-inner"><div class="c-words-grid">
      <div class="c-words-l">
        <p class="eyebrow"><span>02</span>The ${numberWord(parts.length)} layers</p>
        <h2 id="c-words-h">${esc(mnSec.title || 'The words to keep')}</h2>
        <p class="mn-phrase c-phrase">${phrase}</p>
        <p class="c-how">${esc(mn.how)}</p>
        <div class="c-layer" aria-live="polite"></div>
      </div>
      <ol class="c-wordlist" aria-label="The ${numberWord(parts.length)} words. Arrow keys move between them."></ol>
    </div></div>
  </section>`);
  main.append(words);
  const wordlist = words.querySelector('.c-wordlist');
  const layerBox = words.querySelector('.c-layer');
  const layerHome = layerBox.parentNode;
  const narrow = matchMedia('(max-width: 980px)');
  narrow.addEventListener('change', () => renderLayer());
  wordlist.innerHTML = mn.words
    .map((w) => {
      const p = partById.get(w.part);
      const n = layers.get(p.id).n;
      return `<li><button type="button" class="c-word" data-part="${p.id}" aria-pressed="false">
        <span class="c-word-g">${roomGlyph(n, parts.length, 46)}</span>
        <span class="c-word-w">${lead(w.word)}</span>
        <span class="c-word-p"><i>${n}</i>${esc(p.name)}</span>
        <span class="c-word-y">${rich(w.why, true)}</span>
      </button></li>`;
    })
    .join('');
  function renderLayer() {
    const p = partById.get(state.layer);
    const not = (p.facts || []).find((f) => /not stop/i.test(f.label)) || {};
    const answers = risks.filter((r) => r.layers.includes(p.id));
    for (const b of wordlist.querySelectorAll('.c-word')) {
      const on = b.dataset.part === p.id;
      b.setAttribute('aria-pressed', String(on));
      b.tabIndex = on ? 0 : -1;
      // On a narrow screen the account opens under the word that was tapped, not above the list.
      if (on) (narrow.matches ? b.parentNode : layerHome).appendChild(layerBox);
    }
    layerBox.innerHTML = `<p class="c-layer-h"><span class="c-layer-n">${layers.get(p.id).n}</span><span class="c-layer-name">${esc(p.name)}</span><span class="c-layer-s">${rich(p.short)}</span></p>
      <div class="c-two c-two--tight">
        <section class="c-col c-col--does"><h3>It stops</h3><p>${rich(p.stops)}</p></section>
        <section class="c-col c-col--not"><h3>It does not stop</h3><p>${rich(not.value || '')}</p></section>
      </div>
      <p class="c-lays"><span class="tag">Risks it answers</span>${answers.map((r) => `<a class="mini" href="#risks" data-risk="${r.id}" title="${esc(r.title)}">${numOf(r)}</a>`).join('')}${ours('the mapping is ours')}</p>`;
  }
  const pickLayer = (id, focus) => {
    state.layer = id;
    renderLayer();
    if (focus) wordlist.querySelector(`[data-part="${id}"]`).focus();
  };
  wordlist.addEventListener('click', (e) => {
    const b = e.target.closest('.c-word');
    if (b) pickLayer(b.dataset.part);
  });
  wordlist.addEventListener('pointerover', (e) => {
    const b = e.pointerType === 'mouse' && e.target.closest('.c-word');
    if (b && b.dataset.part !== state.layer) pickLayer(b.dataset.part);
  });
  wordlist.addEventListener('focusin', (e) => {
    const b = !narrow.matches && e.target.closest('.c-word');
    if (b && b.dataset.part !== state.layer) pickLayer(b.dataset.part);
  });
  wordlist.addEventListener('keydown', (e) => {
    if (!e.target.closest('.c-word')) return;
    const i = mn.words.findIndex((w) => w.part === state.layer);
    const j = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? parts.length - 1 : -2;
    if (j === -2) return;
    e.preventDefault();
    pickLayer(mn.words[Math.max(0, Math.min(parts.length - 1, j))].part, true);
  });
  layerBox.addEventListener('click', (e) => {
    const a = e.target.closest('[data-risk]');
    if (a) press.commit(a.dataset.risk);
  });

  /* ================================================================ 3 the situation */
  const situation = h(`<section class="sec c-sit" id="situation" aria-labelledby="c-sit-h">
    <div class="sec-inner">
      <div class="sit-grid">
        <div class="sit-left">
          <div class="sec-head">
            <p class="eyebrow"><span>03</span>Your situation</p>
            <h2 id="c-sit-h">Now build the room for your own setup</h2>
            <p class="sec-body">${cap(numberWord(sit.questions.length))} questions, answered by tapping. The picture redraws for each answer and outlines in orange what changed.</p>
          </div>
          <div class="sit-q"></div>
        </div>
        <figure class="fig sit-fig" id="c-fig3">
          ${crop}<p class="figtag">Fig. 3<i>The room for these answers</i></p>
          <div class="sit-ring">
            <div class="sit-marks sit-marks--a" role="group" aria-label="The ${numberWord(risks.length)} risks, first half"></div>
            <div class="sit-dg" role="group" aria-label="The picture for your answers"></div>
            <div class="sit-marks sit-marks--b" role="group" aria-label="The ${numberWord(risks.length)} risks, second half"></div>
          </div>
          <div class="sit-strip" aria-live="polite"></div>
          <figcaption><b>Fig. 3</b>Your setup, with the same ${numberWord(risks.length)} risks around it. <span class="key key--named"></span>A risk your answers speak to. <span class="key key--touch"></span>A risk whose layers your last answer changed. Point at any part for its technical name and sources.</figcaption>
        </figure>
      </div>
    </div>
  </section>`);
  main.append(situation);
  const qBox = situation.querySelector('.sit-q');
  const strip = situation.querySelector('.sit-strip');
  const marksA = situation.querySelector('.sit-marks--a');
  const marksB = situation.querySelector('.sit-marks--b');
  const dg = createDiagram(situation.querySelector('.sit-dg'), { layers });

  const choiceOf = (q, id) => q.choices.find((c) => c.id === id);
  const isOn = (q, id) => [].concat(state.answers[q.id]).includes(id);
  qBox.innerHTML =
    sit.questions
      .map(
        (q, i) => `<fieldset class="q" data-q="${q.id}">
        <legend><span class="q-n">${i + 1}</span><span class="q-ask">${esc(q.ask)}</span>${q.multi ? '<span class="q-many">choose any</span>' : ''}</legend>
        <div class="q-chips" role="${q.multi ? 'group' : 'radiogroup'}" aria-label="${esc(q.ask)}">
          ${q.choices.map((c) => `<button type="button" class="chip" data-choice="${c.id}" ${q.multi ? 'aria-pressed="false"' : 'role="radio" aria-checked="false"'}>${esc(c.label)}</button>`).join('')}
        </div>
        <p class="q-note"></p>
      </fieldset>`,
      )
      .join('') +
    `<p class="sit-toast" hidden></p><p class="sit-share"><button type="button" class="btn btn-quiet c-copy">Copy a link to this setup</button><button type="button" class="c-reset">Start again</button><span class="c-copied" role="status"></span></p>`;

  function renderQuestions() {
    for (const q of sit.questions) {
      const box = qBox.querySelector(`[data-q="${q.id}"]`);
      const chips = [...box.querySelectorAll('.chip')];
      const first = chips.find((b) => isOn(q, b.dataset.choice)) || chips[0];
      for (const b of chips) {
        const on = isOn(q, b.dataset.choice);
        b.setAttribute(q.multi ? 'aria-pressed' : 'aria-checked', String(on));
        b.classList.toggle('is-on', on);
        if (!q.multi) b.tabIndex = b === first ? 0 : -1;
      }
      noteFor(q, null);
    }
  }
  // Under each question: what the chosen answer means, or the one being pointed at.
  function noteFor(q, peek) {
    const box = qBox.querySelector(`[data-q="${q.id}"]`);
    const chosen = [].concat(state.answers[q.id]);
    const ids = peek ? [peek] : q.multi ? [chosen.includes(state.lastMulti) ? state.lastMulti : chosen[0]] : chosen;
    box.querySelector('.q-note').innerHTML = ids.map((id) => `<span${peek ? ' class="is-peek"' : ''}><b>${esc(choiceOf(q, id).label)}.</b> ${esc(choiceOf(q, id).note)}</span>`).join('');
  }

  function answer(q, id) {
    const before = JSON.stringify(state.answers[q.id]);
    if (!q.multi) state.answers[q.id] = id;
    else {
      state.lastMulti = id;
      const c = choiceOf(q, id);
      let list = [].concat(state.answers[q.id]);
      if (c.exclusive) list = [id];
      else {
        list = list.filter((x) => !choiceOf(q, x).exclusive);
        list = list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
        if (!list.length) list = [].concat(state.answers[q.id]); // one answer always stays
      }
      state.answers[q.id] = q.choices.map((x) => x.id).filter((x) => list.includes(x));
    }
    if (JSON.stringify(state.answers[q.id]) === before) return;
    const next = resolveSetup(D, state.answers);
    state.change = diffSetups(setup, next);
    state.last = { q, label: choiceOf(q, id).label, off: q.multi && !isOn(q, id) };
    setup = next;
    state.sitRisk = null;
    state.sitHover = null;
    renderQuestions();
    renderSituation();
    renderPlan();
    address();
  }
  qBox.addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (chip) return answer(sit.questions.find((q) => q.id === chip.closest('.q').dataset.q), chip.dataset.choice);
    if (e.target.closest('.c-copy')) {
      const url = address();
      const done = (text) => {
        qBox.querySelector('.c-copied').textContent = text;
      };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(() => done('Copied. The link holds your six answers.'), () => done('The link is in the address bar.'));
      else done('The link is in the address bar.');
    }
    if (e.target.closest('.c-reset')) {
      const next = resolveSetup(D, structuredClone(sit.default));
      state.answers = next.answers;
      state.change = null;
      state.last = null;
      state.lastMulti = null;
      setup = next;
      state.sitRisk = null;
      renderQuestions();
      renderSituation();
      renderPlan();
      address();
    }
  });
  qBox.addEventListener('keydown', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    const chips = [...chip.parentNode.children];
    const i = chips.indexOf(chip);
    const j = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? i + 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? i - 1 : -2;
    if (j === -2) return;
    e.preventDefault();
    const to = chips[(j + chips.length) % chips.length];
    to.focus();
    const q = sit.questions.find((x) => x.id === chip.closest('.q').dataset.q);
    if (!q.multi) answer(q, to.dataset.choice); // a single-answer question behaves as radio buttons do
  });
  const peek = (e, on) => {
    const chip = e.target.closest && e.target.closest('.chip');
    if (!chip) return;
    const q = sit.questions.find((x) => x.id === chip.closest('.q').dataset.q);
    noteFor(q, on && !isOn(q, chip.dataset.choice) ? chip.dataset.choice : null);
  };
  qBox.addEventListener('pointerover', (e) => e.pointerType === 'mouse' && peek(e, true));
  qBox.addEventListener('pointerout', (e) => e.pointerType === 'mouse' && peek(e, false));
  qBox.addEventListener('focusin', (e) => peek(e, true));
  qBox.addEventListener('focusout', (e) => peek(e, false));

  // The ring again: the same ten marks, now around the reader's own picture.
  const half = Math.ceil(risks.length / 2);
  const markHtml = (r) => `<button type="button" class="sit-mark" data-risk="${r.id}" aria-pressed="false" aria-label="Risk ${numOf(r)}: ${esc(r.title)}"><span class="press-n">${numOf(r)}</span></button>`;
  marksA.innerHTML = risks.slice(0, half).map(markHtml).join('');
  marksB.innerHTML = risks.slice(half).map(markHtml).join('');
  const sitMarks = [...situation.querySelectorAll('.sit-mark')];
  const ring = situation.querySelector('.sit-ring');
  const shownRisk = () => state.sitHover || state.sitRisk;
  ring.addEventListener('click', (e) => {
    const b = e.target.closest('.sit-mark');
    if (!b) return;
    state.sitRisk = state.sitRisk === b.dataset.risk ? null : b.dataset.risk;
    state.sitHover = null;
    renderFocus();
  });
  ring.addEventListener('pointerover', (e) => {
    const b = e.pointerType === 'mouse' && e.target.closest('.sit-mark');
    if (!b || state.sitHover === b.dataset.risk) return;
    state.sitHover = b.dataset.risk;
    renderFocus();
  });
  ring.addEventListener('pointerout', (e) => {
    if (e.pointerType !== 'mouse' || !e.target.closest('.sit-mark') || !state.sitHover) return;
    state.sitHover = null;
    renderFocus();
  });
  ring.addEventListener('keydown', (e) => {
    const b = e.target.closest('.sit-mark');
    if (!b) return;
    if (e.key === 'Escape') {
      state.sitRisk = null;
      return renderFocus();
    }
    const i = sitMarks.indexOf(b);
    const j = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? sitMarks.length - 1 : -2;
    if (j === -2) return;
    e.preventDefault();
    const to = sitMarks[(j + sitMarks.length) % sitMarks.length];
    state.sitRisk = to.dataset.risk;
    renderFocus();
    to.focus();
  });
  strip.addEventListener('click', (e) => {
    const b = e.target.closest('[data-node]');
    if (b) {
      const el = dg.el(b.dataset.node);
      if (el) {
        el.classList.remove('is-flash');
        void el.offsetWidth;
        el.classList.add('is-flash');
        (el.legend || el).focus({ preventScroll: true });
      }
    }
    const m = e.target.closest('[data-risk]');
    if (m) {
      state.sitRisk = m.dataset.risk;
      renderFocus();
    }
    if (e.target.closest('.strip-clear')) {
      state.sitRisk = null;
      renderFocus();
    }
  });

  const partsFor = (risk) => setup.nodes.filter((n) => n.layer && risk.layers.includes(n.layer));
  const partBtn = (n) => `<button type="button" class="part" data-node="${n.id}">${esc(n.name)}</button>`;

  // The marks, the inked parts and the strip under the picture, for the risk held or pointed at.
  function renderFocus() {
    const cur = shownRisk();
    const ch = state.change;
    for (const b of sitMarks) {
      const r = riskById.get(b.dataset.risk);
      b.setAttribute('aria-pressed', String(state.sitRisk === r.id));
      b.classList.toggle('is-shown', cur === r.id);
      b.classList.toggle('is-named', setup.verdict.has(r.id));
      b.classList.toggle('is-touch', !!ch && (ch.risks.has(r.id) || r.layers.some((l) => ch.layers.has(l))));
      b.tabIndex = (state.sitRisk ? state.sitRisk === r.id : b === sitMarks[0]) ? 0 : -1;
    }
    dg.highlight(cur ? new Set(riskById.get(cur).layers) : null);
    strip.classList.toggle('is-live', !!(cur || ch));
    if (cur) {
      const r = riskById.get(cur);
      const v = setup.verdict.get(r.id);
      const here = partsFor(r);
      strip.innerHTML = `<p class="strip-h"><span class="press-n">${numOf(r)}</span><span class="strip-name"><span>OWASP&rsquo;s name</span>${esc(r.title)}</span>${verdictTag(v ? v.word : r.verdict)}${ours()}${state.sitRisk ? '<button type="button" class="strip-clear">Close</button>' : ''}</p>
        <p class="strip-t">${esc(r.plain)} <span class="strip-me">${esc(r.forMe)}</span></p>
        <p class="strip-parts"><span class="tag">${here.length ? 'Answered in this picture by' : 'No part of this picture answers it'}</span>${here.map(partBtn).join('')}</p>
        ${v ? `<p class="strip-go"><a href="#plan-risks">Your answers speak to this risk: see why in your plan <i aria-hidden="true">&darr;</i></a></p>` : ''}`;
      return;
    }
    if (!ch) {
      strip.innerHTML = `<p class="strip-t strip-idle">Tap an answer. The parts it changes are outlined here in orange, and the reason is written in your plan below. Tap a numbered risk to see which parts answer it.</p>`;
      return;
    }
    const changed = setup.nodes.filter((n) => ch.nodes.has(n.id));
    const lines = setup.edges.filter((e) => ch.edges.get(e.id) === 'reworded' || (ch.edges.get(e.id) === 'new' && !ch.nodes.has(e.from) && !ch.nodes.has(e.to)));
    const touched = risks.filter((r) => ch.risks.has(r.id) || r.layers.some((l) => ch.layers.has(l)));
    const nothing = !changed.length && !lines.length && !ch.gone.length;
    strip.innerHTML = `<p class="strip-parts"><span class="tag">${state.last.off ? 'You took away' : 'You chose'}</span><b class="strip-pick">${esc(state.last.label)}</b>
        <span class="tag strip-sep">${nothing ? 'The picture stays the same' : 'Changed in the picture'}</span>${changed.map(partBtn).join('')}${lines.map((e) => `<span class="part part--line">line: ${esc(e.label)}</span>`).join('')}${ch.gone.map((n) => `<span class="part part--gone">gone: ${esc(n.name)}</span>`).join('')}</p>
      ${touched.length ? `<p class="strip-parts"><span class="tag">${ch.risks.size ? 'Risks this presses on' : 'Risks those layers answer'}</span>${touched.map((r) => `<button type="button" class="mini${ch.risks.has(r.id) ? ' mini--hot' : ''}" data-risk="${r.id}" title="${esc(r.title)}"${ch.risks.has(r.id) ? ` aria-label="Risk ${numOf(r)}: the reason for its verdict changed"` : ''}>${numOf(r)}</button>`).join('')}${ours('the mapping is ours')}</p>` : ''}
      <p class="strip-go"><a href="#plan">${ch.rules.length ? `Why: ${ch.rules.length} new ${ch.rules.length === 1 ? 'line' : 'lines'} in your plan${ch.risks.size ? ', and a new reason for the filled risk' : ''}` : 'Your plan'} <i aria-hidden="true">&darr;</i></a></p>`;
  }
  const sitFig = situation.querySelector('.sit-fig');
  const toast = qBox.querySelector('.sit-toast');
  // The figure stays in view beside the questions whenever the window is tall enough to hold it.
  // In a short window the picture itself comes first, then the strip under it, then the caption:
  // the figure is pinned a little higher so that what matters most stays in view.
  function fitSticky() {
    const bar = 48;
    // A picture taller than the window is left to scroll, so that all of it can be reached.
    const stick = innerWidth > 980 && ring.offsetHeight <= innerHeight - bar - 8;
    sitFig.classList.toggle('is-sticky', stick);
    if (!stick) return sitFig.style.removeProperty('top');
    const need = strip.offsetTop + Math.min(strip.offsetHeight, 112) + 8;
    const top = Math.max(bar + 4 - ring.offsetTop, Math.min(bar + 6, innerHeight - need));
    sitFig.style.top = Math.round(top) + 'px';
  }
  addEventListener('resize', fitSticky);
  new ResizeObserver(fitSticky).observe(sitFig);
  function renderSituation() {
    dg.update(setup, state.change);
    situation.querySelector('.sit-dg').classList.toggle('is-detail', state.detail);
    renderFocus();
    // On a narrow screen the picture is below the questions, so a line says what just changed.
    const ch = state.change;
    toast.hidden = !ch;
    if (ch) {
      const names = setup.nodes.filter((n) => ch.nodes.has(n.id)).map((n) => n.name.split(': ')[0]);
      toast.innerHTML = `<span><b>${names.length ? `Changed: ${esc(names.slice(0, 3).join(', '))}${names.length > 3 ? ` and ${names.length - 3} more` : ''}.` : 'The picture stays the same; the plan changed.'}</b></span><a href="#c-fig3">See the picture <i aria-hidden="true">&darr;</i></a>`;
    }
    requestAnimationFrame(fitSticky);
  }

  /* ================================================================ 4 the plan */
  const plan = h(`<section class="sec c-plan" id="plan" aria-labelledby="c-plan-h">
    <div class="sec-inner">
      <div class="sec-head">
        <p class="eyebrow"><span>04</span>Your plan</p>
        <h2 id="c-plan-h">The plan for these answers</h2>
        <p class="plan-ans"></p>
      </div>
      <div class="plan-bar">
        <button type="button" class="c-switch" role="switch" aria-checked="false"><span class="c-switch-k" aria-hidden="true"></span>Show the detail</button>
        <p class="plan-bar-t">Plain words first. The detail adds commands, policy text and technical names.</p>
      </div>
      <div class="plan-body" aria-live="polite"></div>
      <p class="c-credit">${esc(D.sitNote)} ${esc(threats.mappingNote)} ${esc(lesson.meta.describes)}</p>
    </div>
  </section>`);
  main.append(plan);
  const planBody = plan.querySelector('.plan-body');
  const sw = plan.querySelector('.c-switch');
  sw.addEventListener('click', () => {
    state.detail = !state.detail;
    renderPlan();
    situation.querySelector('.sit-dg').classList.toggle('is-detail', state.detail);
    address();
  });

  const lineTags = (o) => `${o.ours ? ours(/our advice/i.test(o.say || o.why || '') ? 'our advice' : /our addition/i.test(o.say || o.why || '') ? 'our addition' : 'our reading') : ''}${o.gap ? gapTag : ''}`;
  // The answer, or answers, that made a rule fire.
  function causeOf(rule) {
    const qs = questionsOf(rule);
    if (!qs.length) return 'Whatever you choose';
    return qs
      .map((qid) => {
        const q = sit.questions.find((x) => x.id === qid);
        return [].concat(state.answers[qid]).map((id) => choiceOf(q, id).label).join(' + ');
      })
      .join(' · ');
  }
  function yamlHtml(block) {
    // Each line of the policy file, with the plain-words meaning of every piece beside it.
    return `<div class="pol${block.ours ? ' is-ours' : ''}">
      <pre><code>${esc(block.yaml)}</code></pre>
      <dl>${block.tokens.map((t) => `<div><dt><code>${esc(t.t.split('\n')[0])}${t.t.includes('\n') ? ' …' : ''}</code>${t.yours ? '<span class="pol-yours">yours to change</span>' : ''}</dt><dd>${esc(t.means)}</dd></div>`).join('')}</dl>
      <p class="pol-why">${esc(block.why)}${srcMark(block.rows, block.gap)}${lineTags(block)}</p>
    </div>`;
  }

  function renderPlan() {
    sw.setAttribute('aria-checked', String(state.detail));
    plan.classList.toggle('is-detail', state.detail);
    plan.querySelector('.plan-ans').innerHTML = `<span class="tag">For</span>${sit.questions.map((q) => `<span class="ans">${[].concat(state.answers[q.id]).map((id) => esc(choiceOf(q, id).label)).join(' + ')}</span>`).join('')}<a class="c-quiet" href="#situation">change the answers &uarr;</a>`;
    const fresh = new Set((state.change ? state.change.rules : []).map((r) => r.id));
    const reasons = setup.on.filter((r) => !(r.set && r.set.verdict));
    const why = `<section class="plan-sec" id="plan-why">
      <h3><span>A</span>Why the picture looks like this</h3>
      <ol class="why">${reasons
        .map(
          (r) => `<li class="${fresh.has(r.id) ? 'is-new' : ''}${r.gap ? ' is-gap' : ''}">
          <p class="why-q">${esc(causeOf(r))}${fresh.has(r.id) ? '<span class="new-tag">new with your last answer</span>' : ''}</p>
          <p class="why-t">${esc(r.say)}${srcMark(r.rows, r.gap)}${lineTags(r)}</p>
        </li>`,
        )
        .join('')}</ol>
    </section>`;

    const named = [...setup.verdict].sort((a, b) => Number(fresh.has(b[1].rule.id)) - Number(fresh.has(a[1].rule.id)));
    const rest = risks.filter((r) => !setup.verdict.has(r.id));
    const riskCards = `<section class="plan-sec" id="plan-risks">
      <h3><span>B</span>The ${numberWord(named.length)} risks your answers speak to</h3>
      <p class="plan-lede">None of them is ruled out. Each verdict below is ${ours('our reading')} of OpenShell&rsquo;s documents against OWASP&rsquo;s list, and each holds only on its condition.</p>
      <div class="rk">${named
        .map(([id, v]) => {
          const r = riskById.get(id);
          return `<article class="rk-card${fresh.has(v.rule.id) ? ' is-new' : ''}">
            <header><span class="press-n">${numOf(r)}</span>${verdictTag(v.word)}${ours()}${fresh.has(v.rule.id) ? '<span class="new-tag">new with your last answer</span>' : ''}</header>
            <p class="rk-plain">${esc(r.plain)}</p>
            <p class="c-read-name"><span>OWASP&rsquo;s name</span>${esc(r.title)}</p>
            <dl>
              <div><dt>For your setup</dt><dd>${esc(v.rule.say)}${srcMark(v.rule.rows, v.rule.gap)}</dd></div>
              ${r.verdictWhen ? `<div><dt>The condition</dt><dd>${rich(r.verdictWhen)}</dd></div>` : ''}
              <div class="rk-not"><dt>Still gets through</dt><dd>${rich(r.doesNot)}</dd></div>
              <div class="only-detail"><dt>Technical detail</dt><dd>${rich(r.detail)}</dd></div>
            </dl>
          </article>`;
        })
        .join('')}</div>
      <p class="rk-rest"><span class="tag">The other ${numberWord(rest.length)} keep the verdict from the map</span>${rest.map((r) => `<a class="rest" href="#account" data-risk="${r.id}"><span class="press-n">${numOf(r)}</span>${esc(VERDICT[r.verdict])}</a>`).join('')}</p>
    </section>`;

    const items = [...setup.checklist.keys()].map((id) => ({ id, ...sit.checklist[id] }));
    const withDetail = items.filter((c) => c.detail).length;
    const blocks = setup.policy.map((id) => sit.policyBlocks[id]);
    const check = `<section class="plan-sec" id="plan-check">
      <h3><span>C</span>Your checklist: ${items.length} things to do or decide</h3>
      <ol class="ck">${items
        .map(
          (c, i) => `<li class="${c.gap ? 'is-gap' : ''}">
          <span class="ck-n">${pad2(i + 1)}</span>
          <div><p class="ck-t">${esc(c.text)}</p>
          <p class="ck-y">${esc(c.why)}${srcMark(c.rows, c.gap)}${lineTags(c)}</p>
          ${c.detail ? `<p class="ck-d only-detail"><span class="tag">The detail</span>${rich(c.detail)}</p>` : ''}</div>
        </li>`,
        )
        .join('')}</ol>
      <div class="only-plain plan-folded"><p>${withDetail} of these steps have a command or setting, and there is a starter rules file of ${blocks.length} ${blocks.length === 1 ? 'piece' : 'pieces'}. They are folded away.</p><button type="button" class="btn btn-quiet c-unfold">Show the detail</button></div>
    </section>
    <section class="plan-sec only-detail" id="plan-policy">
      <h3><span>D</span>A starter rules file, piece by piece</h3>
      <p class="plan-lede">A starting point to adapt, not a finished policy. Every piece is explained in plain words beside it.</p>
      ${blocks.map(yamlHtml).join('')}
    </section>`;
    planBody.innerHTML = why + riskCards + check;
  }
  planBody.addEventListener('click', (e) => {
    if (e.target.closest('.c-unfold')) return sw.click();
    const a = e.target.closest('[data-risk]');
    if (a) press.commit(a.dataset.risk);
  });

  /* ================================================================ go */
  main.append(h(`<footer class="foot"><span>Concept C of three. Everything on this page is drawn in code from the lesson&rsquo;s data files.</span><span>${lesson.meta.sources.map((s) => esc(s.label)).join(' · ')}</span></footer>`));
  renderRead(riskById.get(state.risk));
  renderAccount();
  renderLayer();
  renderQuestions();
  renderSituation();
  renderPlan();
  if (location.hash) {
    const target = document.getElementById(location.hash.slice(1));
    if (target) requestAnimationFrame(() => target.scrollIntoView({ behavior: reduce.matches ? 'auto' : 'instant', block: 'start' }));
  }
}

