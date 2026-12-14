// The library: every lesson as a card, plus how to add your own.

import { esc, h, pad2 } from './markup.js';
import { createPlates } from './plates.js';

export function renderLibrary(app, library) {
  const page = h(`<div class="lib">
    <header class="bar">
      <p class="bar-title"><span>Visual lessons</span></p>
      <p class="bar-count" aria-hidden="true"><b>${pad2(library.length)}</b> lessons</p>
    </header>
    <div class="lib-in">
      <header class="lib-head">
        <p class="kicker">A page that teaches</p>
        <h1>Visual <em>lessons</em></h1>
        <p class="promise">Pick a topic. Each page teaches one thing, with a picture for every idea, a mnemonic you can see, and a plain-words note on every hard word.</p>
      </header>
      <ol class="lib-cards">
        ${library
          .map((l, i) => {
            const initials = l.mnemonic.words.map((w) => w.word[0]).join('');
            return `<li>
              <a class="lib-card lib-${esc(l.shape)}" href="?lesson=${esc(l.id)}">
                <span class="lib-figure" aria-hidden="true"><span class="lib-mini" data-lesson="${i}"></span></span>
                <span class="lib-body">
                  <span class="lib-kicker">${esc(l.meta.kicker)}</span>
                  <span class="lib-title">${esc(l.meta.title)}</span>
                  <span class="lib-promise">${esc(l.meta.promise)}</span>
                  <span class="lib-meta">
                    <span>${l.parts.length} ${esc(l.partWord)}s</span>
                    <span>${l.meta.minutes} min</span>
                    <span class="lib-initials" title="${esc(l.mnemonic.phrase)}">${esc(initials)}</span>
                  </span>
                  <span class="lib-go">Open the lesson <i aria-hidden="true">→</i></span>
                </span>
              </a>
            </li>`;
          })
          .join('')}
        <li>
          <div class="lib-card lib-own">
            <span class="lib-body">
              <span class="lib-kicker">Your own material</span>
              <span class="lib-title">Add a topic</span>
              <span class="lib-promise">A lesson is one file. In Claude Code, ask for a lesson from your notes, a PDF or a web page. The <code>lesson-from-material</code> skill writes the file, and this page draws it.</span>
              <span class="lib-hand">start here ↗</span>
            </span>
          </div>
        </li>
      </ol>
    </div>
    <footer class="foot">
      <p>Built with Meng To's four steps: concepts, the hero, layers, the media.</p>
      <p><a href="concepts/">The six concepts</a> · <a href="effects/">The effects</a></p>
    </footer>
  </div>`);
  app.replaceChildren(page);
  page.querySelectorAll('.lib-mini').forEach((host) => {
    createPlates(host, library[Number(host.dataset.lesson)], { variant: 'mini' });
  });
}
