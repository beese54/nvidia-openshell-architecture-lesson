// Recall: one question on screen at a time. The reader has to choose before the page shows the
// answer and the reason. Nothing is stored; a reload starts again.

import { esc, h, rich } from '../markup.js';

export default {
  type: 'recall',
  label: () => 'Check',
  render(section, { lesson, goNext }) {
    const qs = section.questions;
    const el = h(`<div class="rc">
      <ol class="rc-dots" aria-label="Progress through ${qs.length} questions">
        ${qs.map((_, i) => `<li data-i="${i}"><span class="sr">Question ${i + 1}</span></li>`).join('')}
      </ol>
      <div class="rc-body"></div>
    </div>`);
    const body = el.querySelector('.rc-body');
    const dots = [...el.querySelectorAll('.rc-dots li')];
    let at = 0;
    let results = [];

    function ask(i) {
      at = i;
      const q = qs[i];
      dots.forEach((d, j) => d.classList.toggle('is-now', j === i));
      body.innerHTML = `
        <p class="rc-count">Question ${i + 1} of ${qs.length}</p>
        <h3 class="rc-q">${rich(q.q, lesson)}</h3>
        <div class="rc-choices" role="group" aria-label="Choices">
          ${q.choices.map((c, j) => `<button type="button" class="rc-choice" data-j="${j}"><span class="rc-key">${'ABCD'[j]}</span><span>${esc(c)}</span></button>`).join('')}
        </div>
        <div class="rc-reveal" hidden aria-live="polite"></div>`;
    }

    function answer(j) {
      const q = qs[at];
      if (results[at] !== undefined) return;
      const right = j === q.answer;
      results[at] = right;
      dots[at].classList.add(right ? 'is-right' : 'is-wrong');
      body.querySelectorAll('.rc-choice').forEach((b, k) => {
        b.disabled = true;
        if (k === q.answer) b.classList.add('is-answer');
        if (k === j && !right) b.classList.add('is-miss');
      });
      const reveal = body.querySelector('.rc-reveal');
      const isLast = at === qs.length - 1;
      reveal.innerHTML = `
        <p class="rc-verdict ${right ? 'is-right' : 'is-wrong'}">${right ? 'Yes.' : `Not quite. It is ${'ABCD'[q.answer]}.`}</p>
        <p class="rc-why">${rich(q.why, lesson)}</p>
        ${q.detail ? `<p class="rc-detail d2"><span class="tag">The detail</span>${rich(q.detail, lesson)}</p>` : ''}
        <button type="button" class="btn rc-next">${isLast ? 'See how you did' : 'Next question'}</button>`;
      reveal.hidden = false;
      reveal.querySelector('.rc-next').focus({ preventScroll: true });
    }

    function finish() {
      const score = results.filter(Boolean).length;
      const missed = qs.map((q, i) => (results[i] ? null : q)).filter(Boolean);
      dots.forEach((d) => d.classList.remove('is-now'));
      body.innerHTML = `
        <p class="rc-count">Finished</p>
        <h3 class="rc-q">${score} of ${qs.length} right${score === qs.length ? '. All of them.' : '.'}</h3>
        ${
          missed.length
            ? `<div class="rc-missed"><span class="tag">Look at these again</span><ul>${missed.map((q) => `<li>${rich(q.why, lesson)}</li>`).join('')}</ul></div>`
            : `<p class="rc-why">Come back tomorrow and try again without scrolling up first. That second try is what makes it stay.</p>`
        }
        <div class="rc-end">
          <button type="button" class="btn btn-quiet rc-again">Try again</button>
          <button type="button" class="btn rc-on">Carry on</button>
        </div>`;
    }

    el.addEventListener('click', (e) => {
      const choice = e.target.closest('.rc-choice');
      if (choice) return answer(Number(choice.dataset.j));
      if (e.target.closest('.rc-next')) return at === qs.length - 1 ? finish() : ask(at + 1);
      if (e.target.closest('.rc-again')) {
        results = [];
        dots.forEach((d) => d.classList.remove('is-right', 'is-wrong'));
        return ask(0);
      }
      if (e.target.closest('.rc-on')) goNext();
    });
    // A, B, C, D on the keyboard choose an answer while the question has focus.
    el.addEventListener('keydown', (e) => {
      const j = 'abcd'.indexOf(e.key.toLowerCase());
      if (j >= 0 && j < qs[at].choices.length && results[at] === undefined && !e.ctrlKey && !e.metaKey && !e.altKey) answer(j);
    });

    ask(0);
    return el;
  },
};
