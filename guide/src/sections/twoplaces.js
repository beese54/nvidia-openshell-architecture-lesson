// Two places: one value kept in two places, and a step-through that shows which place each
// command touches. It is the shape behind "I changed it and it went back": a setting in memory
// and its file on disk, a settings file and the file built from it, a working copy and a server.
//
// The first place is the one that lasts (what you edit). The second is the one in use (what the
// machine reads). The only link runs from the first to the second, and the read-out under the
// second place shows what you would see on screen.
//
// Each step names what it does with "act":
//   "a"        writes the first place only
//   "b"        writes the second place only
//   "copy"     copies the first place into the second
//   "both"     writes the first place and carries the change to the second in one go
//   "restart"  the second place is wiped, then filled again from the first
//   "none"     neither place changes

import { esc, h, pad2, rich } from '../markup.js';
import { figureChrome } from '../figure.js';
import { commandOf, tokensHtml, wireCopy } from './decoder.js';

const TOUCHES = { a: [true, false], b: [false, true], copy: [false, true], both: [true, true], restart: [false, true], none: [false, false] };
const USES = { a: [true, false], b: [false, true], copy: [true, true], both: [true, true], restart: [true, true], none: [true, true] };

const placeHtml = (p, i) => `<div class="tp-place tp-${i ? 'b' : 'a'} tp-look-${esc(p.look || 'paper')}">
    <p class="tp-kind"><b>${esc(p.name)}</b>${p.nick ? `<i>${esc(p.nick)}</i>` : ''}</p>
    <div class="tp-sheet">
      <code class="tp-where">${esc(p.where)}</code>
      <p class="tp-value"></p>
      <span class="tp-wipe" aria-hidden="true"></span>
    </div>
    <p class="tp-say"></p>
    <p class="tp-keeps">${esc(p.keeps)}</p>
  </div>`;

export default {
  type: 'twoPlaces',
  label: () => 'Two places',
  render(section, { lesson, index, goNext, reducedMotion }) {
    const steps = section.steps;
    const [pa, pb] = section.places;
    const el = h(`<div class="tp" tabindex="-1">
      <figure class="fig tp-fig">
        ${figureChrome(index + 1, section.subject || '')}
        <div class="tp-stage">
          ${placeHtml(pa, 0)}
          <div class="tp-link">
            <p class="tp-link-label">${rich(section.link, lesson)}</p>
            <div class="tp-line" aria-hidden="true"><svg class="tp-arrow" viewBox="0 0 200 24" preserveAspectRatio="none"><path d="M0 12H194"/><path class="tp-flow" d="M0 12H194"/></svg><span class="tp-head"></span></div>
            ${section.oneWay ? `<p class="tp-noback">${rich(section.oneWay, lesson)}</p>` : ''}
          </div>
          ${placeHtml(pb, 1)}
          <div class="tp-readout">
            <div class="tp-screen">
              <span class="tp-ro-label">${rich(section.readout, lesson)}</span>
              <b class="tp-shown"></b>
            </div>
            ${section.readoutNote ? `<p class="tp-ro-note">${rich(section.readoutNote, lesson)}</p>` : ''}
          </div>
        </div>
      </figure>
      <ol class="tp-steps" aria-label="All ${steps.length} steps">
        ${steps
          .map(
            (s, i) => `<li>
              <button type="button" class="tp-step" data-i="${i}">
                <span class="tp-i">${pad2(i + 1)}<span class="tp-flag" aria-hidden="true"></span></span>
                <span class="tp-t">${esc(s.title)}</span>
              </button>
            </li>`,
          )
          .join('')}
      </ol>
      <div class="tp-card">
        <div class="tp-say-it" aria-live="polite"></div>
        <div class="tp-type"></div>
        <div class="jr-controls tp-controls">
          <button type="button" class="btn btn-quiet tp-back"><i aria-hidden="true">←</i> Back</button>
          <button type="button" class="btn tp-next"></button>
          <span class="jr-keys" aria-hidden="true"><kbd>←</kbd><kbd>→</kbd> keys work too</span>
        </div>
      </div>
    </div>`);

    const places = [...el.querySelectorAll('.tp-place')];
    const link = el.querySelector('.tp-link');
    const readout = el.querySelector('.tp-readout');
    const sayIt = el.querySelector('.tp-say-it');
    const type = el.querySelector('.tp-type');
    const back = el.querySelector('.tp-back');
    const next = el.querySelector('.tp-next');
    const buttons = [...el.querySelectorAll('.tp-step')];
    let at = -1;

    // Restart a CSS animation on an element whose class is already set.
    const replay = (node, cls, on) => {
      node.classList.remove(cls);
      if (!on) return;
      void node.offsetWidth;
      node.classList.add(cls);
    };

    // Pressing Next changes the figure, the strip and the card together, so all three should be
    // in the window. If they are not, bring them in.
    function reveal() {
      const bar = document.querySelector('.bar');
      const top = (bar ? bar.getBoundingClientRect().bottom : 0) + 10;
      const r = el.getBoundingClientRect();
      if (r.top >= top - 1 && r.bottom <= innerHeight) return;
      // Too tall for this window: start it under the bar, which shows as much of it as can be shown.
      const fits = r.height <= innerHeight - top - 6;
      if (!fits && r.top < top) return;
      const y = fits && r.bottom > innerHeight ? Math.min(r.top - top, r.bottom - innerHeight + 10) : r.top - top;
      scrollBy({ top: y, behavior: reducedMotion.matches ? 'auto' : 'smooth' });
    }

    function go(i, byReader = true) {
      i = Math.max(0, Math.min(steps.length - 1, i));
      if (i !== at) show(i);
      // Measured after the step is drawn, because a step with more to type is taller.
      if (byReader) reveal();
    }

    function show(i) {
      const step = steps[i];
      // What changed is judged against the step before in the story, so a jump shows the same thing.
      const before = i > 0 ? steps[i - 1] : null;
      const act = TOUCHES[step.act] ? step.act : 'none';
      at = i;
      buttons.forEach((b, j) => {
        b.classList.toggle('is-done', j < i);
        b.classList.toggle('is-now', j === i);
        b.classList.toggle('is-next', j === i + 1);
        if (j === i) b.setAttribute('aria-current', 'step');
        else b.removeAttribute('aria-current');
        b.querySelector('.tp-flag').textContent = j === i ? 'Now' : j === i + 1 ? 'Next' : j < i ? '✓' : '';
      });
      places.forEach((node, k) => {
        const value = step.values[k];
        const empty = !value;
        const val = node.querySelector('.tp-value');
        val.textContent = empty ? section.places[k].emptyText || 'nothing here' : value;
        val.classList.toggle('is-empty', empty);
        node.querySelector('.tp-say').textContent = (step.says && step.says[k]) || '';
        node.classList.toggle('is-touched', TOUCHES[act][k]);
        node.classList.toggle('is-aside', !USES[act][k]);
        replay(node, 'is-wiped', act === 'restart' && k === 1);
        replay(val, 'is-new', TOUCHES[act][k] && act !== 'restart');
      });
      replay(link, 'is-live', act === 'copy' || act === 'both' || act === 'restart');
      el.querySelector('.tp-shown').textContent = step.shown;
      replay(readout, 'is-new', !!before && before.shown !== step.shown);
      el.dataset.act = act;
      el.dataset.step = String(i);
      sayIt.innerHTML = `
        <p class="jr-count">Step ${pad2(i + 1)} of ${pad2(steps.length)}</p>
        <h3 class="jr-title">${esc(step.title)}</h3>
        <p class="jr-text">${rich(step.text, lesson)}</p>`;
      type.innerHTML = step.tokens
        ? `<p class="tag">${step.reads ? 'The line, taken apart' : 'What you type'}</p><button type="button" class="btn btn-quiet dc-copy" data-cmd="${esc(commandOf(step.tokens))}">Copy</button>${tokensHtml(step.tokens, { reads: step.reads })}`
        : '<p class="tag">What you type</p><p class="tp-nothing">Nothing at this step. Just look at the two places.</p>';
      back.disabled = i === 0;
      const isLast = i === steps.length - 1;
      next.innerHTML = isLast ? 'Done. Carry on <i aria-hidden="true">↓</i>' : `<span>Next</span> ${esc(steps[i + 1].title)} <i aria-hidden="true">→</i>`;
    }

    el.addEventListener('click', (e) => {
      const b = e.target.closest('.tp-step');
      if (b) go(Number(b.dataset.i));
    });
    back.addEventListener('click', () => go(at - 1));
    next.addEventListener('click', () => {
      if (at === steps.length - 1) goNext();
      else go(at + 1);
    });
    el.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') go(at + 1);
      else if (e.key === 'ArrowLeft') go(at - 1);
      else return;
      e.preventDefault();
    });
    wireCopy(el);

    go(0, false);
    return el;
  },
};
