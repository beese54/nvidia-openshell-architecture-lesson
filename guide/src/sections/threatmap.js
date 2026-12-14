// Threat map: the ten risks on a ring around the room (concept C's figure, src/ring.js), and
// beside it what the room does and does not do about the risk being read.
//
//   the figure   the ring, the room's layers as bands, a legend of the layers, and a line from the
//                chosen risk that thins inside the layers that answer it and still reaches the agent
//   the panel    OWASP's title (quoted, credited) and our plain words; the verdict and whether it
//                holds as shipped; what the room does; what it does not do; what is still yours;
//                the incident, if there is one, with what a sandbox would not have stopped; and,
//                once the reader has answered the situation questions, this risk for their setup
//
// A risk is picked by pointing at it (a preview), clicking or tapping it, tabbing to it, or with
// the arrow keys once one has focus. On a phone the figure stays pinned under the header while the
// panel scrolls beneath it. There the ring has room only for each risk's number, so a key under it
// lists the ten short names (tm-keys, each a button that picks its risk), and the caption starts
// with the short name of the risk in hand.
//
//   { "type": "threatMap", "title": "...", "threats": "parts/threats.json",
//     "data": "parts/situation.json", "forMe": "..." }
//
// The threats file holds the mapping, which is this project's own (it says so, once, on screen).
// `data` is optional: with it, the panel shows the reader's level for each risk, using the same
// rules as the situation and plan sections (src/rules.js), from the answers in the address.

import { esc, h, rich } from '../markup.js';
import { figureChrome, numberWord } from '../figure.js';
import { depth } from '../state.js';
import { dress } from '../cite.js';
import { loadFile, setupFor } from '../setup.js';
import { createRing } from '../ring.js';
import { lb, oursTag, gapTag, plainText } from './situation.js';
import { LEVEL_WORDS } from './plan.js';
import { SWITCH_ON, shippedMark } from '../shipped.js';

// "Works as shipped" or "needs you to switch something on": the second mark beside the verdict.
// The rule and the list it gives for the ten risks are in src/shipped.js.
export { SWITCH_ON, shippedMark };

// The id of the row that quotes OWASP's title: the first OWASP row a risk cites.
const titleRow = (x) => (x.rows || []).find((id) => /^OW\d+$/.test(id));

export default {
  type: 'threatMap',
  label: () => 'Threat map',
  load: async (section, ctx) => {
    const [threats, file] = await Promise.all([loadFile(ctx.getJson, section.threats), section.data ? loadFile(ctx.getJson, section.data) : null]);
    return { threats, file };
  },
  render(section, { lesson, index, data }) {
    const n = data.threats.items.length;
    return h(`<div class="tm">
      <p class="tm-ours ours-block">${oursTag('our mapping')}${esc(data.threats.mappingNote)}</p>
      <div class="tm-grid">
        <figure class="fig tm-fig">
          ${figureChrome(index + 1, `The ${numberWord(n)} risks`)}
          <div class="tm-ring"></div>
          <p class="tm-cap" aria-live="polite"></p>
        </figure>
        <ol class="tm-keys" aria-label="The ${numberWord(n)} risks by name">${data.threats.items.map((x, i) => `<li><button type="button" class="tm-key" data-risk="${esc(x.id)}" aria-pressed="false"><b>${String(i + 1).padStart(2, '0')}</b>${esc(x.short || x.title)}</button></li>`).join('')}</ol>
        <div class="tm-panel" aria-live="polite"></div>
      </div>
      <p class="tm-attr">${rich(data.threats.source.attribution, lesson)}</p>
    </div>`);
  },
  mount(wrap, section, ctx) {
    const { lesson, partById } = ctx;
    const { threats, file } = ctx.data;
    const items = threats.items;
    const parts = lesson.parts;
    const panel = wrap.querySelector('.tm-panel');
    const capEl = wrap.querySelector('.tm-cap');
    const S = file ? setupFor(file, parts.map((p) => p.id)) : null;
    const qs = file ? file.situation.questions : [];
    const t = (s) => rich(s, lesson);
    const mark = (rows, kind) => (rows && rows.length ? rich(`{{${[].concat(rows).join(',')}}}`, lesson, kind ? { kind } : {}) : '');
    // The reader has answered once any question's answer is in the address.
    const answered = () => {
      const p = new URLSearchParams(location.search);
      return qs.some((q) => p.has(q.id));
    };
    const sitHref = () => {
      const s = [...document.querySelectorAll('.sec')].find((x) => x.dataset.type === 'situation');
      return s ? `#${s.id}` : null;
    };
    const narrow = matchMedia('(max-width: 979px)');
    let shownId = items[0].id;

    function mineHtml(x) {
      if (!S) return '';
      if (!answered()) {
        const href = sitHref();
        return `<div class="tm-mine tm-mine--none"><p class="tm-lab">For your setup</p><p>Answer the ${numberWord(qs.length)} questions in “Your setup” further down, and how your setup bears on this risk shows here.${href ? ` <a class="tm-go" href="${href}">Go to the questions</a>` : ''}</p></div>`;
      }
      const res = S.res;
      const level = res.level.get(x.id) || 'same';
      const lw = LEVEL_WORDS[level] || LEVEL_WORDS.same;
      const notes = res.notes.get(x.id) || [];
      return `<div class="tm-mine" data-level="${esc(level)}">
        <p class="tm-lab">For your setup</p>
        <p class="tm-level"><span class="lvl lvl--${esc(level)}">${esc(lw.word)}</span><span class="tm-level-w">for your answers</span></p>
        ${notes.length ? notes.map((nt) => `<p class="tm-note">${nt.ours ? oursTag('our reading, for your answers') : ''}${nt.gap ? gapTag : ''}${plainText(nt.say, lesson)}${mark(nt.rows)}${nt.gap ? mark(nt.gap, 'gap') : ''}</p>${nt.detail ? `<p class="tm-note d2"><span class="tm-lab">The detail</span>${t(nt.detail)}</p>` : ''}`).join('') : `<p class="tm-note">${esc(lw.say)}</p>`}
      </div>`;
    }

    function panelHtml(x, k) {
      const i = items.indexOf(x);
      const sm = shippedMark(x);
      const inc = x.incident;
      const answering = parts.filter((p) => (x.layers || []).includes(p.id));
      return `<p class="tm-kick">Risk ${i + 1} of ${items.length}</p>
        <h3 class="tm-plain">${t(x.plain)}</h3>
        <p class="tm-owasp"><span class="tm-lab">OWASP’s title, quoted</span><q>${esc(x.title)}</q> <span class="tm-id">${esc(x.id)}</span>${mark(titleRow(x))}</p>
        <div class="tm-verdict">
          <p class="tm-marks"><span class="vw vw--${esc(x.verdict)}">${esc(x.verdict.replace(/-/g, ' '))}</span><span class="tm-ship tm-ship--${sm.kind}" data-kind="${sm.kind}">${esc(sm.word)}</span></p>
          <p class="tm-vmean">${esc(threats.verdictWords[x.verdict] || '')} ${esc(sm.say)}</p>
          ${x.verdictWhen ? `<p class="tm-when"><b>The condition.</b> ${plainText(x.verdictWhen, lesson)}</p>` : ''}
        </div>
        <p class="tm-layers"><span class="tm-lab">The ${answering.length === 1 ? 'layer that answers' : `${numberWord(answering.length)} layers that answer`} it</span>${answering.map((p) => `<span class="ch-lay">${lb(p.n)}${esc(p.name)}</span>`).join(' ')}</p>
        <div class="two tm-two">
          <div class="two-cell two-yes"><h4>What the room does</h4><p>${plainText(x.does, lesson)}</p></div>
          <div class="two-cell two-no"><h4>What it does not do</h4><p>${plainText(x.doesNot, lesson)}</p></div>
        </div>
        <div class="tm-yours"><p class="tm-lab">Still yours</p><p>${plainText(x.yours, lesson)}</p></div>
        ${inc ? `<div class="tm-inc">
          <p class="tm-lab">It happened: ${esc(inc.name)}, ${esc(inc.date)}</p>
          <p>${plainText(inc.text, lesson)}</p>
          <p class="tm-lab tm-lab--hot">What a sandbox would not have stopped</p>
          <p>${plainText(inc.wouldNotHaveStopped, lesson)}</p>
          ${inc.url ? `<p class="tm-inc-src"><a href="${esc(inc.url)}" rel="noopener noreferrer" target="_blank">The public record</a></p>` : ''}
        </div>` : ''}
        ${mineHtml(x)}
        ${x.forMe ? `<p class="forme forme--item"><span class="forme-h">What this means for me</span> ${t(x.forMe)}</p>` : ''}
        <div class="tm-d d2">
          ${x.owaspSays ? `<p><span class="tm-lab">OWASP says</span>“${esc(x.owaspSays.text)}”${mark([x.owaspSays.ref])}</p>` : ''}
          ${x.detail ? `<p><span class="tm-lab">The detail</span>${t(x.detail)}</p>` : ''}
        </div>`;
    }

    function paint(x, committed, k) {
      shownId = x.id;
      panel.innerHTML = panelHtml(x, k);
      panel.dataset.risk = x.id;
      panel.classList.toggle('is-preview', !committed);
      const i = items.indexOf(x);
      for (const kb of wrap.querySelectorAll('.tm-key')) kb.setAttribute('aria-pressed', String(kb.dataset.risk === x.id));
      capEl.innerHTML = `<b>${String(i + 1).padStart(2, '0')}</b> <span class="tm-cap-name">${esc(x.short || x.title)}.</span> The line from this risk thins inside the ${k === 1 ? 'one layer that answers' : `${numberWord(k)} layers that answer`} it, and still reaches the agent.`;
      dress(panel);
    }

    // On a phone the figure is pinned and the ring has to share the screen with the words.
    const maxHeight = () => (narrow.matches ? Math.min(330, innerHeight * 0.42) : Math.max(300, innerHeight - 150));
    const ring = createRing(wrap.querySelector('.tm-ring'), {
      risks: items,
      parts,
      agent: 'The agent',
      initial: items[0].id,
      label: `The ${numberWord(items.length)} risks. Arrow keys move from one to the next.`,
      maxHeight,
      onShow: (x, committed, k) => paint(x, committed, k),
    });
    narrow.addEventListener('change', () => ring.rebuild());
    for (const kb of wrap.querySelectorAll('.tm-key')) kb.addEventListener('click', () => ring.commit(kb.dataset.risk));
    let lastH = innerHeight;
    addEventListener('resize', () => {
      if (Math.abs(innerHeight - lastH) > 40) {
        lastH = innerHeight;
        ring.rebuild();
      }
    });
    // An answer given further down changes this panel's height. When the panel is above the screen
    // the page is moved by the same amount, so what the reader is looking at does not jump.
    const repaint = () => {
      const x = items.find((r) => r.id === shownId) || items[0];
      const above = wrap.getBoundingClientRect().bottom < 0;
      const ref = wrap.closest('section')?.nextElementSibling || null;
      const y0 = ref ? ref.getBoundingClientRect().top : 0;
      paint(x, x.id === ring.committed, (x.layers || []).filter((id) => partById.has(id)).length);
      // measured after the browser's own scroll anchoring has had its say, so it is never moved twice
      const dy = ref ? ref.getBoundingClientRect().top - y0 : 0;
      if (above && Math.abs(dy) > 0.5) scrollBy({ top: dy, behavior: 'instant' });
    };
    if (S) S.subscribe(repaint);
    depth.subscribe(repaint);
  },
};
