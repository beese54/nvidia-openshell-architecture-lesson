// Situation: the reader describes how they would run an agent, and sees the plan of the whole
// system for their answers. The section leads the eye one step at a time, one thing per screen:
//
//   1 the start     the start picture, one sentence (situation.start.say) and one button, "Start
//                   the six questions". Nothing else.
//   2 a question    one card: "Question 2 of 6" over a thin progress line, the question's picture
//                   (src/castpics.js: the generated picture when it is saved, a drawing until then)
//                   with the layers that question concerns as one quiet line under it, the
//                   question, its choices, the question's hint if it has one (one plain line: what to
//                   pick if unsure, or how another answer changes this one), a note on the choice in
//                   hand, one line on what the last
//                   answer changed in the plan (the change list, concept B), then Back and the
//                   next step. No plan, no tour, no row of answers here.
//   3 your system   a short row of the six answers (each a button that opens its question again),
//                   then the plan of the whole system with the reading beside it, "Start here" at
//                   the reader and "Take the tour" (situation.start.path) with its one-line legend;
//                   "Copy a link" and "Start again" sit under it.
//
// Then the plan section follows, as before. A link that carries answers (src/state.js keeps them
// in the address) opens at step 3. Each new step takes the keyboard focus at its heading and is
// scrolled to the top of the window (smoothly, unless the reader asked for reduced motion).
//
// On a wide screen (1100 px and more) step 3 is one screen: the answers above, the whole plan
// scaled to fit its place (fitPlan), and the reading, a column of fixed height that scrolls in
// itself. Nothing the reading says can move the plan, so a box never slides out from under the
// pointer. On a narrower screen the plan is in the page and the reading under it.
//
// The data is the lesson's situation file (section.data, e.g. "parts/situation.json"); the rules
// are applied by src/rules.js.
//
//   { "type": "situation", "title": "...", "body": "...", "data": "parts/situation.json", "forMe": "..." }

import { esc, h, rich, sentences, looksTechnical } from '../markup.js';
import { cap, figureChrome, numberWord } from '../figure.js';
import { depth } from '../state.js';
import { dress } from '../cite.js';
import { loadFile, setupFor } from '../setup.js';
import { layerState, requestPath, resolve, diff } from '../rules.js';
import { createPlan, shortName, GRID_MIN } from '../planmap.js';
import { slotHtml } from '../castpics.js';

export const lb = (n) => `<span class="lb" aria-hidden="true">${n}</span>`;
export const oursTag = (label = 'our reading') => `<span class="ours-tag">${esc(label)}</span>`;
export const gapTag = '<span class="gap-tag">the docs do not say</span>';
export const notStopOf = (p) => (p.facts || []).find((f) => /not stop/i.test(f.label));

// Text from the situation file at the first depth: a sentence that reads as a command, a file
// path or a setting name is kept for the detail. The whole text is shown when the detail is on.
export function plainText(text, lesson) {
  const all = sentences(text);
  const keep = all.filter((s) => !looksTechnical(s));
  const cut = all.filter((s) => looksTechnical(s));
  return `${rich(keep.join(' '), lesson)}${cut.length ? `<span class="d2"> ${rich(cut.join(' '), lesson)}</span>` : ''}`;
}

// One line of the change list, in concept B's words.
export function changeLine(item, res, before) {
  const node = (id) => (item.type === 'gone' ? before : res).nodes.get(id);
  const edge = (id) => res.edges.find((e) => e.id === id);
  switch (item.type) {
    case 'new':
      return `<b class="ch-t">New</b> ${esc(shortName(node(item.id).name))}`;
    case 'gone':
      return `<b class="ch-t">Gone</b> ${esc(shortName(node(item.id).name))}`;
    case 'moved':
      return `<b class="ch-t">Moved</b> ${esc(shortName(node(item.id).name))}`;
    case 'renamed':
      return `<b class="ch-t">Now reads</b> ${esc(node(item.id).name)}`;
    case 'relabel':
      return edge(item.id) ? `<b class="ch-t">Path now reads</b> ${esc(edge(item.id).label)}` : '';
    case 'rebuilt':
      return node(item.id).sub ? `<span class="d2"><b class="ch-t">Built as</b> ${esc(shortName(node(item.id).name))}: <code>${esc(node(item.id).sub)}</code></span>` : '';
    default:
      return '';
  }
}

export default {
  type: 'situation',
  label: () => 'Your setup',
  ownsForMe: false,
  load: (section, ctx) => loadFile(ctx.getJson, section.data),
  render(section, { lesson, index, data }) {
    const qs = data.situation.questions;
    const st = data.situation.start;
    const n = numberWord(qs.length);
    return h(`<div class="sit" data-step="${st ? 'start' : 'ask'}">
      ${
        st
          ? `<div class="sit-step sit-start" data-step="start">
        ${slotHtml(st.picture, st.alt, { cls: 'sit-start-pic' })}
        <div class="sit-start-w">
          <p class="sit-start-say">${esc(st.say)}</p>
          <button type="button" class="btn sit-go">Start the ${n} questions <i aria-hidden="true">→</i></button>
        </div>
      </div>`
          : ''
      }
      <div class="sit-step sit-ask" data-step="ask"${st ? ' hidden' : ''}>
        <div class="qz" id="sit-qz"></div>
      </div>
      <div class="sit-step sit-yours" data-step="yours" hidden>
        <div class="sit-screen">
          <div class="sit-sum" role="group" aria-labelledby="sit-sum-h">
            <h3 class="sit-sum-h" id="sit-sum-h" tabindex="-1">Your ${n} answers. Press one to change it.</h3>
            <div class="sit-sum-list"></div>
          </div>
          <figure class="fig sit-fig">
            ${figureChrome(index + 1, 'Your setup')}
            <div class="sit-frame" tabindex="-1">
              ${
                st
                  ? `<div class="sit-tour" role="group" aria-label="A tour of the plan">
                <div class="tour-off">
                  <button type="button" class="btn tour-go">Take the tour <i aria-hidden="true">→</i></button>
                  <p class="sit-legend"><span class="tour-n" aria-hidden="true">1</span><span class="sit-legend-w">${esc(st.legend)}</span></p>
                </div>
                <div class="tour-on" hidden>
                  <button type="button" class="btn btn-quiet tour-back"><i aria-hidden="true">←</i> Back</button>
                  <p class="tour-cap" aria-live="polite"></p>
                  <button type="button" class="btn tour-next">Next <i aria-hidden="true">→</i></button>
                  <button type="button" class="tour-end">End the tour</button>
                </div>
              </div>`
                  : ''
              }
              <div class="sit-stage"><div class="sit-plan" aria-label="The plan of the room for your ${n} answers"></div></div>
            </div>
            <div class="sit-read" aria-live="polite"></div>
          </figure>
        </div>
        <p class="q-foot">
          <button type="button" class="btn btn-quiet q-copy">Copy a link to this setup</button>
          <button type="button" class="q-reset">Start again</button>
        </p>
      </div>
    </div>`);
  },
  mount(wrap, section, ctx) {
    const { lesson, data: file, partById } = ctx;
    const parts = lesson.parts;
    const sit = file.situation;
    const qs = sit.questions;
    const S = setupFor(file, parts.map((p) => p.id));
    const el = wrap.querySelector('.sit');
    const qz = el.querySelector('.qz');
    const sumList = el.querySelector('.sit-sum-list');
    const fig = el.querySelector('.sit-fig');
    const read = el.querySelector('.sit-read');
    const numberOf = (id) => (partById.has(id) ? partById.get(id).n : null);
    const planHref = () => {
      const next = wrap.nextElementSibling;
      return next && next.dataset.type === 'plan' ? `#${next.id}` : '#';
    };
    const smooth = () => (ctx.reducedMotion.matches ? 'auto' : 'smooth');
    const layerIds = parts.map((p) => p.id);
    let cur = 0;
    let pin = null;
    let hover = null;

    /* ---------------------------------------------------------- the steps */
    // A link that carries answers opens at "your system": the reader has answered already.
    const fromLink = qs.some((q) => new URLSearchParams(location.search).has(q.id));
    let step = el.dataset.step;
    let seen = fromLink; // "your system" has been shown: each question then offers the way back to it
    // Put a step's top just under the header, and give the keyboard focus to its heading.
    function bring(node, focusEl) {
      if (focusEl) {
        if (!focusEl.hasAttribute('tabindex') && !/^(BUTTON|A)$/.test(focusEl.tagName)) focusEl.tabIndex = -1;
        focusEl.focus({ preventScroll: true });
      }
      const bar = document.querySelector('.bar')?.getBoundingClientRect().bottom || 0;
      const by = node.getBoundingClientRect().top - bar - 14;
      if (Math.abs(by) > 2) window.scrollBy({ top: by, behavior: smooth() });
    }
    function go(next, { q = cur, scroll = true } = {}) {
      step = next;
      el.dataset.step = next;
      for (const p of el.querySelectorAll('.sit-step')) p.hidden = p.dataset.step !== next;
      if (next !== 'yours') showTour(-1, { move: false });
      if (next === 'ask') {
        cur = q;
        renderQuestion();
        if (scroll) bring(qz.querySelector('.qz-panel'), qz.querySelector('.qz-ask'));
      } else if (next === 'yours') {
        seen = true;
        paintSum();
        paintPlan();
        showPick();
        if (scroll) bring(el.querySelector('.sit-yours'), el.querySelector('.sit-sum-h'));
      } else if (scroll) bring(el.querySelector('.sit-start'), el.querySelector('.sit-go'));
    }
    el.querySelector('.sit-go')?.addEventListener('click', () => go('ask', { q: 0 }));

    /* ---------------------------------------------------------- step 2: one question at a time */
    const choiceOf = (q, id) => q.choices.find((c) => c.id === id);
    const answerLabel = (q) => [].concat(S.answers.value[q.id]).map((id) => choiceOf(q, id).label).join(' + ');

    // The card for the question in hand, drawn when the question changes. An answer then changes
    // only what it touches (paintAnswer), so the focus stays where it is.
    function renderQuestion() {
      const q = qs[cur];
      const last = cur === qs.length - 1;
      const toYours = '<button type="button" class="btn qz-done">See my system <i aria-hidden="true">→</i></button>';
      const toNext = (quiet) => `<button type="button" class="btn${quiet ? ' btn-quiet' : ''} qz-next">Next question <i aria-hidden="true">→</i></button>`;
      qz.innerHTML = `
        <div class="qz-panel" role="group" aria-labelledby="sit-ask">
          <div class="qz-top">
            <p class="qz-count">Question ${cur + 1} of ${qs.length}${q.multi ? ' · choose every one that applies' : ''}</p>
            <p class="qz-prog" aria-hidden="true">${qs.map((x, i) => `<i${i <= cur ? ' class="is-done"' : ''}></i>`).join('')}</p>
          </div>
          <div class="qz-body">
            <div class="sit-pic">${slotHtml(q.picture, q.alt || q.ask)}<p class="sp-words"></p></div>
            <div class="qz-main">
              <h3 class="qz-ask" id="sit-ask" tabindex="-1">${esc(q.ask)}</h3>
              <div class="qz-chips" role="${q.multi ? 'group' : 'radiogroup'}" aria-labelledby="sit-ask">
                ${q.choices.map((c, i) => `<button type="button" class="chip" role="${q.multi ? 'checkbox' : 'radio'}" data-id="${esc(c.id)}" data-i="${i}"><i aria-hidden="true"></i>${esc(c.label)}</button>`).join('')}
              </div>
              ${q.hint ? `<p class="qz-hint">${rich(q.hint, lesson)}</p>` : ''}
              <p class="qz-note"></p>
              <p class="qz-change" aria-live="polite"></p>
              <div class="qz-nav">
                <button type="button" class="btn btn-quiet qz-back"${cur || el.querySelector('.sit-start') ? '' : ' disabled'}><i aria-hidden="true">←</i> Back</button>
                <span class="qz-go">${seen ? `${last ? '' : toNext(true)}${toYours}` : last ? toYours : toNext(false)}</span>
              </div>
            </div>
          </div>
        </div>`;
      const hint = qz.querySelector('.qz-hint');
      if (hint) dress(hint);
      paintAnswer();
    }
    function paintAnswer() {
      if (step !== 'ask' || !qz.firstElementChild) return;
      const q = qs[cur];
      const sel = [].concat(S.answers.value[q.id]);
      for (const c of qz.querySelectorAll('.chip')) {
        const on = sel.includes(c.dataset.id);
        c.setAttribute('aria-checked', String(on));
        c.tabIndex = q.multi || on ? 0 : -1;
      }
      showNote(sel[sel.length - 1]);
      paintWords();
      paintChange();
    }
    function showNote(id) {
      const q = qs[cur];
      const c = choiceOf(q, id) || choiceOf(q, [].concat(S.answers.value[q.id])[0]);
      const note = qz.querySelector('.qz-note');
      note.innerHTML = `<b>${esc(c.label)}.</b> ${plainText(c.note || '', lesson)}${c.rows ? rich(`{{${c.rows.join(',')}}}`, lesson) : ''}`;
      dress(note);
    }
    qz.addEventListener('click', (e) => {
      const t = e.target.closest('button');
      if (!t) return;
      if (t.classList.contains('chip')) S.answers.press(qs[cur].id, t.dataset.id);
      else if (t.classList.contains('qz-back')) {
        if (cur) go('ask', { q: cur - 1 });
        else if (el.querySelector('.sit-start')) go('start');
      } else if (t.classList.contains('qz-next')) go('ask', { q: cur + 1 });
      else if (t.classList.contains('qz-done')) go('yours');
    });
    qz.addEventListener('keydown', (e) => {
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      const t = e.target;
      if (!step || !t.classList.contains('chip')) return;
      e.preventDefault();
      const q = qs[cur];
      const id = q.choices[(Number(t.dataset.i) + step + q.choices.length) % q.choices.length].id;
      // a group of radio buttons: moving to a choice picks it. Checkboxes only move.
      if (!q.multi) S.answers.press(q.id, id);
      qz.querySelector(`.chip[data-id="${id}"]`).focus();
      if (q.multi) showNote(id);
    });
    // A pointer resting on a chip must not take the note back while the keys are in use.
    let keyed = 0;
    qz.addEventListener('keydown', () => (keyed = performance.now()), true);
    qz.addEventListener('pointerover', (e) => {
      const t = e.target.closest('.chip');
      if (t && e.pointerType === 'mouse' && performance.now() - keyed > 600) showNote(t.dataset.id);
    });
    qz.addEventListener('pointerout', (e) => {
      const t = e.target.closest('.chip');
      if (t && e.pointerType === 'mouse') showNote([].concat(S.answers.value[qs[cur].id]).slice(-1)[0]);
    });
    qz.addEventListener('focusin', (e) => {
      const t = e.target.closest('.chip');
      if (t) showNote(t.dataset.id);
    });

    // Under the picture, one quiet line: the layers the question concerns, those that another
    // answer to it would draw differently, the other answers as they stand. The ones the last
    // answer changed are inked.
    function concerns(q) {
      const a = S.answers.value;
      const out = new Set();
      const now = [].concat(a[q.id]);
      for (const c of q.choices) {
        let v = c.id;
        if (q.multi) {
          v = c.exclusive ? [c.id] : now.includes(c.id) ? now.filter((x) => x !== c.id) : [...now.filter((x) => !choiceOf(q, x)?.exclusive), c.id];
          if (!v.length || JSON.stringify(v) === JSON.stringify(now)) continue;
        } else if (c.id === a[q.id]) continue;
        for (const l of diff(S.res, resolve(file, { ...a, [q.id]: v }), layerIds).layers) out.add(l);
      }
      return out;
    }
    function paintWords() {
      const q = qs[cur];
      const lays = concerns(q);
      const last = S.answers.last;
      const inked = S.change && last && last.q === q.id ? S.change.layers : new Set();
      const mine = parts.filter((p) => lays.has(p.id));
      qz.querySelector('.sp-words').innerHTML = `<span class="sp-h">The ${esc(lesson.partWord)}s it concerns</span> ${
        mine.length
          ? mine.map((p) => `<span class="sp-lay${inked.has(p.id) ? ' is-changed' : ''}" data-part="${esc(p.id)}">${lb(p.n)}<span class="sp-name">${esc(p.name)}</span>${inked.has(p.id) ? '<span class="sr">, changed by your last answer</span>' : ''}</span>`).join(' ')
          : `<span class="sp-none">None is drawn differently for these answers. Your plan shows what it changes.</span>`
      }`;
    }

    // What the last answer changed in the plan, in one short line from the change list.
    function paintChange() {
      const box = qz.querySelector('.qz-change');
      const last = S.answers.last;
      const list = last && last.q === qs[cur].id ? changeList(3) : null;
      box.innerHTML = list ? (list.lines.length ? `<span class="qz-change-h">Your plan now:</span> ${list.lines.slice(0, 3).join('<span class="qz-sep" aria-hidden="true"> · </span>')}${list.lines.length > 3 ? ` <span class="ch-more">and ${list.lines.length - 3} more</span>` : ''}` : '<span class="ch-none">Nothing moved in the picture. Your plan is what changed.</span>') : '';
    }

    /* ---------------------------------------------------------- step 3: your system */
    function paintSum() {
      sumList.innerHTML = qs.map((x, i) => `<button type="button" class="sit-sum-a" data-i="${i}" aria-label="Question ${i + 1}: ${esc(x.ask)} Your answer: ${esc(answerLabel(x))}. Change it"><i aria-hidden="true">${i + 1}</i><b>${esc(answerLabel(x))}</b></button>`).join('');
    }
    sumList.addEventListener('click', (e) => {
      const b = e.target.closest('.sit-sum-a');
      if (b) go('ask', { q: Number(b.dataset.i) });
    });

    el.querySelector('.q-copy').addEventListener('click', async (ev) => {
      const b = ev.currentTarget;
      const link = S.answers.link();
      try {
        await navigator.clipboard.writeText(link);
        b.textContent = 'Link copied';
      } catch {
        b.textContent = 'Copy it from the address bar';
      }
      setTimeout(() => (b.textContent = 'Copy a link to this setup'), 2400);
    });
    el.querySelector('.q-reset').addEventListener('click', () => {
      seen = false;
      S.answers.reset();
      go(el.querySelector('.sit-start') ? 'start' : 'ask', { q: 0 });
    });

    const tour = sit.start ? sit.start.path : null;
    const plan = createPlan(el.querySelector('.sit-plan'), { numberOf, tour, onPick: (sel, pinIt) => pick(sel, pinIt) });

    /* ---------------------------------------------------------- the plan, fitted to its place */
    // On a wide screen the whole plan is shown at once, with no scroll of its own: it is drawn at
    // the width that lets it be largest (never under the grid's minimum, src/planmap.js) and then
    // scaled, like a picture, into its place. Only the place's size and the plan's own content
    // decide the fit; what the reading says never does. It is never scaled below FLOOR, so a box's
    // 14px words never look smaller than about 10px: where the detail makes the plan too tall for
    // that, it scrolls in its place instead. Below 1100 px the plan is in the page.
    const stage = el.querySelector('.sit-stage');
    const planEl = el.querySelector('.sit-plan');
    const wide = matchMedia('(min-width: 1100px)');
    const FLOOR = 0.7;
    const setFit = (width = '', transform = '', marginRight = '', marginBottom = '') => Object.assign(planEl.style, { width, transform, marginRight, marginBottom });
    function fitPlan() {
      if (!wide.matches) return setFit();
      const W = stage.clientWidth;
      const H = stage.clientHeight;
      if (W < 60 || H < 60) return;
      const tall = (L) => {
        planEl.style.width = `${L}px`;
        return planEl.offsetHeight || 1;
      };
      const scaleAt = (L) => Math.min(1, W / L, H / tall(L));
      // A wider drawing is shorter. Where the height decides, look for the width at which the
      // width and the height decide together: there the plan is largest.
      let lo = Math.max(W, GRID_MIN);
      let hi = lo;
      if (H / tall(lo) < W / lo) {
        hi = Math.max(lo * 2.5, 1300);
        for (let i = 0; i < 10; i++) {
          const mid = (lo + hi) / 2;
          if (W / mid > H / tall(mid)) lo = mid;
          else hi = mid;
        }
      }
      let { L, s } = [Math.floor(lo), Math.ceil(hi)].map((x) => ({ L: x, s: scaleAt(x) })).sort((a, b) => b.s - a.s)[0];
      if (s < FLOOR) {
        s = FLOOR;
        L = Math.max(GRID_MIN, Math.floor(W / FLOOR));
      }
      const h = tall(L);
      // the plan takes up the room it is seen to take, so its place scrolls only when it is taller
      if (s >= 1) setFit(`${L}px`);
      else setFit(`${L}px`, `scale(${s.toFixed(4)})`, `${(-L * (1 - s)).toFixed(1)}px`, `${(-h * (1 - s)).toFixed(1)}px`);
    }
    let fitting = 0;
    const fitSoon = () => {
      cancelAnimationFrame(fitting);
      fitting = requestAnimationFrame(fitPlan);
    };
    // the place changes size with the window and the tour's bar; the plan with its content
    new ResizeObserver(fitSoon).observe(stage);
    new ResizeObserver(fitSoon).observe(planEl);
    wide.addEventListener('change', fitSoon);

    /* ---------------------------------------------------------- the tour of the plan */
    // "Take the tour" lights one box at a time in reading order, with one plain line about it;
    // Next and Back (or the arrow keys) move along, Esc or "End the tour" stops it. The stops are
    // those drawn for these answers (src/planmap.js), so the count follows the answers.
    const tourEl = el.querySelector('.sit-tour');
    let tourAt = -1;
    function showTour(k, { focus = null, move = true } = {}) {
      if (!tourEl) return;
      const all = plan.stops;
      tourAt = k < 0 || !all.length ? -1 : Math.max(0, Math.min(all.length - 1, k));
      const lit = plan.tour(tourAt);
      tourEl.classList.toggle('is-on', !!lit);
      tourEl.querySelector('.tour-off').hidden = !!lit;
      tourEl.querySelector('.tour-on').hidden = !lit;
      if (lit) {
        tourEl.querySelector('.tour-cap').innerHTML = `<b>${lit.n} of ${all.length}:</b> ${esc(lit.say)}`;
        tourEl.querySelector('.tour-back').disabled = tourAt === 0;
        const last = tourAt === all.length - 1;
        tourEl.querySelector('.tour-next').innerHTML = last ? 'Done <i aria-hidden="true">✓</i>' : 'Next <i aria-hidden="true">→</i>';
        if (move) reveal(el.querySelector(`.sit-plan .pn[data-node="${lit.id}"]`));
      }
      if (focus) tourEl.querySelector(focus)?.focus({ preventScroll: true });
    }
    // Bring the lit box into view: on a narrow screen in the page, between the header and the
    // tour's bar. On a wide screen step 3 is one screen (the answers, the plan and the reading
    // beside it): when the lit box is not wholly in the window, that screen is brought in, its top
    // just under the header, so the box and the reading are in view together; then, inside the
    // plan's place, the box is brought in if the detail has made the plan scroll there.
    function reveal(box) {
      if (!box) return;
      if (wide.matches) {
        const top = document.querySelector('.bar')?.getBoundingClientRect().bottom || 0;
        const b0 = box.getBoundingClientRect();
        if (b0.top < top + 4 || b0.bottom > innerHeight - 4) {
          const by = el.querySelector('.sit-screen').getBoundingClientRect().top - top - 14;
          if (Math.abs(by) > 2) window.scrollBy({ top: by, behavior: smooth() });
        }
        // (in its place, which scrolls only when the detail has made the plan too tall to fit)
        const f = stage.getBoundingClientRect();
        const b = box.getBoundingClientRect();
        if (stage.scrollHeight > stage.clientHeight + 1 && (b.top < f.top + 8 || b.bottom > f.bottom - 8)) stage.scrollBy({ top: b.top - f.top - 24, behavior: smooth() });
        return;
      }
      const b = box.getBoundingClientRect();
      const dock = tourEl.getBoundingClientRect();
      const top = document.querySelector('.bar')?.getBoundingClientRect().bottom || 0;
      if (b.top < top + 8 || b.bottom > dock.top - 8) window.scrollBy({ top: b.top - (top + dock.top) / 2 + b.height / 2, behavior: smooth() });
    }
    if (tourEl) {
      tourEl.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.classList.contains('tour-go')) showTour(0, { focus: '.tour-next' });
        else if (b.classList.contains('tour-next')) {
          if (tourAt >= plan.stops.length - 1) showTour(-1, { focus: '.tour-go' });
          else showTour(tourAt + 1, { focus: tourAt + 1 >= plan.stops.length - 1 ? '.tour-next' : null });
        } else if (b.classList.contains('tour-back')) showTour(tourAt - 1, { focus: tourAt - 1 <= 0 ? '.tour-next' : null });
        else if (b.classList.contains('tour-end')) showTour(-1, { focus: '.tour-go' });
      });
      tourEl.addEventListener('keydown', (e) => {
        if (tourAt < 0 || e.altKey || e.ctrlKey || e.metaKey) return;
        if (e.key === 'ArrowRight') showTour(tourAt + 1);
        else if (e.key === 'ArrowLeft') showTour(tourAt - 1, { focus: tourAt - 1 <= 0 ? '.tour-next' : null });
        else if (e.key === 'Escape') showTour(-1, { focus: '.tour-go' });
        else return;
        e.preventDefault();
        e.stopPropagation();
      });
    }

    // A hover that ends waits a moment before the reading goes back to rest, so the pointer can
    // cross the gap between two boxes without the resting text flashing up in between.
    const LET_GO = 120;
    let letGo = 0;
    function pick(sel, pinIt) {
      const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
      clearTimeout(letGo);
      // a tap focuses before it clicks: the click decides, and the focus is not left behind as a hover
      if (pinIt) {
        pin = sel && same(pin, sel) ? null : sel;
        hover = null;
      } else if (!sel) {
        if (hover) letGo = setTimeout(() => ((hover = null), showPick()), LET_GO);
        return;
      } else if (same(hover, sel)) return; // back on the same thing within the moment: nothing to redraw
      else hover = sel;
      showPick();
    }
    document.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape' && pin) {
        pin = null;
        showPick();
      }
    });

    function showPick() {
      const sel = hover || pin;
      const node = sel && sel.node ? S.res.nodes.get(sel.node) : null;
      const layer = sel ? sel.layer || (node && node.layer) || null : null;
      plan.mark(sel && sel.node && layer ? { layer } : sel);
      read.innerHTML = readHtml(sel);
      read.classList.toggle('is-pinned', !!pin && !hover);
      read.classList.toggle('has-change', !!read.querySelector('.rd-change'));
      dress(read);
      // on a narrow screen the reading sits under the tile that was tapped
      if (plan.mode === 'nested') {
        const tile = pin && pin.node ? el.querySelector(`.sit-plan [data-node="${pin.node}"]`) : null;
        if (tile && tile.classList.contains('nt')) tile.after(read);
        else if (tile) tile.parentElement.querySelector('.nz-in').prepend(read);
        else fig.appendChild(read);
      }
    }

    const t = (s) => rich(s, lesson);
    const mark = (rows, kind) => (rows && rows.length ? rich(`{{${[].concat(rows).join(',')}}}`, lesson, kind ? { kind } : {}) : '');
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
        const not = notStopOf(p);
        const mine = st.nodes.map((n) => `${esc(n.name)}${n.sub ? ` <code class="d2">${esc(n.sub)}</code>` : ''}${n.gap ? gapTag + mark(n.gap, 'gap') : ''}`).join('<span class="rd-and"> and </span>');
        return `<p class="rd-kicker">${lb(p.n)}${esc(cap(lesson.partWord))} ${p.n} of ${parts.length} · ${esc(p.name)}${st.empty ? '<span class="rd-state">nothing in it for these answers</span>' : st.differs ? '<span class="rd-state">built differently for these answers</span>' : ''}</p>
          ${mine ? `<p class="rd-title">${mine}${mark([...new Set(st.nodes.flatMap((n) => n.rows || []))])}</p>` : ''}
          <div class="two two--tight">
            <div class="two-cell two-yes"><h4>Stops</h4><p>${t(p.stops)}</p></div>
            ${not ? `<div class="two-cell two-no"><h4>${esc(not.label)}</h4><p>${t(not.value)}</p></div>` : ''}
          </div>`;
      }
      if (!node) return restHtml();
      const lines = res.edges.filter((e) => e.from === node.id || e.to === node.id);
      const plainSub = node.kind === 'box' && !node.layer && !node.ours;
      return `<p class="rd-kicker">${node.kind === 'zone' ? 'A place in the picture' : 'In the picture'}${node.ours ? oursTag('our addition') : ''}${node.gap ? gapTag : ''}</p>
        <p class="rd-title">${esc(node.name)}${node.sub ? `<span class="rd-sub${plainSub ? ' rd-sub--plain' : ' d2'}">${esc(node.sub)}</span>` : ''}${mark(node.rows)}${node.gap ? mark(node.gap, 'gap') : ''}</p>
        ${lines.length ? `<ul class="rd-lines">${lines.map((e) => {
          const out = e.from === node.id;
          const other = res.nodes.get(out ? e.to : e.from);
          return `<li><span class="rd-dir">${out ? 'to' : 'from'} ${esc(shortName(other.name))}</span>${esc(e.label)}${mark(e.rows)}</li>`;
        }).join('')}</ul>` : ''}`;
    }

    // Nothing is picked: say why the picture last changed, in the words of the rule that changed it.
    function restHtml() {
      const c = S.change;
      const fresh = c ? c.rulesNew.filter((r) => r.say && !(r.set && r.set.verdict)) : [];
      const list = changeList();
      // beside the reason: what the answer changed, in concept B's list
      const side = list ? `<div class="rd-change"><p class="ch-what">${list.what}</p>${list.body}</div>` : '';
      if (!c || (!c.any && !fresh.length)) {
        if (side) return `<div class="rd-why"><p class="rd-kicker">Why it changed</p><p class="rd-text">This answer changes no rule that draws the picture. <a href="${planHref()}">Your plan</a> lists every rule that applies now.</p></div>${side}`;
        return `<p class="rd-kicker">How to read it</p>
          <p class="rd-text">Point at, tab to or tap a ${esc(lesson.partWord)}, a box or a line to read what it is and what it does not stop.</p>`;
      }
      const lead = fresh.find((r) => r.set && r.set.variant) || fresh[0];
      if (!lead) {
        return `<div class="rd-why"><p class="rd-kicker">Why it changed</p><p class="rd-text">The picture moved because rules that applied before no longer do. <a href="${planHref()}">Your plan</a> lists every rule that applies now.</p></div>${side}`;
      }
      const more = fresh.length - 1;
      return `<div class="rd-why"><p class="rd-kicker">Why it changed${lead.ours ? oursTag() : ''}${lead.gap ? gapTag : ''}</p>
        <p class="rd-text">${plainText(lead.say, lesson)}${mark(lead.rows)}${lead.gap ? mark(lead.gap, 'gap') : ''}</p>
        <p class="rd-more"><a href="${planHref()}">${more > 0 ? `${cap(numberWord(more))} more ${more === 1 ? 'reason' : 'reasons'}, and the checklist, are in your plan` : 'The checklist is in your plan'}</a></p></div>${side}`;
    }

    // The last answer and what it changed: { what, body, lines } or null before any answer.
    function changeList(max = 5) {
      const c = S.change;
      const last = S.answers.last;
      if (!c || !last) return null;
      const q = qs.find((x) => x.id === last.q);
      const label = choiceOf(q, last.choice).label;
      const what = last.removed ? `You took away <b>${esc(label)}</b>${last.fellTo ? `, which leaves <b>${esc(choiceOf(q, last.fellTo).label)}</b>` : ''}.` : `You chose <b>${esc(label)}</b>.`;
      // a new technical name is news only to a reader who asked for the detail
      const lines = c.items.filter((it) => it.type !== 'rebuilt' || depth.on).map((it) => changeLine(it, S.res, S.prev)).filter(Boolean);
      const body = lines.length
        ? `<ul class="ch-list">${lines.slice(0, max).map((l) => `<li>${l}</li>`).join('')}${lines.length > max ? `<li class="ch-more">and ${lines.length - max} more, in your plan</li>` : ''}</ul>`
        : '<p class="ch-none">Nothing moved in the picture. Your plan is what changed.</p>';
      return { what, body, lines };
    }

    // The plan is drawn only while it can be seen; going to step 3 draws it for the answers then.
    function paintPlan() {
      if (step !== 'yours') return;
      const res = S.res;
      fig.appendChild(read); // the plan is redrawn from nothing: keep the reading out of its way
      fitPlan(); // (on a wide screen: drawn at least as wide as the grid needs, never as nested tiles)
      plan.update({ res, change: S.change, detail: depth.on, columns: file.topology.columns });
      fitPlan();
      if (tourAt >= 0) showTour(tourAt, { move: false }); // the answers may add or take away a stop
      fig.dataset.ways = String(requestPath(res).size);
    }
    S.subscribe(() => {
      clearTimeout(letGo);
      pin = null;
      hover = null;
      paintSum();
      paintPlan();
      paintAnswer();
      showPick();
    });
    depth.subscribe(() => {
      paintPlan();
      paintAnswer();
      showPick();
    });
    paintSum();
    if (fromLink) go('yours', { scroll: false });
    else if (step === 'ask') go('ask', { q: 0, scroll: false });
    showPick();
  },
};
