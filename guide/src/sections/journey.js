// Journey: follow one thing through the parts, one step at a time.
//
// Rules learned the hard way on an earlier project: every step is always visible, the current
// step and the next step are marked, and anything that looks pressable moves the reader on.
// The reader can press Next, press any step, or use the left and right arrow keys.

import { esc, h, pad2, rich } from '../markup.js';
import { createPlates } from '../plates.js';
import { cap, figureChrome } from '../figure.js';
import { isStoryboard, renderStoryboard, mountStoryboard } from '../storyboard.js';

// A journey with a fork is drawn as a storyboard of picture panels (src/storyboard.js).
export default {
  type: 'journey',
  label: () => 'Journey',
  render(section, ctx) {
    if (isStoryboard(section)) return renderStoryboard(section, ctx);
    const { lesson, index } = ctx;
    const steps = section.steps;
    return h(`<div class="jr jr-${esc(lesson.shape)}" tabindex="-1">
      <ol class="jr-steps" aria-label="All ${steps.length} steps">
        ${steps
          .map(
            (s, i) => `<li>
              <button type="button" class="jr-step" data-i="${i}">
                <span class="jr-i">${pad2(i + 1)}</span>
                <span class="jr-t">${esc(s.title)}</span>
                <span class="jr-flag" aria-hidden="true"></span>
              </button>
            </li>`,
          )
          .join('')}
      </ol>
      <figure class="fig jr-fig">
        ${figureChrome(index + 1, 'Where it is now')}
        <div class="jr-object"></div>
      </figure>
      <div class="jr-side">
        <div class="jr-card" aria-live="polite"></div>
        <div class="jr-controls">
          <button type="button" class="btn btn-quiet jr-back"><i aria-hidden="true">←</i> Back</button>
          <button type="button" class="btn jr-next"></button>
          <span class="jr-keys" aria-hidden="true"><kbd>←</kbd><kbd>→</kbd> keys work too</span>
        </div>
      </div>
    </div>`);
  },
  mount(wrap, section, ctx) {
    if (isStoryboard(section)) return mountStoryboard(wrap, section, ctx);
    const { lesson, partById, goNext } = ctx;
    const steps = section.steps;
    const el = wrap.querySelector('.jr');
    const plates = createPlates(el.querySelector('.jr-object'), lesson, { variant: 'journey' });
    const card = el.querySelector('.jr-card');
    const back = el.querySelector('.jr-back');
    const next = el.querySelector('.jr-next');
    const buttons = [...el.querySelectorAll('.jr-step')];
    let at = -1;

    function go(i) {
      i = Math.max(0, Math.min(steps.length - 1, i));
      // What is new is judged against the step before in the story, so a jump shows the same thing.
      const before = i > 0 ? steps[i - 1].envelope || [] : [];
      at = i;
      const step = steps[i];
      const part = step.part ? partById.get(step.part) : null;
      buttons.forEach((b, j) => {
        b.classList.toggle('is-done', j < i);
        b.classList.toggle('is-now', j === i);
        b.classList.toggle('is-next', j === i + 1);
        if (j === i) b.setAttribute('aria-current', 'step');
        else b.removeAttribute('aria-current');
        b.querySelector('.jr-flag').textContent = j === i ? 'Now' : j === i + 1 ? 'Next' : '';
      });
      if (part) plates.select(part.id, { silent: true });
      card.innerHTML = `
        <p class="jr-count">Step ${pad2(i + 1)} of ${pad2(steps.length)}${part ? ` · ${esc(cap(lesson.partWord))} ${pad2(part.n)} ${esc(part.name)}` : ''}</p>
        <h3 class="jr-title">${esc(step.title)}</h3>
        <p class="jr-text">${rich(step.text, lesson)}</p>
        ${step.detail ? `<p class="jr-detail d2"><span class="tag">The detail</span>${rich(step.detail, lesson)}</p>` : ''}
        ${step.envelope ? envelopeHtml(step.envelope, before) : ''}`;
      back.disabled = i === 0;
      const isLast = i === steps.length - 1;
      next.innerHTML = isLast ? 'Done. Carry on <i aria-hidden="true">↓</i>' : `<span>Next</span> ${esc(steps[i + 1].title)} <i aria-hidden="true">→</i>`;
      el.dataset.step = String(i);
    }

    el.addEventListener('click', (e) => {
      const b = e.target.closest('.jr-step');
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

    go(0);
  },
};

// The data as nested envelopes, outermost first. A wrapper that was not there on the step before
// is marked, so it can be drawn arriving.
function envelopeHtml(labels, before) {
  let html = '';
  for (let i = labels.length - 1; i >= 0; i--) {
    const core = i === labels.length - 1;
    const fresh = !before.includes(labels[i]);
    html = `<span class="env${core ? ' env-core' : ''}${fresh ? ' is-new' : ''}"><span class="env-label">${esc(labels[i])}</span>${html}</span>`;
  }
  return `<div class="jr-envelope"><span class="tag">What is travelling now</span><div class="env-wrap">${html}</div></div>`;
}
