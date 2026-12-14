// Hero: the title, the promise, and the hero object. The object is the topic's own shape, drawn
// from the lesson's parts by src/plates.js, so a new lesson gets a new hero with no extra work.

import { esc, h, rich, firstSentence } from '../markup.js';
import { createPlates } from '../plates.js';
import { figureChrome, numberWord } from '../figure.js';

export default {
  type: 'hero',
  ownsForMe: true,
  label: () => 'Start',
  render(section, { lesson, goNext }) {
    const m = lesson.meta;
    const n = lesson.parts.length;
    // A leading "The" is set light, so the name itself carries the weight.
    const title = /^The\s/.test(m.title) ? `<em>The</em> ${esc(m.title.slice(4))}` : esc(m.title);
    // Long titles are set smaller, so the title never pushes the rest of the hero off the screen.
    const fit = m.title.length <= 14 ? 1 : m.title.length <= 24 ? 0.76 : 0.6;
    // The questions that test the reader. A warm-up (a prediction before the lesson) is not counted.
    const asked = lesson.sections.filter((s) => s.type === 'recall' && !s.warmup).reduce((n, s) => n + s.questions.length, 0);
    // One limit, said on the first screen: the first sentence of what a chosen part does not stop.
    const limitPart = section.limit && lesson.parts.find((p) => p.id === section.limit.part);
    const limitFact = limitPart && limitPart.facts.find((f) => /not stop/i.test(f.label));
    const traveller = lesson.traveller || 'what travels';
    const el = h(`<div class="hero hero-${esc(lesson.shape)}">
      <div class="hero-txt">
        <div class="hero-top">
          <p class="kicker">${esc(m.kicker)}</p>
          <h1 id="s1-h" style="--fit:${fit}">${title}</h1>
          <p class="promise">${esc(m.promise)}</p>
          <div class="hero-go">
            <button type="button" class="hero-cta">Start the lesson
              <svg viewBox="0 0 18 18" aria-hidden="true"><path d="M9 2v13M3.5 9.5 9 15l5.5-5.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
            </button>
            <p class="hero-meta"><span>${m.minutes} min</span><span>${n} ${esc(lesson.partWord)}s</span>${asked ? `<span>${asked} questions</span>` : ''}</p>
          </div>
        </div>
        <div class="hero-keep">
          <p class="hero-keep-h">The ${numberWord(n)} words you will leave with</p>
          <p class="hero-phrase">${lesson.mnemonic.words.map((w) => `<span><b>${esc(w.word[0])}</b>${esc(w.word.slice(1))}</span>`).join(' ')}</p>
          ${limitFact ? `<p class="hero-keep-h hero-limit-h">${esc(section.limit.label || 'What it does not stop')}</p><p class="hero-limit">${rich(firstSentence(limitFact.value), lesson)}</p>` : ''}
          ${section.forMe ? `<p class="forme"><span class="forme-h">What this means for me</span> ${rich(section.forMe, lesson)}</p>` : ''}
        </div>
      </div>
      <figure class="fig hero-fig">
        ${figureChrome(1, lesson.shape === 'stack' ? 'Drawn apart' : 'In running order')}
        <div class="hero-object" data-mode="svg"></div>
        <figcaption><b>Fig. 1</b>The ${numberWord(n)} ${esc(lesson.partWord)}s${lesson.shape === 'stack' ? ', drawn apart' : ', first to last'}. <span class="key"></span>${esc(cap(traveller))}, ${lesson.shape === 'stack' ? 'passing through each one' : 'handed from each one to the next'}.</figcaption>
      </figure>
    </div>`);
    el.querySelector('.hero-cta').addEventListener('click', goNext);
    return el;
  },
  mount(wrap, section, { lesson }) {
    createPlates(wrap.querySelector('.hero-object'), lesson, { variant: 'hero' });
  },
};

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
