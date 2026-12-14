// Plan: what to do, and what stays open, for the answers given in the situation section.
//
//   why it changed   every fired rule's own words, with the answers that made it fire and, beside
//                    it, what its part of the picture adds: new, moved, now reads (concept B)
//   the checklist    the fired rules' checklist items, to tick off, most important for these
//                    answers first (rankChecklist in src/rules.js): the first five in full, the
//                    rest folded under one button, "Show all N checks"
//   the risks        all ten risks, the ones these answers make higher first: each with how this
//                    setup bears on it (the rules' risk notes), and the threat map's verdict and
//                    the condition that verdict depends on
//   the starter rules  each block of the starting policy, said in words; with the detail on, the
//                    text itself with every part explained
//
// Nothing here says the setup is safe. A verdict is never stronger than "limits".
//
//   { "type": "plan", "title": "...", "data": "parts/situation.json", "threats": "parts/threats.json" }

import { esc, h, rich } from '../markup.js';
import { numberWord } from '../figure.js';
import { depth } from '../state.js';
import { dress } from '../cite.js';
import { loadFile, setupFor } from '../setup.js';
import { becauseOf, layersOf, variantChanges, rankChecklist, FIRST_CHECKS, LEVELS } from '../rules.js';
import { policyPath } from '../kit.js';
import { lb, oursTag, gapTag, plainText, changeLine } from './situation.js';

export const LEVEL_WORDS = {
  higher: { word: 'Higher', say: 'Your answers make this risk larger than the threat map’s general case.' },
  same: { word: 'As the map says', say: 'Your answers neither add to this risk nor take from it.' },
  lower: { word: 'Lower, not gone', say: 'Your answers make this risk smaller. It does not go away.' },
};

export default {
  type: 'plan',
  label: () => 'Your plan',
  load: async (section, ctx) => {
    const [file, threats] = await Promise.all([loadFile(ctx.getJson, section.data), loadFile(ctx.getJson, section.threats)]);
    return { file, threats };
  },
  render() {
    return h(`<div class="pl">
      <div class="pl-top">
        <ul class="pl-answers" aria-label="Your answers"></ul>
        <p class="pl-tools"><a class="pl-change" href="#">Change the answers</a></p>
      </div>
      <div class="pl-body"></div>
    </div>`);
  },
  mount(wrap, section, ctx) {
    const { lesson, partById } = ctx;
    const { file, threats } = ctx.data;
    const sit = file.situation;
    const qs = sit.questions;
    const parts = lesson.parts;
    const S = setupFor(file, parts.map((p) => p.id));
    const body = wrap.querySelector('.pl-body');
    const answersEl = wrap.querySelector('.pl-answers');
    const ticked = new Set();
    let allChecks = false; // the folded checks are shown
    const t = (s) => rich(s, lesson);
    const mark = (rows, kind) => (rows && rows.length ? rich(`{{${[].concat(rows).join(',')}}}`, lesson, kind ? { kind } : {}) : '');
    const sitWrap = [...document.querySelectorAll('.sec')].find((x) => x.dataset.type === 'situation');
    const change = wrap.querySelector('.pl-change');
    if (sitWrap) change.setAttribute('href', `#${sitWrap.id}`);
    change.addEventListener('click', (e) => {
      e.preventDefault();
      sitWrap?.scrollIntoView({ behavior: ctx.reducedMotion.matches ? 'auto' : 'smooth', block: 'start' });
    });
    body.addEventListener('click', (ev) => {
      const b = ev.target.closest('.ck-more');
      if (!b) return;
      allChecks = !allChecks;
      showChecks(b);
    });
    body.addEventListener('change', (ev) => {
      const box = ev.target.closest('input[data-ck]');
      if (!box) return;
      if (box.checked) ticked.add(box.dataset.ck);
      else ticked.delete(box.dataset.ck);
      paintCount();
    });

    const labelOf = (q) => [].concat(S.answers.value[q.id]).map((id) => q.choices.find((c) => c.id === id).label);

    // The checks past the first five: folded, or shown, under one plain button.
    function showChecks(b = body.querySelector('.ck-more')) {
      const rest = body.querySelector('.ck-rest');
      if (!rest || !b) return;
      rest.hidden = !allChecks;
      b.setAttribute('aria-expanded', String(allChecks));
      b.textContent = allChecks ? `Show only the first ${numberWord(FIRST_CHECKS)}` : `Show all ${S.res.checklist.length} checks`;
    }

    function paintCount() {
      const n = S.res.checklist.length;
      const done = S.res.checklist.filter((id) => ticked.has(id)).length;
      const out = body.querySelector('.ck-count');
      if (out) out.textContent = `${done} of ${n} looked at`;
    }

    // One fired rule: the answers that made it fire, its words, and what it adds to the picture.
    function whyHtml(r) {
      const res = S.res;
      const tags = becauseOf(r, qs, S.answers.value);
      const layers = parts.filter((p) => layersOf(r, res).has(p.id));
      const isNew = S.change && S.change.rulesNew.includes(r);
      const lines = variantChanges(r, file, res).map((it) => changeLine(it, res, res)).filter(Boolean);
      return `<li class="wy${r.ours ? ' is-ours' : ''}${r.gap ? ' has-gap' : ''}${isNew ? ' is-new' : ''}" data-rule="${esc(r.id)}">
        <div class="wy-main">
          <p class="wy-tags">${tags.length ? tags.map((x) => `<span class="tagc">${esc(x.label)}</span>`).join('') : '<span class="tagc tagc--any">Whatever you choose</span>'}${r.ours ? oursTag() : ''}${r.gap ? gapTag : ''}${isNew ? '<span class="new-tag">new with your last answer</span>' : ''}</p>
          <p class="wy-say">${plainText(r.say, lesson)}${mark(r.rows)}${r.gap ? mark(r.gap, 'gap') : ''}</p>
        </div>
        ${lines.length || layers.length ? `<div class="wy-pic">
          <p class="wy-pic-h">In the picture</p>
          ${layers.length ? `<p class="wy-lay">${layers.map((p) => `<span class="ch-lay">${lb(p.n)}${esc(p.name)}</span>`).join(' ')}</p>` : ''}
          ${lines.length ? `<ul class="ch-list">${lines.map((l) => `<li>${l}</li>`).join('')}</ul>` : ''}
        </div>` : ''}
      </li>`;
    }

    function riskHtml(x, order) {
      const res = S.res;
      const level = res.level.get(x.id) || 'same';
      const notes = res.notes.get(x.id) || [];
      const v = res.verdict.get(x.id);
      const word = v ? v.word : x.verdict;
      const lw = LEVEL_WORDS[level] || LEVEL_WORDS.same;
      const isNew = S.prev && S.prev.level.get(x.id) !== level;
      return `<li class="rk rk--${esc(level)}${isNew ? ' is-new' : ''}" data-risk="${esc(x.id)}" style="--o:${order}">
        <div class="rk-what">
          <p class="tag">${esc(x.id)} · ${esc(x.title)}</p>
          <h4 class="rk-h">${t(x.plain)}</h4>
          <p class="rk-level"><span class="lvl lvl--${esc(level)}">${esc(lw.word)}</span><span class="rk-level-w">for your answers</span>${isNew ? '<span class="new-tag">changed by your last answer</span>' : ''}</p>
        </div>
        <div class="rk-mine">
          ${notes.length ? notes.map((n) => `<p class="rk-note${n.ours ? ' is-ours' : ''}${n.gap ? ' has-gap' : ''}">${n.ours ? oursTag('our reading, for your answers') : ''}${n.gap ? gapTag : ''}${plainText(n.say, lesson)}${mark(n.rows)}${n.gap ? mark(n.gap, 'gap') : ''}</p>${n.detail ? `<p class="rk-note-d d2"><span class="tag">The detail</span>${t(n.detail)}</p>` : ''}`).join('') : `<p class="rk-note">${esc(lw.say)}</p>`}
          ${v && v.rule.say ? `<p class="rk-note is-ours">${oursTag('our reading')}${plainText(v.rule.say, lesson)}${mark(v.rule.rows)}</p>` : ''}
        </div>
        <div class="rk-v">
          <p class="tag">What the room does about it</p>
          <p class="rk-vw"><span class="vw vw--${esc(word)}">${esc(word.replace(/-/g, ' '))}</span></p>
          <p class="rk-vm">${esc(threats.verdictWords[word] || '')}</p>
          <p class="rk-when"><b>The condition.</b> ${t(x.verdictWhen)}</p>
        </div>
        ${x.forMe ? `<p class="forme forme--item rk-forme"><span class="forme-h">What this means for me</span> ${t(x.forMe)}</p>` : ''}
        <div class="rk-d d2">
          <p><span class="tag">Your part</span>${t(x.yours)}</p>
          ${x.owaspSays ? `<p><span class="tag">OWASP says</span>“${esc(x.owaspSays.text)}”${mark([x.owaspSays.ref])}</p>` : ''}
          ${x.detail ? `<p><span class="tag">The detail</span>${t(x.detail)}</p>` : ''}
        </div>
      </li>`;
    }

    // A block of the starter rules. First depth: what it does, in words. Detail: the text itself,
    // every part of it explained.
    function blockHtml(id, i) {
      const b = sit.policyBlocks[id];
      const words = b.tokens.map((k) => k.means).filter(Boolean);
      return `<li class="pb${b.ours ? ' is-ours' : ''}${b.gap ? ' has-gap' : ''}">
        <p class="pb-n">Part ${i + 1}</p>
        <div class="pb-words">
          <p class="pb-lead">${plainText(words[0] || '', lesson)}</p>
          ${words.length > 1 ? `<ul class="pb-list">${words.slice(1).map((w) => `<li>${plainText(w, lesson)}</li>`).join('')}</ul>` : ''}
          <p class="pb-why">${b.ours ? oursTag('our advice') : ''}${b.gap ? gapTag : ''}${plainText(b.why, lesson)}${mark(b.rows)}${b.gap ? mark(b.gap, 'gap') : ''}</p>
        </div>
        <div class="pb-text d2">
          <pre class="pb-y"><code>${esc(b.yaml)}</code></pre>
          <dl class="pb-toks">${b.tokens.map((k) => `<div><dt><code>${esc(k.t.split('\n').map((l) => l.trim()).join('\n'))}</code>${k.yours ? '<span class="yours-tag">yours</span>' : ''}</dt><dd>${t(k.means)}</dd></div>`).join('')}</dl>
        </div>
      </li>`;
    }

    function paint() {
      const res = S.res;
      answersEl.innerHTML = qs.map((q, i) => `<li><span class="q-n">${i + 1}</span><span class="sr">${esc(q.ask)} </span>${labelOf(q).map(esc).join(' + ')}</li>`).join('');

      const why = res.on.filter((r) => r.say && !(r.set && r.set.verdict)).map(whyHtml).join('');
      const ckItem = (id) => {
        const c = sit.checklist[id];
        return `<li class="ck-item${c.ours ? ' is-ours' : ''}${c.gap ? ' has-gap' : ''}" id="ck-${esc(id)}">
          <label><input type="checkbox" data-ck="${esc(id)}"${ticked.has(id) ? ' checked' : ''}><span class="ck-box" aria-hidden="true"></span><span class="ck-text">${plainText(c.text, lesson)}</span></label>
          <p class="ck-why">${c.ours ? oursTag('ours') : ''}${c.gap ? gapTag : ''}${plainText(c.why, lesson)}${mark(c.rows)}${c.gap ? mark(c.gap, 'gap') : ''}</p>
          ${c.detail ? `<p class="ck-detail d2"><span class="tag">The detail</span>${t(c.detail)}</p>` : ''}
        </li>`;
      };
      // the items in the order the plan ranks them: the first five, then the rest, folded
      const ranked = rankChecklist(res);
      const first = ranked.slice(0, FIRST_CHECKS).map(ckItem).join('');
      const rest = ranked.slice(FIRST_CHECKS).map(ckItem).join('');
      const rank = (x) => LEVELS.indexOf(res.level.get(x.id) || 'same');
      const risks = [...threats.items].sort((a, b) => rank(a) - rank(b)).map((x, i) => riskHtml(x, i)).join('');
      const counts = LEVELS.map((l) => [l, threats.items.filter((x) => (res.level.get(x.id) || 'same') === l).length]);

      body.innerHTML = `
        <section class="pl-block" aria-labelledby="pl-why-h">
          <h3 id="pl-why-h">Why the picture looks like this</h3>
          <p class="pl-lead">Each reason below comes from one or more of your answers. Beside it is what that reason adds to the picture.</p>
          <ol class="wys">${why}</ol>
        </section>
        <section class="pl-block" aria-labelledby="pl-ck-h">
          <h3 id="pl-ck-h">Before you let it run <span class="ck-count"></span></h3>
          <p class="pl-lead">${ranked.length > FIRST_CHECKS ? `The first ${numberWord(FIRST_CHECKS)} matter most for your answers: the checks for the risks your answers make higher come first, then those your answers added. ` : ''}A finished list is not a promise that nothing can go wrong. It means the limits on this page are ones you chose.</p>
          <ol class="ck">${first}</ol>
          ${rest ? `<ol class="ck ck-rest" id="pl-ck-rest" start="${FIRST_CHECKS + 1}" hidden>${rest}</ol>
          <p class="ck-more-w"><button type="button" class="btn btn-quiet ck-more" aria-expanded="false" aria-controls="pl-ck-rest">Show all ${ranked.length} checks</button></p>` : ''}
        </section>
        <section class="pl-block" aria-labelledby="pl-rk-h">
          <h3 id="pl-rk-h">The ${numberWord(threats.items.length)} risks, for your answers</h3>
          <p class="pl-lead">${counts.filter(([, n]) => n).map(([l, n]) => `<b>${n}</b> ${esc(LEVEL_WORDS[l].word.toLowerCase())}`).join(', ')}. The room limits most of these risks; it removes none of them.</p>
          <p class="pl-lead ours-block">${oursTag('our mapping')}${esc(threats.mappingNote)}</p>
          <ol class="rks">${risks}</ol>
          <p class="pl-attr">${t(threats.source.attribution)}</p>
        </section>
        <section class="pl-block" aria-labelledby="pl-pb-h">
          <h3 id="pl-pb-h">The starter rules for these answers</h3>
          <p class="pl-lead"><span class="d1">What the rules file you would hand to OpenShell says, part by part. Show the detail to see the file itself.</span><span class="d2">This is the text you would hand to OpenShell. A line marked <span class="yours-tag">yours</span> is an example to replace with your own.</span></p>
          <ol class="pbs">${res.policy.map(blockHtml).join('')}</ol>
          <p class="pl-lead pl-kit"><a href="${esc(policyPath(sit, res.policy))}" download>Download this policy</a> as one file, with the sources of every part in comments. Not run: it has not been checked with OpenShell’s lint or prover.</p>
        </section>`;
      paintCount();
      showChecks();
      dress(body);
    }
    S.subscribe(paint);
    paint();
  },
};
