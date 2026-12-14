// Loop: how the room is kept up to date without the agent ever changing it. The Inspector and
// Upkeep as one loop, one step at a time, with who does each step and where it runs.
//
//   the figure   three places side by side: inside the room (the room from the cast: a cutaway
//                with the little robot, src/castpics.js, or its generated picture once saved),
//                on the machine outside the room, and you. Each step lights the place and
//                the one who acts there. Under them, the steps in order, with the way back drawn
//                from the last step to the backup, and the loop drawn back to the start.
//   the rules    three things that never bend, always on screen, each lit at its step: the
//                proposal holds no commands; nothing changes without your yes; a backup comes
//                first and the way back has been shown working
//   the reading  the step in words: what happens (this project's design, marked "ours"), and what
//                the sources say about OpenShell at that step (with source marks)
//
// Next and Back, the arrow keys on the steps, a click or a tap on any step.
//
//   { "type": "loop", "title": "...", "body": "...", "oursNote": "...", "rulesTitle": "...",
//     "cast": { "agent": "The agent", ... }, "zones": { "inside": "Inside the room", ... },
//     "proposal": { "title": "...", "fields": [["Part", "..."], ...], "none": "..." },
//     "room": { "picture": "cast-room", "alt": "..." },
//     "rules": [{ "id": "commands", "step": "propose", "text": "..." }, ...],
//     "steps": [{ "id", "title", "who": "agent" | [..], "where", "text", "sourced"?: [{ "text", "gap"? }],
//                 "detail"? }, ...], "forMe": "..." }

import { esc, h } from '../markup.js';
import { figureChrome, numberWord } from '../figure.js';
import { dress } from '../cite.js';
import { proseHtml, oursMark } from '../ours.js';
import { oursTag } from './situation.js';
import { slotHtml } from '../castpics.js';

const NS = 'http://www.w3.org/2000/svg';
const f1 = (v) => v.toFixed(1);
const ICON = {
  agent: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-5 4-7 8-7s7 2 8 7"/>',
  inspector: '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l6 6"/>',
  person: '<circle cx="12" cy="7.5" r="4"/><path d="M3.5 21c.8-5 4-7.5 8.5-7.5s7.7 2.5 8.5 7.5"/>',
  script: '<path d="M5 3h10l4 4v14H5z"/><path d="M9 11h6M9 15h6M9 7h3"/>',
  backup: '<ellipse cx="12" cy="6" rx="7.5" ry="3"/><path d="M4.5 6v12c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3V6"/><path d="M4.5 12c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3"/>',
};
const icon = (k) => `<svg class="lp-ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICON[k] || ''}</svg>`;

export default {
  type: 'loop',
  label: () => 'Upkeep',
  render(section, { lesson, index }) {
    const steps = section.steps;
    const z = section.zones;
    const c = section.cast;
    const actor = (k) => `<p class="lp-actor" data-who="${esc(k)}">${icon(k)}<span>${esc(c[k])}</span></p>`;
    return h(`<div class="lp-wrap">
      <p class="lp-ours ours-block">${oursTag('our design')}${esc(section.oursNote)}</p>
      <div class="lp">
      <figure class="fig lp-fig">
        ${figureChrome(index + 1, 'One change, start to finish')}
        <p class="lp-rules-h" id="lp-rules-h">${esc(section.rulesTitle)}${oursMark(lesson)}</p>
        <ul class="lp-rules" aria-labelledby="lp-rules-h">
          ${section.rules.map((r, i) => `<li class="lp-rule" data-rule="${esc(r.id)}" data-step="${esc(r.step)}"><b>${i + 1}</b><span>${esc(r.text)}</span></li>`).join('')}
        </ul>
        <div class="lp-map">
          <div class="lp-zone" data-where="inside">
            <p class="lp-zname">${esc(z.inside)}</p>
            <div class="lp-inroom"><div class="lp-room">${slotHtml((section.room && section.room.picture) || 'cast-room', (section.room && section.room.alt) || z.inside)}</div>${actor('agent')}</div>
          </div>
          <div class="lp-zone" data-where="outside">
            <p class="lp-zname">${esc(z.outside)}</p>
            ${actor('inspector')}
            ${actor('script')}
            <p class="lp-backup" data-state="none">${icon('backup')}<span class="lp-backup-w">${esc(section.backup.none)}</span></p>
          </div>
          <div class="lp-zone" data-where="person">
            <p class="lp-zname">${esc(z.person)}</p>
            ${actor('person')}
            <p class="lp-gate" data-state="shut"><i aria-hidden="true"></i><span class="lp-gate-w">${esc(section.gate.shut)}</span></p>
          </div>
          <div class="lp-card" data-at="none">
            <p class="lp-card-h">${esc(section.proposal.title)}</p>
            <dl>${section.proposal.fields.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
            <p class="lp-card-none">${esc(section.proposal.none)}</p>
          </div>
        </div>
        <div class="lp-trackbox">
          <svg class="lp-arcs" aria-hidden="true" focusable="false"></svg>
          <ol class="lp-track" role="tablist" aria-label="The ${numberWord(steps.length)} steps">
            ${steps.map((s, i) => `<li><button type="button" role="tab" class="lp-step" id="lp-t-${esc(s.id)}" data-i="${i}" data-step="${esc(s.id)}" aria-selected="${i === 0}" aria-controls="lp-read" tabindex="${i === 0 ? 0 : -1}"><b>${i + 1}</b><span>${esc(s.title)}</span></button></li>`).join('')}
          </ol>
          <p class="lp-arc-w lp-arc-w--back" aria-hidden="true">${esc(section.wayBack)}</p>
          <p class="lp-arc-w lp-arc-w--again" aria-hidden="true">${esc(section.again)}</p>
        </div>
      </figure>
      <div class="lp-read" id="lp-read" role="tabpanel" aria-live="polite"></div>
      </div>
    </div>`);
  },
  mount(wrap, section, ctx) {
    const { lesson } = ctx;
    const steps = section.steps;
    const el = wrap.querySelector('.lp');
    const read = el.querySelector('.lp-read');
    const track = el.querySelector('.lp-track');
    const arcs = el.querySelector('.lp-arcs');
    const box = el.querySelector('.lp-trackbox');
    const card = el.querySelector('.lp-card');
    const gate = el.querySelector('.lp-gate');
    const backup = el.querySelector('.lp-backup');
    const idx = (id) => steps.findIndex((s) => s.id === id);
    const whoOf = (s) => [].concat(s.who);
    let cur = 0;

    // Where the proposal card is at each step: written inside, read outside, shown to you.
    const cardAt = (i) => {
      const s = steps[i].id;
      return { propose: 'inside', second: 'outside', approve: 'person' }[s] || 'none';
    };

    function paint(focus) {
      const s = steps[cur];
      el.dataset.step = s.id;
      for (const b of track.querySelectorAll('.lp-step')) {
        const i = Number(b.dataset.i);
        b.setAttribute('aria-selected', String(i === cur));
        b.tabIndex = i === cur ? 0 : -1;
        b.classList.toggle('is-done', i < cur);
      }
      const wheres = [].concat(s.where);
      for (const zn of el.querySelectorAll('.lp-zone')) zn.classList.toggle('is-now', wheres.includes(zn.dataset.where));
      for (const a of el.querySelectorAll('.lp-actor')) a.classList.toggle('is-now', whoOf(s).includes(a.dataset.who));
      for (const r of el.querySelectorAll('.lp-rule')) {
        r.classList.toggle('is-now', r.dataset.step === s.id);
        r.classList.toggle('is-met', idx(r.dataset.step) <= cur);
      }
      // the proposal: held in the place where it is being worked on, and nowhere else
      const at = cardAt(cur);
      card.dataset.at = at;
      card.hidden = at === 'none';
      if (at !== 'none') el.querySelector(`.lp-zone[data-where="${at}"]`).appendChild(card);
      // the gate opens at "approve" and stays open after it
      const open = cur >= idx('approve');
      gate.dataset.state = open ? 'open' : 'shut';
      gate.querySelector('.lp-gate-w').textContent = open ? section.gate.open : section.gate.shut;
      // the backup is taken at "back up" and used at "keep or go back"
      const bi = idx('backup');
      const last = cur === steps.length - 1;
      backup.dataset.state = cur < bi ? 'none' : last ? 'back' : 'taken';
      backup.querySelector('.lp-backup-w').textContent = cur < bi ? section.backup.none : last ? section.backup.back : section.backup.taken;
      box.classList.toggle('is-back', last);

      const where = wheres.map((k) => section.zones[k]).join(', then ');
      read.innerHTML = `<p class="lp-count">Step ${cur + 1} of ${steps.length}</p>
        <h3 class="lp-h">${esc(s.title)}</h3>
        <p class="lp-who">${whoOf(s).map((k) => `<span class="lp-chip" data-who="${esc(k)}">${icon(k)}${esc(section.cast[k])}</span>`).join('')}<span class="lp-where">${esc(where)}</span></p>
        <p class="lp-text">${proseHtml(s.text, lesson)}</p>
        ${s.sourced ? `<div class="lp-src"><p class="lp-lab">What the sources say</p><p>${proseHtml(s.sourced, lesson)}</p></div>` : ''}
        ${s.detail ? `<p class="lp-d d2"><span class="lp-lab">The detail</span>${proseHtml(s.detail, lesson)}</p>` : ''}
        <div class="lp-nav">
          <button type="button" class="btn btn-quiet lp-back"${cur ? '' : ' disabled'}><i aria-hidden="true">←</i> Back</button>
          <button type="button" class="btn lp-next"${cur < steps.length - 1 ? '' : ' disabled'}>Next step <i aria-hidden="true">→</i></button>
        </div>`;
      dress(read);
      if (focus) track.querySelector(`.lp-step[data-i="${cur}"]`).focus({ preventScroll: true });
    }

    function go(i, focus) {
      const next = Math.max(0, Math.min(steps.length - 1, i));
      if (next === cur && !focus) return;
      cur = next;
      paint(focus);
    }
    track.addEventListener('click', (e) => {
      const b = e.target.closest('.lp-step');
      if (b) go(Number(b.dataset.i));
    });
    track.addEventListener('keydown', (e) => {
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (e.key === 'Home') go(0, true);
      else if (e.key === 'End') go(steps.length - 1, true);
      else if (step) go(cur + step, true);
      else return;
      e.preventDefault();
    });
    read.addEventListener('click', (e) => {
      if (e.target.closest('.lp-next')) {
        go(cur + 1);
        read.querySelector(cur < steps.length - 1 ? '.lp-next' : '.lp-back')?.focus({ preventScroll: true });
      } else if (e.target.closest('.lp-back')) {
        go(cur - 1);
        read.querySelector(cur > 0 ? '.lp-back' : '.lp-next')?.focus({ preventScroll: true });
      }
    });

    // The two arcs under the steps: the way back, from the last step to the backup, and the loop,
    // from the last step round to the first. Drawn from where the steps are, whenever that changes.
    function drawArcs() {
      const bx = box.getBoundingClientRect();
      const btn = (i) => track.querySelector(`.lp-step[data-i="${i}"]`).getBoundingClientRect();
      const W = Math.round(bx.width);
      const H = Math.round(bx.height);
      const mid = (r) => r.left + r.width / 2 - bx.left;
      const base = btn(0).bottom - bx.top;
      const first = btn(0);
      const last = btn(steps.length - 1);
      const bk = btn(idx('backup'));
      const y1 = base + 14;
      const y2 = base + 44;
      arcs.setAttribute('viewBox', `0 0 ${W} ${H}`);
      arcs.setAttribute('width', W);
      arcs.setAttribute('height', H);
      const lx = mid(last);
      const r = 8;
      arcs.innerHTML = `
        <path class="lp-arc lp-arc--back" d="M${f1(lx)},${f1(base + 2)}V${f1(y1 - r)}Q${f1(lx)},${f1(y1)} ${f1(lx - r)},${f1(y1)}H${f1(mid(bk) + r)}Q${f1(mid(bk))},${f1(y1)} ${f1(mid(bk))},${f1(y1 - r)}V${f1(base + 6)}"/>
        <path class="lp-arrow lp-arc--back" d="M${f1(mid(bk) - 5)},${f1(base + 12)}L${f1(mid(bk))},${f1(base + 5)}L${f1(mid(bk) + 5)},${f1(base + 12)}"/>
        <path class="lp-arc lp-arc--again" d="M${f1(lx + 6)},${f1(base + 2)}V${f1(y2 - r)}Q${f1(lx + 6)},${f1(y2)} ${f1(lx + 6 - r)},${f1(y2)}H${f1(mid(first) + r)}Q${f1(mid(first))},${f1(y2)} ${f1(mid(first))},${f1(y2 - r)}V${f1(base + 6)}"/>
        <path class="lp-arrow lp-arc--again" d="M${f1(mid(first) - 5)},${f1(base + 12)}L${f1(mid(first))},${f1(base + 5)}L${f1(mid(first) + 5)},${f1(base + 12)}"/>`;
      // each name sits just under its own line: the way back between the two lines, the loop below both
      const back = box.querySelector('.lp-arc-w--back');
      const again = box.querySelector('.lp-arc-w--again');
      back.style.left = f1(mid(bk) + 6) + 'px';
      back.style.top = f1(y1 + 4) + 'px';
      back.style.maxWidth = f1(Math.max(80, lx - mid(bk) - 4)) + 'px';
      again.style.left = f1(mid(first) + 6) + 'px';
      again.style.top = f1(y2 + 4) + 'px';
      again.style.maxWidth = f1(W - mid(first) - 10) + 'px';
    }
    new ResizeObserver(() => requestAnimationFrame(drawArcs)).observe(box);
    if (document.fonts) document.fonts.ready.then(drawArcs);
    paint();
    drawArcs();
  },
};
