// Mnemonic: the phrase, then one card per word. Each card has a picture that links the word to
// what its part does. "Test me" hides what each word stands for until the card is pressed.
//
// Two things a lesson can add:
//   mnemonic.scene  one moving picture for the whole phrase (src/scene.js), in place of a
//                   picture per card
//   mnemonic.jobs   a second phrase, word for word beside the first. The first holds the names;
//                   the second holds what each part does. { phrase, label, how, words: [{ word,
//                   verb, story }] }
//
// And one the section can ask for:
//   "order": "column"  the cards' pictures carry the order, so the cards stand in a plain grid
//                   (no staircase), and a slim column beside the phrase lists the words and their
//                   parts in order, floor up for a stack. Pointing at a line of the column reads
//                   that word, as pointing at its card does; pressing it moves to the card.

import { esc, h, pad2, rich } from '../markup.js';
import { pictureHtml } from '../pictures.js';
import { cap } from '../figure.js';
import { createScene, hasScene } from '../scene.js';
import { pointerMoved } from '../pointer.js';

const lead = (word) => `<b>${esc(word[0])}</b>${esc(word.slice(1))}`;

export default {
  type: 'mnemonic',
  label: () => 'Mnemonic',
  render(section, { lesson, partById }) {
    const mn = lesson.mnemonic;
    const last = mn.words.length - 1;
    const withScene = hasScene(lesson);
    const jobs = mn.jobs && Array.isArray(mn.jobs.words) && mn.jobs.words.length === mn.words.length ? mn.jobs : null;
    const column = section.order === 'column';
    const el = h(`<div class="mn mn-${lesson.shape}${withScene ? ' mn-has-scene' : ''}${jobs ? ' mn-has-jobs' : ''}${column ? ' mn-ordered' : ''}">
      <div class="mn-phrases">
        <div class="mn-ph">
          ${jobs ? `<p class="mn-ph-label">The names</p>` : ''}
          <p class="mn-phrase" aria-label="${esc(mn.phrase)}">
            ${mn.words.map((w, i) => `<span class="mn-w" data-i="${i}" style="--i:${i}">${lead(w.word)}</span>`).join(' ')}
          </p>
        </div>
        ${
          jobs
            ? `<div class="mn-ph mn-ph-jobs">
          <p class="mn-ph-label">${esc(jobs.label || 'What each one does')}</p>
          <p class="mn-phrase" aria-label="${esc(jobs.phrase)}">
            ${jobs.words.map((j, i) => `<span class="mn-w mn-j" data-i="${i}" style="--i:${i}">${lead(j.word)}</span>`).join(' ')}
          </p>
        </div>`
            : ''
        }
      </div>
      <div class="mn-bar">
        <p class="mn-how">${esc(mn.how)} ${esc(mn.direction)}${jobs && jobs.how ? ` ${esc(jobs.how)}` : ''}</p>
        <button type="button" class="btn btn-quiet mn-test" aria-pressed="false">Test me: hide the ${esc(lesson.partWord)}s</button>
      </div>
      ${
        column
          ? `<div class="mn-order" aria-hidden="true">
        <p class="mn-order-h">${lesson.shape === 'stack' ? `In order, ${esc(lesson.partWord)} 1 at the bottom` : 'In order'}</p>
        <ol class="mn-order-list">
          ${mn.words
            .map((w, i) => {
              const part = partById.get(w.part);
              return `<li class="mo" data-i="${i}"><span class="mo-n">${pad2(part.n)}</span><span class="mo-w">${lead(w.word)}</span><span class="mo-p">${esc(part.name)}</span></li>`;
            })
            .join('')}
        </ol>
      </div>`
          : ''
      }
      <ol class="mn-cards" style="--count:${mn.words.length}">
        ${mn.words
          .map((w, i) => {
            const part = partById.get(w.part);
            const job = jobs ? jobs.words[i] : null;
            // With a scene the picture link is told in the scene's caption, so the card's last
            // line is free for the job's own sentence.
            const line = job && withScene ? job.story : w.why;
            const says = `${w.word} stands for ${part.name}, ${lesson.partWord} ${part.n}. ${job ? `${job.word} stands for ${job.verb}. ${job.story}` : w.scene}`;
            return `<li class="mn-item" style="--i:${i};--t:${last ? (i / last).toFixed(3) : 0}">
              <button type="button" class="mn-card" data-part="${esc(w.part)}" aria-label="${esc(says)}">
                ${withScene ? '' : `<span class="mn-pic">${pictureHtml(w, lesson)}</span>`}
                <span class="mn-body">
                  <span class="mn-word">${lead(w.word)}</span>
                  <span class="mn-for">
                    <span class="mn-n">${pad2(part.n)}</span>
                    <span class="mn-part">${esc(part.name)}</span>
                  </span>
                  ${job ? `<span class="mn-job"><span class="mn-job-cue">${lead(job.word)}</span><span class="mn-job-to" aria-hidden="true">→</span><span class="mn-job-verb">${lead(job.verb)}</span></span>` : ''}
                  <span class="mn-why">${rich(line, lesson, { inButton: true })}</span>
                  <span class="mn-ask" aria-hidden="true">Which ${esc(lesson.partWord)}? Press to check</span>
                </span>
              </button>
            </li>`;
          })
          .join('')}
      </ol>
      ${column ? '' : `<p class="mn-axis" aria-hidden="true">
        <span>${esc(cap(lesson.partWord))} ${pad2(1)}</span>
        <span class="rule"></span>
        <span class="hand">${lesson.shape === 'stack' ? 'climb it, one word a step' : 'one word a runner, in order'}</span>
        <span>${esc(cap(lesson.partWord))} ${pad2(mn.words.length)}</span>
      </p>`}
    </div>`);

    const test = el.querySelector('.mn-test');
    test.addEventListener('click', () => {
      const on = test.getAttribute('aria-pressed') !== 'true';
      test.setAttribute('aria-pressed', String(on));
      test.textContent = on ? `Show the ${lesson.partWord}s again` : `Test me: hide the ${lesson.partWord}s`;
      el.classList.toggle('is-testing', on);
      el.querySelectorAll('.mn-card').forEach((c) => c.classList.remove('is-revealed'));
    });
    el.addEventListener('click', (e) => {
      const card = e.target.closest('.mn-card');
      if (card && el.classList.contains('is-testing')) card.classList.toggle('is-revealed');
    });

    // Reading focus: the word under the pointer or the keyboard is at full strength, in both
    // phrases, on its card and in the scene. The others step back until the reader moves away.
    const items = [...el.querySelectorAll('.mn-item')];
    const wordsEl = [...el.querySelectorAll('.mn-w')];
    const orderEl = [...el.querySelectorAll('.mo')];
    let scene = null;
    const read = (i) => {
      el.classList.toggle('has-read', i >= 0);
      items.forEach((it, j) => it.classList.toggle('is-read', j === i));
      wordsEl.forEach((w) => w.classList.toggle('is-read', Number(w.dataset.i) === i));
      orderEl.forEach((o) => o.classList.toggle('is-read', Number(o.dataset.i) === i));
      if (scene) scene.read(i);
    };
    const phrases = el.querySelector('.mn-phrases');
    if (withScene) {
      // The scene, the phrases and the cards share one focus: point at any of them.
      scene = createScene(lesson, partById, { onRead: read, above: phrases });
      phrases.after(scene.el);
      phrases.addEventListener('pointerover', (e) => {
        const w = e.target.closest('.mn-w');
        if (e.pointerType === 'mouse' && pointerMoved(e) && w) {
          scene.stop();
          read(Number(w.dataset.i));
        }
      });
      phrases.addEventListener('pointerleave', (e) => {
        if (e.pointerType === 'mouse' && pointerMoved(e)) read(-1);
      });
    }
    const list = el.querySelector('.mn-cards');
    const indexOf = (target) => items.indexOf(target.closest('.mn-item'));
    list.addEventListener('pointerover', (e) => {
      // pointerMoved: a card that scrolls under a still pointer is not chosen (src/pointer.js).
      if (e.pointerType === 'mouse' && pointerMoved(e) && e.target.closest('.mn-card')) {
        if (scene) scene.stop();
        read(indexOf(e.target));
      }
    });
    list.addEventListener('pointerleave', (e) => {
      if (pointerMoved(e)) read(indexOf(document.activeElement || list));
    });
    list.addEventListener('focusin', (e) => read(indexOf(e.target)));
    list.addEventListener('focusout', (e) => {
      if (!list.contains(e.relatedTarget)) read(-1);
    });
    // The column: the same focus as the cards. A press moves the keyboard focus to the card, so
    // the word stays chosen until the reader moves on.
    const order = el.querySelector('.mn-order-list');
    if (order) {
      order.addEventListener('pointerover', (e) => {
        const o = e.target.closest('.mo');
        if (o && e.pointerType === 'mouse' && pointerMoved(e)) read(Number(o.dataset.i));
      });
      order.addEventListener('pointerleave', (e) => {
        if (pointerMoved(e)) read(indexOf(document.activeElement || list));
      });
      order.addEventListener('click', (e) => {
        const o = e.target.closest('.mo');
        if (!o) return;
        const card = items[Number(o.dataset.i)].querySelector('.mn-card');
        card.focus({ preventScroll: true });
        read(Number(o.dataset.i));
      });
    }
    return el;
  },
};
