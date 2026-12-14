// Explorer: the plates as a figure, with a typeset card for the part that is chosen. Hover, focus,
// tap or arrow keys choose a part. The card is never empty: part 1 is chosen on load.
//
// The card opens short: which part, its name, one sentence and its memory line. The rest (plain
// words, the analogy, examples, facts) opens on request, and stays open until it is closed.
// In a stack the card sits beside the figure. In a chain it sits under the chosen plate.

import { esc, h, pad2, rich } from '../markup.js';
import { createPlates } from '../plates.js';
import { pictureHtml } from '../pictures.js';
import { cap, figureChrome, numberWord } from '../figure.js';

export default {
  type: 'explorer',
  label: ({ lesson }) => cap(lesson.partWord) + 's',
  render(section, { lesson, index }) {
    const n = lesson.parts.length;
    return h(`<div class="ex ex-${esc(lesson.shape)}">
      <figure class="fig ex-fig">
        ${figureChrome(index + 1, `Pick a ${lesson.partWord}`)}
        <div class="ex-object"></div>
        ${lesson.shape === 'chain' ? '' : `<figcaption><b>Fig. ${index + 1}</b>The ${numberWord(n)} ${esc(lesson.partWord)}s. The one you choose is inked in.</figcaption>`}
      </figure>
      <article class="panel ex-panel" aria-live="polite"></article>
    </div>`);
  },
  mount(wrap, section, { lesson }) {
    const parts = lesson.parts;
    const panel = wrap.querySelector('.ex-panel');
    const box = wrap.querySelector('.ex');
    const object = wrap.querySelector('.ex-object');
    let more = false; // whether the reader has asked for the detail
    let anchor = null;

    // In a chain the card slides to stand under the chosen plate, joined to it by a line.
    function place() {
      if (!anchor || lesson.shape !== 'chain') return;
      const ax = anchor.x + object.getBoundingClientRect().left - box.getBoundingClientRect().left;
      const room = box.clientWidth - panel.offsetWidth;
      const left = Math.max(0, Math.min(room, ax - panel.offsetWidth / 2));
      box.style.setProperty('--card-x', left.toFixed(1) + 'px');
      box.style.setProperty('--link-x', (ax - left).toFixed(1) + 'px');
    }

    function fill(part, i) {
      const word = lesson.mnemonic.words[i];
      const prev = parts[i - 1];
      const next = parts[i + 1];
      // What a part stops and what it does not stop are set side by side, at the same size and
      // weight, so the second never reads as small print. They then leave the "More" list.
      const notFact = part.stops ? part.facts.find((f) => /not stop/i.test(f.label)) : null;
      const facts = part.facts.filter((f) => f !== notFact);
      panel.innerHTML = `
        <div class="p-meta">
          <span>${esc(cap(lesson.partWord))} <b>${part.n}</b> of ${parts.length}</span>
        </div>
        <span class="p-big" aria-hidden="true">${pad2(part.n)}</span>
        <h3 class="p-name ex-name sw">${esc(part.name)}</h3>
        <p class="p-one sw">${rich(part.short, lesson)}</p>
        ${
          word
            ? `<p class="p-word sw">
                <span class="p-word-pic">${pictureHtml(word, lesson)}</span>
                <span class="p-word-why">${rich(word.why, lesson)}</span>
              </p>`
            : ''
        }
        ${
          part.stops
            ? `<div class="two ex-two">
                <div class="two-cell two-yes"><h4>Stops</h4><p>${rich(part.stops, lesson)}</p></div>
                ${notFact ? `<div class="two-cell two-no"><h4>${esc(notFact.label)}</h4><p>${rich(notFact.value, lesson)}</p></div>` : ''}
              </div>`
            : ''
        }
        ${part.forMe ? `<p class="forme forme--item"><span class="forme-h">What this means for me</span> ${rich(part.forMe, lesson)}</p>` : ''}
        <div class="ex-foot">
          <button type="button" class="ex-more" aria-expanded="${more}" aria-controls="ex-detail">
            <span>${more ? 'Less' : `More about ${esc(part.name)}`}</span><i aria-hidden="true"></i>
          </button>
          <nav class="ex-nav" aria-label="Move between ${esc(lesson.partWord)}s">
            <button type="button" class="btn btn-quiet" data-go="${prev ? esc(prev.id) : ''}" ${prev ? '' : 'disabled'}><i aria-hidden="true">←</i> ${prev ? `${pad2(prev.n)} ${esc(prev.name)}` : `First ${esc(lesson.partWord)}`}</button>
            <button type="button" class="btn btn-quiet" data-go="${next ? esc(next.id) : ''}" ${next ? '' : 'disabled'}>${next ? `${pad2(next.n)} ${esc(next.name)}` : `Last ${esc(lesson.partWord)}`} <i aria-hidden="true">→</i></button>
          </nav>
        </div>
        <dl class="ex-detail" id="ex-detail" ${more ? '' : 'hidden'}>
          <div><dt>In plain words</dt><dd class="sw">${rich(part.plain, lesson)}</dd></div>
          <div><dt>${esc(lesson.analogy.title)}</dt><dd class="sw">${rich(part.analogy, lesson)}</dd></div>
          <div><dt>Examples</dt><dd class="p-ex sw">${part.examples.map((x) => `<span>${esc(x)}</span>`).join('')}</dd></div>
          ${facts.map((f) => `<div><dt>${esc(f.label)}</dt><dd class="sw">${rich(f.value, lesson)}</dd></div>`).join('')}
          ${part.detail ? `<div class="d2"><dt>The detail</dt><dd class="sw">${rich(part.detail, lesson)}</dd></div>` : ''}
        </dl>`;
      // Restart the small swap animation on the new content.
      panel.classList.remove('swap');
      void panel.offsetWidth;
      panel.classList.add('swap');
      place();
    }

    const plates = createPlates(object, lesson, {
      variant: 'explorer',
      onSelect: fill,
      onAnchor(a) {
        anchor = a;
        place();
      },
    });
    panel.addEventListener('click', (e) => {
      const go = e.target.closest('[data-go]');
      if (go && go.dataset.go) return plates.select(go.dataset.go);
      const btn = e.target.closest('.ex-more');
      if (!btn) return;
      more = !more;
      const name = panel.querySelector('.ex-name').textContent;
      btn.setAttribute('aria-expanded', String(more));
      btn.querySelector('span').textContent = more ? 'Less' : `More about ${name}`;
      panel.querySelector('.ex-detail').hidden = !more;
      place();
    });
    addEventListener('resize', place);
    plates.select(parts[0].id);
    // If the object did not report the first selection itself, fill the panel directly.
    if (!panel.firstElementChild) fill(parts[0], 0);
  },
};
