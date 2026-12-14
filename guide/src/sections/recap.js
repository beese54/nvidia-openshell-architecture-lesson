// Recap: the few lines worth keeping, a teach-back prompt, sources, and where to go next.

import { esc, h, pad2, rich } from '../markup.js';
import { createPlates } from '../plates.js';

export default {
  type: 'recap',
  label: () => 'Keep',
  render(section, { lesson, library, partById }) {
    const others = (library || []).filter((l) => l.id !== lesson.id);
    const sources = lesson.meta.sources || [];
    // The pocket card lists a stack top-down, to match the drawing beside it.
    const jobs = lesson.mnemonic.jobs ? lesson.mnemonic.jobs.words : null;
    const paired = lesson.mnemonic.words.map((w, i) => ({ ...w, verb: jobs ? jobs[i].verb : '' }));
    const words = lesson.shape === 'stack' ? [...paired].reverse() : paired;
    return h(`<div class="rp">
      <ol class="rp-points">
        ${section.points.map((p, i) => `<li style="--i:${i}"><span class="rp-n">${pad2(i + 1)}</span><p>${rich(p, lesson)}</p></li>`).join('')}
      </ol>
      <div class="rp-side">
        <figure class="rp-card">
          <span class="tag">The whole lesson on one card</span>
          <div class="rp-card-in">
            <div class="rp-mini" aria-hidden="true"></div>
            <ol class="rp-words">
              ${words
                .map((w) => {
                  const part = partById.get(w.part);
                  return `<li><span class="rp-w"><b>${esc(w.word[0])}</b>${esc(w.word.slice(1))}</span><span class="rp-p"><i>${pad2(part.n)}</i>${esc(part.name)}${w.verb ? `<em class="rp-v">${esc(w.verb.toLowerCase())}</em>` : ''}</span></li>`;
                })
                .join('')}
            </ol>
          </div>
        </figure>
        <div class="rp-teach">
          <span class="tag">Teach it back</span>
          <p>${rich(section.teachBack, lesson)}</p>
        </div>
      </div>
      <div class="rp-more">
        ${
          sources.length
            ? `<div class="rp-sources">
                <span class="tag">Where this comes from</span>
                <ul>${sources.map((s) => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.label)}</a></li>`).join('')}</ul>
              </div>`
            : ''
        }
        ${
          others.length
            ? `<div class="rp-next">
                <span class="tag">Another lesson</span>
                ${others.map((l) => `<a class="rp-lesson" href="?lesson=${esc(l.id)}"><span>${esc(l.meta.kicker)}</span><b>${esc(l.meta.title)}</b></a>`).join('')}
              </div>`
            : ''
        }
      </div>
    </div>`);
  },
  mount(wrap, section, { lesson }) {
    createPlates(wrap.querySelector('.rp-mini'), lesson, { variant: 'mini' });
  },
};
