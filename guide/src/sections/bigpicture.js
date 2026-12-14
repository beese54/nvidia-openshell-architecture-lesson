// Big picture: the whole topic as one diagram, with the everyday analogy mapped onto each part.

import { esc, h, pad2, plain, rich } from '../markup.js';

export default {
  type: 'bigPicture',
  label: () => 'Big picture',
  render(section, { lesson }) {
    const parts = lesson.parts;
    const last = parts.length - 1;
    // A stack is drawn with part 1 at the bottom, so the rows are listed top-down from the last part.
    const rows = lesson.shape === 'stack' ? [...parts].reverse() : parts;
    const flow = section.flow || {};
    return h(`<div class="bp bp-${lesson.shape}">
      <div class="bp-text">
        <p class="lead">${rich(section.body, lesson)}</p>
        ${section.note ? `<aside class="aside-note"><p>${rich(section.note, lesson)}</p></aside>` : ''}
      </div>
      <figure class="bp-map">
        <div class="bp-head" aria-hidden="true">
          <span>${esc(cap(lesson.partWord))}</span>
          <span>${esc(lesson.analogy.title)}</span>
        </div>
        <ol class="bp-rows">
          ${rows
            .map((p) => {
              const i = p.n - 1;
              return `<li class="bp-row" style="--i:${i};--t:${last ? (i / last).toFixed(3) : 0}">
                <span class="bp-n">${pad2(p.n)}</span>
                <span class="bp-name">${esc(p.name)}</span>
                <span class="bp-join" aria-hidden="true"></span>
                <span class="bp-analogy">${esc(plain(p.analogy))}</span>
              </li>`;
            })
            .join('')}
        </ol>
        ${
          flow.forward || flow.back
            ? `<div class="bp-flow" aria-hidden="true">
                ${flow.forward ? `<span class="bp-flow-fwd">${esc(flow.forward)}</span>` : ''}
                ${flow.back ? `<span class="bp-flow-back">${esc(flow.back)}</span>` : ''}
              </div>`
            : ''
        }
        <figcaption>${rich(lesson.analogy.intro, lesson)}</figcaption>
      </figure>
    </div>`);
  },
};

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
